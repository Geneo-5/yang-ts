/**
 * RFC 7950 section 9.4.6 / RFC 6991: YANG patterns are implicitly anchored
 * XML Schema regular expressions. JavaScript shares most of the concrete
 * syntax, but silently interprets several constructs differently. A pattern
 * is compiled only when the engine can prove the two interpretations agree;
 * anything else must stay pending rather than be validated with the wrong
 * semantics ("unknown is never valid").
 */

const xsdPatternCache = new Map<string, RegExp | undefined>();

/** Patterns longer than this never reach the regex engine; they stay pending. */
const MAX_PATTERN_LENGTH = 256;

/** Any quantifier bound at 1000 or more keeps the pattern pending. */
const MAX_QUANTIFIER_BOUND = 999;

/**
 * Compile an XML Schema pattern to an anchored JavaScript regex, or return
 * `undefined` when the pattern stays pending. Patterns are evaluated with the
 * `u` (unicode) flag so the shorthand character classes carry their Unicode-wide
 * XML Schema meanings (translated in `translateXsdPattern`):
 * - `\\d` / `\\D` → `\\p{Nd}`, `\\w` / `\\W` → `\\p{L}\\p{N}_`, `\\s` / `\\S`
 *   → `\\p{White_Space}`. The negated forms are only expressible outside a
 *   character class; inside one they stay pending.
 * - `\\p{…}` / `\\P{…}` pass through; the `u` flag accepts only the property
 *   names JavaScript knows and rejects the rest (scripts such as `\\p{Latin}`
 *   and unknown names), which therefore stays pending.
 * The syntax that still diverges or that JavaScript cannot express is kept
 * pending rather than validated with the wrong semantics ("unknown is never
 * valid"): `\\i` / `\\c` identity/class escapes and the other REBOL escapes
 * (`\\a \\b \\e \\x \\u`, octal `\\0x…`), backreferences `\\1…\\9`,
 * `(?`-prefixed groups, character-class subtraction `[a-[b]]`, `[]`/`[^]`
 * forms, and `^` and `$` outside a character class (anchors in JavaScript,
 * ordinary characters in XML Schema). Untrusted patterns also stay pending
 * when oversized or carrying classic exponential-backtracking shapes (a
 * quantifier over a group whose first and last atoms are both unboundedly
 * quantified), so module-supplied regexes cannot stall the evaluator (ReDoS).
 */
export function compileXsdPattern(pattern: string): RegExp | undefined {
  // Untrusted modules can mint unbounded distinct patterns; the text cache
  // stays bounded by dropping everything once it grows past the ceiling.
  if (xsdPatternCache.size >= 2048) xsdPatternCache.clear();
  if (xsdPatternCache.has(pattern)) return xsdPatternCache.get(pattern);
  let compiled: RegExp | undefined;
  const source =
    pattern.length <= MAX_PATTERN_LENGTH
    && !oversizedQuantifierBound(pattern)
    && !hasUnboundedNestedQuantifier(pattern)
    ? translateXsdPattern(pattern)
    : null;
  if (source !== null) {
    try { compiled = new RegExp(`^(?:${source})$`, "u"); } catch { compiled = undefined; }
  }
  xsdPatternCache.set(pattern, compiled);
  return compiled;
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
    if (char === "\\") { index += 2; continue; }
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

/**
 * Shorthand character classes translated to their Unicode-wide XML Schema
 * meaning. `inClass` is the member to insert inside `[…]` (or `null` when the
 * negation cannot be expressed inside a class); `outClass` is the standalone
 * form. `\\w` is the letter/digit/underscore set, `\\s` the White_Space set.
 */
const SHORTHAND: Record<string, { inClass: string | null; outClass: string }> = {
  d: { inClass: "\\p{Nd}", outClass: "[\\p{Nd}]" },
  w: { inClass: "\\p{L}\\p{N}_", outClass: "[\\p{L}\\p{N}_]" },
  s: { inClass: "\\p{White_Space}", outClass: "[\\p{White_Space}]" },
  D: { inClass: null, outClass: "[^\\p{Nd}]" },
  W: { inClass: null, outClass: "[^\\p{L}\\p{N}_]" },
  S: { inClass: null, outClass: "[^\\p{White_Space}]" },
};

/** Control-character escapes identical in XML Schema and JavaScript (`u`). */
const SAFE_CONTROL = new Set("ntrf".split(""));
/** Punctuation identity escapes identical in XML Schema and JavaScript (`u`). */
const SAFE_ESCAPE_PUNCT = new Set(".\\*+?|(){}[]/-~".split(""));

/**
 * Translate a pattern over the supported subset to JavaScript `u`-flag source,
 * or return `null` when it uses a construct the engine keeps pending. Runs
 * after the size and ReDoS guards; the `u` flag then rejects any property name
 * JavaScript does not know, which stays pending as well.
 */
function translateXsdPattern(pattern: string): string | null {
  let out = "";
  let inClass = false;
  let index = 0;
  while (index < pattern.length) {
    const character = pattern[index]!;
    if (character === "\\") {
      const next = pattern[index + 1] ?? "";
      if (next === "") return null; // trailing backslash: never well-formed
      if (next === "p" || next === "P") {
        if (pattern[index + 2] !== "{") return null; // bare \p / \P
        const close = pattern.indexOf("}", index + 2);
        if (close < 0) return null;
        out += pattern.slice(index, close + 1); // copy the \p{…} token verbatim
        index = close + 1;
        continue;
      }
      const shorthand = SHORTHAND[next];
      if (shorthand) {
        const form = inClass ? shorthand.inClass : shorthand.outClass;
        if (form === null) return null; // a negation shorthand inside a class
        out += form;
        index += 2;
        continue;
      }
      if (/[0-9]/.test(next)) return null; // backreferences and octal escapes
      if (SAFE_CONTROL.has(next) || SAFE_ESCAPE_PUNCT.has(next)) {
        out += character + next;
        index += 2;
        continue;
      }
      return null; // identity/class/other escapes: keep pending
    }
    if (!inClass) {
      if (character === "^" || character === "$") return null; // anchors vs literals
      if (character === "(" && pattern[index + 1] === "?") return null; // (? groups
      if (character === "[") inClass = true;
      out += character;
      index++;
      continue;
    }
    if (character === "[" && pattern[index + 1] === "]") return null; // "[...[]" form
    if (character === "-" && pattern[index + 1] === "[") return null; // subtraction
    if (character === "]") inClass = false;
    out += character;
    index++;
  }
  return out;
}
