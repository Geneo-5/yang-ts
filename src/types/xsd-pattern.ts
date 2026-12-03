/**
 * RFC 7950 section 9.4.6 / RFC 6991: YANG patterns are implicitly anchored
 * XML Schema regular expressions. JavaScript shares most of the concrete
 * syntax, but silently interprets several constructs differently. A pattern
 * is compiled only when the engine can prove the two interpretations agree;
 * anything else must stay pending rather than be validated with the wrong
 * semantics ("unknown is never valid").
 *
 * The translator (`translateXsdPattern`) walks the pattern and emits a
 * JavaScript regex source that is semantically identical:
 * - `\d` → `\p{Nd}` (Unicode decimal digits), `\D` → `[^\p{Nd}]`;
 * - `\s` → `[\x20\x09\x0A\x0D]` (XML whitespace), `\S` → its complement;
 * - `\n`, `\r`, `\t` → the same characters (XML Schema 2.0 §F.1 single
 *   character escapes: newline, return, tab);
 * - `\i` → `[\p{L}_:]` / `\p{L}_:` (XML Schema 2.0 §F.1 multi-character
 *   escape: Letter | '_' | ':', initial name characters), `\I` →
 *   `[^\p{L}_:]` (the complement);
 * - `\p{…}` / `\P{…}` → `\p{…}` / `[^\p{…}]` (property names are passed
 *   through and validated by the RegExp constructor);
 * - `^` and `$` outside a character class are ordinary characters in XML
 *   Schema, so they are escaped (`\^`, `\$`) instead of acting as anchors;
 * - the regex is compiled with the `u` flag, so astral characters and
 *   `\p{…}` are handled as single code points.
 *
 * Patterns that cannot be proven equivalent stay pending:
 * - `\w`, `\W`, `\c`, `\C` (XML Schema multi-character escapes whose
 *   exact translations depend on the Unicode definitions that vary between
 *   XML Schema 1.0 and 2.0), and any escape whose JavaScript meaning differs
 *   from the XSD "backslash + character = character" rule
 *   (`\f \v \b \a \e \0 \x \u \c`), backreferences `\1…\9`, `(?`-prefixed
 *   groups, character-class subtraction `[a-[b]]` and `[]`/`[^]` forms, which
 *   XML Schema treats differently from JavaScript;
 * - `\D`, `\S` or `\P{…}` inside a character class are translated as a
 *   whole class (`[\D]` → `[^\p{Nd}]`, `[\S]` → `[^\x20\x09\x0A\x0D]`,
 *   `[\P{…}]` → `[^\p{…}]`), because a complement is not a valid class
 *   item. A mixed class (`[\Dabc]`, `[\S\w]`) stays pending.
 * Untrusted patterns also stay pending when they are oversized or carry
 * classic exponential-backtracking shapes (a quantifier over a group whose
 * last atom is itself unboundedly quantified), so module-supplied regexes
 * cannot stall the evaluator (ReDoS).
 */

const xsdPatternCache = new Map<string, RegExp | undefined>();

/** Patterns longer than this never reach the regex engine; they stay pending. */
const MAX_PATTERN_LENGTH = 256;

/** Any quantifier bound at 1000 or more keeps the pattern pending. */
const MAX_QUANTIFIER_BOUND = 999;

/**
 * Compile an XML Schema pattern to an anchored JavaScript regex over the
 * proven-equivalent subset, or return `undefined` when the pattern stays
 * pending. The syntax elements that diverge (and are therefore rejected
 * here):
 * - `\d \D \s \S \p \P` — translated to their Unicode-wide equivalents;
 * - `\n \r \t` — translated to the same characters (XML Schema 2.0 §F.1
 *   single character escapes: newline, return, tab);
 * - `\i`, `\I` — translated to the XML Schema 2.0 §F.1 multi-character
 *   escapes (Letter | '_' | ':' and its complement);
 * - `\w`, `\W`, `\c`, `\C` — XML Schema multi-character escapes whose
 *   exact translations depend on the Unicode definitions that vary between
 *   XML Schema 1.0 and 2.0;
 * - `\f \v \b \a \e \0 \x \u \c` — JavaScript interprets these as
 *   control characters or escapes, XML Schema treats them as the literal
 *   character;
 * - backreferences `\1…\9` and `(?`-prefixed groups — accepted or rejected
 *   differently, or regex-injection risk in JavaScript;
 * - character-class subtraction `[a-[b]]` and `[]`/`[^]` forms, which XML
 *   Schema treats differently from JavaScript;
 * - a mixed class containing `\D`, `\S` or `\P{…}` (e.g. `[\Dabc]`) —
 *   the complement is not a valid class item, so the class is not emitted;
 *   a class holding exactly one complement escape is translated whole.
 * - out-of-class `^` and `$` are translated to literals (`\^`, `\$`).
 * Untrusted patterns also stay pending when they are oversized or carry
 * classic exponential-backtracking shapes (a quantifier over a group whose
 * last atom is itself unboundedly quantified), so module-supplied regexes
 * cannot stall the evaluator (ReDoS).
 */
export function compileXsdPattern(pattern: string): RegExp | undefined {
  // Untrusted modules can mint unbounded distinct patterns; the text cache
  // stays bounded by dropping everything once it grows past the ceiling.
  if (xsdPatternCache.size >= 2048) xsdPatternCache.clear();
  if (xsdPatternCache.has(pattern)) return xsdPatternCache.get(pattern);
  let compiled: RegExp | undefined;
  if (pattern.length <= MAX_PATTERN_LENGTH && !oversizedQuantifierBound(pattern) && !hasUnboundedNestedQuantifier(pattern)) {
    const translated = translateXsdPattern(pattern);
    if (translated !== undefined) {
      try { compiled = new RegExp(`^(?:${translated})$`, "u"); } catch { compiled = undefined; }
    }
  }
  xsdPatternCache.set(pattern, compiled);
  return compiled;
}

/**
 * Index of the `]` that closes the class opened at `open`, or -1 when the
 * class is unterminated. Backslash escapes inside the class are skipped.
 */
function findClassClosing(pattern: string, from: number): number {
  let i = from;
  while (i < pattern.length) {
    if (pattern[i] === "\\") { i += 2; continue; }
    if (pattern[i] === "]") return i;
    i++;
  }
  return -1;
}

/**
 * Translate a character-class body that is exactly one complement/whitespace
 * escape into a whole-class regex source. Returns `undefined` for any other
 * body, which falls through to the per-character path.
 */
function translateWholeClass(body: string): string | undefined {
  if (body === "\\D") return "[^\\p{Nd}]";
  if (body === "\\S") return "[^\\x20\\x09\\x0A\\x0D]";
  if (body === "\\s") return "[\\x20\\x09\\x0A\\x0D]";
  if (body === "\\I") return "[^\\p{L}_:]";
  if (body.startsWith("\\P{") && body.endsWith("}")) {
    const prop = body.slice(3, -1);
    if (!/^[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*$/.test(prop)) return undefined;
    return `[^\\p{${prop}}]`;
  }
  return undefined;
}

/**
 * Translate an XML Schema pattern to an equivalent JavaScript regex source,
 * or return `undefined` when the pattern uses a construct that cannot be
 * proven equivalent. The output is anchored by the caller.
 */
function translateXsdPattern(pattern: string): string | undefined {
  let out = "";
  let index = 0;
  let inClass = false;
  while (index < pattern.length) {
    const char = pattern[index]!;
    if (char === "\\") {
      const next = pattern[index + 1];
      if (next === undefined) return undefined; // trailing backslash
      if (next === "p" || next === "P") {
        // \p{…} / \P{…}: pass the property name through; the RegExp
        // constructor validates it (and the u flag makes it legal).
        const closing = pattern.indexOf("}", index);
        if (closing < 0) return undefined;
        const body = pattern.slice(index + 3, closing);
        if (!/^[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*$/.test(body)) return undefined;
        if (inClass && next === "P") return undefined; // complement is not a class item
        out += next === "p" ? `\\p{${body}}` : `[^\\p{${body}}]`;
        index = closing + 1;
        continue;
      }
      if (next === "d") {
        out += "\\p{Nd}";
        index += 2;
        continue;
      }
      if (next === "D") {
        if (inClass) return undefined; // complement is not a class item
        out += "[^\\p{Nd}]";
        index += 2;
        continue;
      }
      if (next === "s") {
        if (inClass) return undefined; // XML whitespace is not a class item
        out += "[\\x20\\x09\\x0A\\x0D]";
        index += 2;
        continue;
      }
      if (next === "S") {
        if (inClass) return undefined; // complement is not a class item
        out += "[^\\x20\\x09\\x0A\\x0D]";
        index += 2;
        continue;
      }
      if (/[1-9]/.test(next)) return undefined; // backreference
      // XML Schema 2.0 §F.1 single character escapes: \n \r \t mean newline,
      // return and tab — the same characters JavaScript's \n \r \t mean.
      if (next === "n" || next === "r" || next === "t") {
        out += `\\${next}`;
        index += 2;
        continue;
      }
      // XML Schema 2.0 section F.1 multi-character escapes: \i = Letter | '_' | ':'
      // (initial name characters), \I = [^\i]. Letter is a Unicode letter.
      if (next === "i") {
        if (inClass) { out += "\\p{L}_:"; index += 2; continue; }
        out += "[\\p{L}_:]";
        index += 2;
        continue;
      }
      if (next === "I") {
        if (inClass) return undefined; // complement is not a class item
        out += "[^\\p{L}_:]";
        index += 2;
        continue;
      }
      // Escapes whose JavaScript meaning differs from the XSD
      // "backslash + character = character" rule, and escapes XML Schema
      // does not define at all.
      if ("fvabec0xuwW".includes(next)) return undefined;
      // Any other escape is the character itself in both grammars.
      out += `\\${next}`;
      index += 2;
      continue;
    }
    if (char === "^" && !inClass) { out += "\\^"; index++; continue; }
    if (char === "$" && !inClass) { out += "\\$"; index++; continue; }
    if (char === "(" && !inClass && pattern[index + 1] === "?") return undefined; // lookaround
    if (char === "[" && !inClass) {
      // Empty class [] or negated empty class [^] are rejected outright.
      if (pattern[index + 1] === "]" || (pattern[index + 1] === "^" && pattern[index + 2] === "]")) return undefined;
      // A class whose body is exactly one complement/whitespace escape is
      // translated whole: the complement is not a valid class item.
      const closing = findClassClosing(pattern, index + 1);
      if (closing < 0) return undefined;
      const wholeClass = translateWholeClass(pattern.slice(index + 1, closing));
      if (wholeClass !== undefined) {
        out += wholeClass;
        index = closing + 1;
        continue;
      }
      inClass = true; out += "["; index++; continue;
    }
    if (char === "[" && inClass && pattern[index + 1] === "]") return undefined; // empty class
    if (char === "-" && inClass && pattern[index + 1] === "[") return undefined; // subtraction
    if (char === "]" && inClass) { inClass = false; out += "]"; index++; continue; }
    out += char;
    index++;
  }
  if (inClass) return undefined; // unterminated class
  return out;
}

/** True when a `{n,m}` quantifier bound reaches the pending threshold. */
function oversizedQuantifierBound(pattern: string): boolean {
  const bounds = pattern.matchAll(/\{(\d+)(?:\s*,\s*(\d*))?\}/g);
  for (const match of bounds) {
    if (match[1]!.length > 3) return true;
    if (match[2] !== undefined && match[2].length > 3) return true;
  }
  return false;
}

/**
 * Bounded scan for exponential-backtracking shapes: an unbounded quantifier
 * (`+`, `*`, `{n,}`) applied to a group whose FIRST and LAST atoms are both
 * unboundedly quantified, so successive iterations can split the same run of
 * characters (`(a+)+`, `(a*b*)*`). A literal anchored between iterations (the
 * standard hostname form `[a-z]+(-[a-z]+)*`) keeps iterations deterministic
 * and stays allowed. Heuristic by design — false negatives are acceptable
 * because the pattern check fails closed, and this guard never levels the
 * engine below divergence checking.
 */
function hasUnboundedNestedQuantifier(pattern: string): boolean {
  interface GroupState { sawAtom: boolean; firstAtomCurrent: boolean; firstUnbounded: boolean; lastUnbounded: boolean }
  const stack: GroupState[] = [{ sawAtom: false, firstAtomCurrent: false, firstUnbounded: false, lastUnbounded: false }];
  const startAtom = (): void => {
    const state = stack[stack.length - 1]!;
    state.firstAtomCurrent = !state.sawAtom;
    state.sawAtom = true;
  };
  const finalize = (unbounded: boolean): void => {
    const state = stack[stack.length - 1]!;
    if (state.firstAtomCurrent) state.firstUnbounded = unbounded;
    state.lastUnbounded = unbounded;
  };
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index]!;
    if (char === "\\") {
      // Skip a \p{...} escape whole: the braces inside are not quantifiers.
      if (pattern[index + 1] === "p" || pattern[index + 1] === "P") {
        const closing = pattern.indexOf("}", index);
        if (closing >= 0) { index = closing + 1; continue; }
      }
      index += 2; continue;
    }
    if (char === "[") {
      // A class is one atom of its group.
      startAtom();
      index++;
      if (pattern[index] === "^") index++;
      if (pattern[index] === "]") index++;
      while (index < pattern.length && pattern[index] !== "]") {
        if (pattern[index] === "\\") index++;
        index++;
      }
      index++;
      continue;
    }
    if (char === "(") {
      startAtom();
      stack.push({ sawAtom: false, firstAtomCurrent: false, firstUnbounded: false, lastUnbounded: false });
      index++;
      continue;
    }
    if (char === ")") {
      index++;
      const state = stack.pop()!;
      const quantifier = pattern[index];
      let unbounded: boolean;
      if (quantifier === "+" || quantifier === "*") { unbounded = true; index++; }
      else if (quantifier === "{") {
        const closing = pattern.indexOf("}", index);
        unbounded = unboundedBrace(pattern, index, closing);
        index = closing < 0 ? pattern.length : closing + 1;
      } else unbounded = false;
      if (unbounded && state.sawAtom && state.firstUnbounded && state.lastUnbounded) return true;
      // The group is an atom of its parent group; its quantifier applies there.
      finalize(unbounded);
      continue;
    }
    if (char === "+" || char === "*") { finalize(true); index++; continue; }
    if (char === "?") { finalize(false); index++; continue; }
    if (char === "{") {
      const closing = pattern.indexOf("}", index);
      finalize(unboundedBrace(pattern, index, closing));
      index = closing < 0 ? pattern.length : closing + 1;
      continue;
    }
    if (char === "|") {
      // A following atom decides the group's ending again.
      stack[stack.length - 1]!.lastUnbounded = false;
      index++;
      continue;
    }
    startAtom();
    index++;
  }
  return false;
}

/** `{n}` and `{n,m}` ranges are bounded; `{n,}` (or anything malformed) is unbounded. */
function unboundedBrace(pattern: string, open: number, closing: number): boolean {
  if (closing < 0) return true;
  const body = pattern.slice(open + 1, closing);
  return !/^\d+\s*$/.test(body) && !/^\d+\s*,\s*\d+\s*$/.test(body);
}
