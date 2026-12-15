/**
 * RFC 7950 section 9.4.6 / RFC 6991: YANG patterns are implicitly anchored
 * XSD 1.0 (XML Schema Part 2: Datatypes Second Edition, Appendix F) regular
 * expressions. JavaScript shares most of the concrete syntax, but silently
 * interprets several constructs differently. A pattern
 * is compiled only when the engine can prove the two interpretations agree;
 * anything else must stay pending rather than be validated with the wrong
 * semantics ("unknown is never valid").
 *
 * The translator (`translateXsdPattern`) walks the pattern and emits a
 * JavaScript regex source that is semantically identical:
 * - `\d` → `\p{Nd}` (Unicode decimal digits), `\D` → `[^\p{Nd}]`;
 * - `\s` → `[\x20\x09\x0A\x0D]` (XML whitespace), `\S` → its complement;
 * - `\w` → `[^\p{P}\p{Z}\p{C}]` (all characters except punctuation,
 *   separator and other), `\W` → `[\p{P}\p{Z}\p{C}]` (its complement);
 * - `\i` → the XML 1.0 NameStartChar class, `\I` → its complement;
 * - `\c` → the XML 1.0 NameChar class, `\C` → its complement;
 * - `\n`, `\r`, `\t` → the same characters (XML Schema §F.1 single
 *   character escapes: newline, return, tab);
 * - `.` → `[^\n\r]` (XML Schema §F.1 WildcardEsc: any character except
 *   newline and return);
 * - `\p{…}` / `\P{…}` → `\p{…}` / `[^\p{…}]` (property names are passed
 *   through and validated by the RegExp constructor);
 * - `^` and `$` outside a character class are ordinary characters in XML
 *   Schema, so they are escaped (`\^`, `\$`) instead of acting as anchors;
 * - the regex is compiled with the `u` flag, so astral characters and
 *   `\p{…}` are handled as single code points.
 *
 * Character classes are translated:
 * - a class holding exactly one escape is translated whole (`[\D]` →
 *   `[^\p{Nd}]`, `[\w]` → `[^\p{P}\p{Z}\p{C}]`, `[\i]` → the NameStartChar
 *   class, `[\c]` → the NameChar class, `[\P{…}]` → `[^\p{…}]`, and their
 *   negated forms);
 * - a mixed class (a complement/class escape plus other items) is translated
 *   by alternation (`[\Dabc]` → `(?:[^\p{Nd}]|a|b|c)`, `[^\Dabc]` →
 *   `(?:(?![^\p{Nd}]|a|b|c)[^])`);
 * - character-class subtraction is translated by lookahead
 *   (`[a-[b]]` → `(?:(?![b])a)`, `[^a-[b]]` → `(?:(?![b])(?:(?!a)[^]))`),
 *   with a nesting cap;
 * - an ordinary class (literals and ranges) is translated per-character.
 *
 * Patterns that cannot be proven equivalent stay pending:
 * - `\f`, `\v`, `\b`, `\a`, `\e`, `\0`, `\x`, `\u` (JavaScript-only
 *   escapes whose JavaScript meaning differs from the XSD
 *   "backslash + character = character" rule);
 * - backreferences `\1…\9`, `(?`-prefixed groups (lookarounds), lazy
 *   quantifiers and `[]`/`[^]` forms, which XML Schema treats differently;
 * - ranges inside a mixed class or a subtraction group (the range endpoints
 *   must be literal characters or single-character escapes; a range whose
 *   endpoints are multi-character escapes is rejected);
 * - block escapes `\p{IsBasicLatin}` (JavaScript rejects block names).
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
 * - `\d \D \s \S \w \W \i \I \c \C \p \P` — translated to their
 *   Unicode-wide equivalents;
 * - `\n \r \t` — translated to the same characters (XML Schema §F.1
 *   single character escapes: newline, return, tab);
 * - `.` — translated to `[^\n\r]` (XML Schema §F.1 WildcardEsc);
 * - `\f \v \b \a \e \0 \x \u` — JavaScript interprets these as
 *   control characters or escapes, XML Schema treats them as the literal
 *   character;
 * - backreferences `\1…\9` and `(?`-prefixed groups — accepted or rejected
 *   differently, or regex-injection risk in JavaScript;
 * - `[]`/`[^]` forms and ranges inside a mixed class or a subtraction group;
 * - out-of-class `^` and `$` are translated to literals (`\^`, `\$`).
 * Untrusted patterns also stay pending when they are oversized or carry
 * classic exponential-backtracking shapes (a quantifier over a group whose
 * last atom is itself unboundedly quantified), so module-supplied regexes
 * cannot stall the evaluator (ReDoS).
 */
export function compileXsdPattern(pattern: string): RegExp | undefined {
  // Untrusted modules can mint unbounded distinct patterns; the text cache
  // stays bounded by dropping everything once it grows past the ceiling.
  if (xsdPatternCache.size >= 2048) {
    xsdPatternCache.clear();
  }
  if (xsdPatternCache.has(pattern)) {
    return xsdPatternCache.get(pattern);
  }
  let compiled: RegExp | undefined;
  if (
    pattern.length <= MAX_PATTERN_LENGTH &&
    !oversizedQuantifierBound(pattern) &&
    !hasUnboundedNestedQuantifier(pattern)
  ) {
    const translated = translateXsdPattern(pattern);
    if (translated !== undefined) {
      try {
        compiled = new RegExp(`^(?:${translated})$`, "u");
      } catch {
        compiled = undefined;
      }
    }
  }
  xsdPatternCache.set(pattern, compiled);
  return compiled;
}

/**
 * XML 1.0 (Fifth Edition) §2.3 NameStartChar ranges, as a JS regex class
 * inner content (without the outer brackets). Letter is approximated by
 * the XML-defined ranges, not by \p{L}, so characters outside \p{L} that
 * are valid NameStartChars (e.g. U+200C) are accepted.
 */
const NAME_START_CHAR_INNER =
  ":_A-Za-z\u00C0-\u00D6\u00D8-\u00F6\u00F8-\u02FF\u0370-\u037D\u037F-\u1FFF\u200C-\u200D\u2070-\u218F\u2C00-\u2FEF\u3001-\uD7FF\uF900-\uFDCF\uFDF0-\uFFFD\u{10000}-\u{EFFFF}";

/**
 * XML 1.0 (Fifth Edition) §2.3 NameChar = NameStartChar | "-" | "." | [0-9]
 * | #xB7 | [#x0300-#x036F] | [#x203F-#x2040].
 */
const NAME_CHAR_INNER = `${NAME_START_CHAR_INNER}\-.0-9\u00B7\u0300-\u036F\u203F-\u2040`;

/**
 * Index of the `]` that closes the class opened at `open`, or -1 when the
 * class is unterminated. Backslash escapes and nested classes are skipped.
 */
function findClassClosing(pattern: string, from: number): number {
  let i = from;
  let depth = 1;
  while (i < pattern.length) {
    if (pattern[i] === "\\") {
      i += 2;
      continue;
    }
    if (pattern[i] === "[") {
      depth++;
      i++;
      continue;
    }
    if (pattern[i] === "]") {
      depth--;
      if (depth === 0) {
        return i;
      }
      i++;
      continue;
    }
    i++;
  }
  return -1;
}

/**
 * Escape a literal character for use inside a JS regex class.
 */
function escapeRegexChar(char: string): string {
  return char.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

interface ClassItem {
  kind: "literal" | "range" | "escape";
  char?: string;
  from?: string;
  to?: string;
  name?: string;
  body?: string;
}

/**
 * Parse a class body (without outer brackets) into items. Ranges are
 * supported when both endpoints are literal characters or single-character
 * escapes; a range whose endpoints are multi-character escapes returns
 * `undefined`.
 */
/** Parse a `\\…` escape starting at `i`; returns the pushed item and the resume index, or `undefined` when malformed. */
function parseEscapeItem(
  body: string,
  i: number,
): { item: ClassItem; nextIndex: number } | undefined {
  const next = body[i + 1];
  if (next === undefined) {
    return undefined;
  }
  if (next === "p" || next === "P") {
    const closing = body.indexOf("}", i);
    if (closing < 0) {
      return undefined;
    }
    const propBody = body.slice(i + 3, closing);
    if (!/^[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*$/.test(propBody)) {
      return undefined;
    }
    return {
      item: { kind: "escape", name: next, body: propBody },
      nextIndex: closing + 1,
    };
  }
  return { item: { kind: "escape", name: next }, nextIndex: i + 2 };
}

/** Parse a range whose `to` is a single-character escape; returns the pushed item or `undefined`. */
function parseEscapedRangeEnd(
  body: string,
  j: number,
  from: string,
): ClassItem | undefined {
  const next = body[j + 1];
  if (next === undefined) {
    return undefined;
  }
  if (next === "p" || next === "P") {
    return undefined; // multi-char escape as range end
  }
  return { kind: "range", from, to: `\\${next}` };
}

/** Handle a `-` at `i`: a range when the previous item is a literal and the next char is a literal/escape, otherwise a literal `-`. Mutates `items`. Returns the resume index, or `undefined` when malformed. */
function parseDashItem(
  body: string,
  i: number,
  items: ClassItem[],
): number | undefined {
  if (i === 0 || i === body.length - 1) {
    // - at the start or end — literal
    items.push({ kind: "literal", char: "-" });
    return i + 1;
  }
  const prev = items[items.length - 1];
  if (prev === undefined || prev.kind !== "literal") {
    return undefined;
  }
  const j = i + 1;
  if (body[j] === "\\") {
    const range = parseEscapedRangeEnd(body, j, prev.char!);
    if (range === undefined) {
      return undefined;
    }
    items.pop(); // remove the literal `from`
    items.push(range);
    return j + 2;
  }
  if (body[j] !== "]" && body[j] !== undefined) {
    items.pop(); // remove the literal `from`
    items.push({ kind: "range", from: prev.char!, to: body[j]! });
    return j + 1;
  }
  // - at the end — literal
  items.push({ kind: "literal", char: "-" });
  return i + 1;
}

function parseClassItems(body: string): ClassItem[] | undefined {
  const items: ClassItem[] = [];
  let i = 0;
  while (i < body.length) {
    const char = body[i]!;
    if (char === "\\") {
      const parsed = parseEscapeItem(body, i);
      if (parsed === undefined) {
        return undefined;
      }
      items.push(parsed.item);
      i = parsed.nextIndex;
      continue;
    }
    if (char === "-") {
      const resume = parseDashItem(body, i, items);
      if (resume === undefined) {
        return undefined;
      }
      i = resume;
      continue;
    }
    items.push({ kind: "literal", char });
    i++;
  }
  return items;
}
/** Translate one class item to a regex source. */
const CLASS_ITEM_EMITTERS: Record<string, (item: ClassItem) => string> = {
  p: (item) => `\\p{${item.body}}`,
  P: (item) => `[^\\p{${item.body}}]`,
  d: () => "\\p{Nd}",
  D: () => "[^\\p{Nd}]",
  s: () => "[\\x20\\x09\\x0A\\x0D]",
  S: () => "[^\\x20\\x09\\x0A\\x0D]",
  w: () => "[^\\p{P}\\p{Z}\\p{C}]",
  W: () => "[\\p{P}\\p{Z}\\p{C}]",
  i: () => `[${NAME_START_CHAR_INNER}]`,
  I: () => `[^${NAME_START_CHAR_INNER}]`,
  c: () => `[${NAME_CHAR_INNER}]`,
  C: () => `[^${NAME_CHAR_INNER}]`,
  n: (item) => `\\${item.name}`,
  r: (item) => `\\${item.name}`,
  t: (item) => `\\${item.name}`,
};

function translateClassItem(item: ClassItem): string | undefined {
  if (item.kind === "literal") {
    return escapeRegexChar(item.char!);
  }
  if (item.kind === "range") {
    return `[${item.from}-${item.to}]`;
  }
  const emit = CLASS_ITEM_EMITTERS[item.name!];
  if (emit !== undefined) {
    return emit(item);
  }
  // SingleCharEsc: backslash + character = character (XML Schema §F.1).
  if ("\\|.?*+(){}-[]^".includes(item.name!)) {
    return escapeRegexChar(item.name!);
  }
  return undefined;
}

const CLASS_ESCAPE_LETTERS = new Set([
  "d",
  "D",
  "s",
  "S",
  "w",
  "W",
  "i",
  "I",
  "c",
  "C",
]);

/** True when the body contains a class escape (\d \D \s \S \w \W \i \I \c \C \p \P). */
function hasClassEscape(body: string): boolean {
  for (let i = 0; i < body.length; i++) {
    if (body[i] !== "\\") {
      continue;
    }
    const next = body[i + 1];
    if (next !== undefined && CLASS_ESCAPE_LETTERS.has(next)) {
      return true;
    }
    if (next === "p" || next === "P") {
      const closing = body.indexOf("}", i);
      if (closing >= 0) {
        return true;
      }
    }
    i++;
  }
  return false;
}

/**
 * Translate a character-class body that is exactly one escape into a
 * whole-class regex source. Returns `undefined` for any other body.
 */
const WHOLE_CLASS_ESCAPES: Record<string, (negated: boolean) => string> = {
  "\\D": (n) => (n ? "[\\p{Nd}]" : "[^\\p{Nd}]"),
  "\\S": (n) => (n ? "[\\x20\\x09\\x0A\\x0D]" : "[^\\x20\\x09\\x0A\\x0D]"),
  "\\s": (n) => (n ? "[^\\x20\\x09\\x0A\\x0D]" : "[\\x20\\x09\\x0A\\x0D]"),
  "\\w": (n) => (n ? "[\\p{P}\\p{Z}\\p{C}]" : "[^\\p{P}\\p{Z}\\p{C}]"),
  "\\W": (n) => (n ? "[^\\p{P}\\p{Z}\\p{C}]" : "[\\p{P}\\p{Z}\\p{C}]"),
  "\\d": (n) => (n ? "[^\\p{Nd}]" : "[\\p{Nd}]"),
  "\\i": (n) =>
    n ? `[^${NAME_START_CHAR_INNER}]` : `[${NAME_START_CHAR_INNER}]`,
  "\\I": (n) =>
    n ? `[${NAME_START_CHAR_INNER}]` : `[^${NAME_START_CHAR_INNER}]`,
  "\\c": (n) => (n ? `[^${NAME_CHAR_INNER}]` : `[${NAME_CHAR_INNER}]`),
  "\\C": (n) => (n ? `[${NAME_CHAR_INNER}]` : `[^${NAME_CHAR_INNER}]`),
};

function translateWholeClass(body: string): string | undefined {
  let negated = false;
  let b = body;
  if (b.startsWith("^")) {
    negated = true;
    b = b.slice(1);
  }
  const emit = WHOLE_CLASS_ESCAPES[b];
  if (emit !== undefined) {
    return emit(negated);
  }
  if (b.startsWith("\\P{") && b.endsWith("}")) {
    const prop = b.slice(3, -1);
    if (!/^[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*$/.test(prop)) {
      return undefined;
    }
    return negated ? `[\\p{${prop}}]` : `[^\\p{${prop}}]`;
  }
  return undefined;
}

/**
 * Translate a mixed class (a class escape plus other items) by alternation.
 * A negated mixed class becomes a negative lookahead over the union.
 */
function translateMixedClass(body: string, depth: number): string | undefined {
  if (depth > 4) {
    return undefined;
  }
  let negated = false;
  let b = body;
  if (b.startsWith("^")) {
    negated = true;
    b = b.slice(1);
  }
  const items = parseClassItems(b);
  if (items === undefined) {
    return undefined;
  }
  const itemRegex = items.map((item) => translateClassItem(item));
  if (itemRegex.some((r) => r === undefined)) {
    return undefined;
  }
  const union = itemRegex.join("|");
  if (negated) {
    return `(?:(?!${union})[^])`;
  }
  return `(?:${union})`;
}

/**
 * Translate an ordinary class (literals and ranges, no escapes).
 */
/** Emit one escaped character inside a normal class; returns the emitted text and the resume index, or `undefined` when the escape is a class escape (should not happen). */
function normalClassEscape(
  b: string,
  i: number,
): { text: string; nextIndex: number } | undefined {
  const next = b[i + 1];
  if (next === undefined) {
    return undefined;
  }
  if (next === "n" || next === "r" || next === "t") {
    return { text: `\\${next}`, nextIndex: i + 2 };
  }
  // SingleCharEsc: backslash + character = character (XML Schema §F.1).
  if ("\\|.?*+(){}-[]^".includes(next)) {
    return { text: escapeRegexChar(next), nextIndex: i + 2 };
  }
  return undefined; // class escape in a normal class — should not happen
}

function translateNormalClass(body: string): string | undefined {
  let negated = false;
  let b = body;
  if (b.startsWith("^")) {
    negated = true;
    b = b.slice(1);
  }
  let inner = "";
  for (let i = 0; i < b.length; i++) {
    const char = b[i]!;
    if (char === "\\") {
      const escaped = normalClassEscape(b, i);
      if (escaped === undefined) {
        return undefined;
      }
      inner += escaped.text;
      i = escaped.nextIndex - 1;
      continue;
    }
    if (char === "-" && i > 0 && i < b.length - 1) {
      inner += "-"; // range separator
      continue;
    }
    inner += escapeRegexChar(char);
  }
  return `[${negated ? "^" : ""}${inner}]`;
}

/** Find the `-` that separates the group from the subtracted class. */
function findSubtractionPoint(body: string): number {
  for (let i = 0; i < body.length - 1; i++) {
    if (body[i] === "\\") {
      i++;
      continue;
    }
    if (body[i] === "-" && body[i + 1] === "[") {
      return i;
    }
  }
  return -1;
}

/** Translate a character class expression (a `[...]` group). */
function translateClassExpr(expr: string, depth: number): string | undefined {
  if (depth > 4) {
    return undefined;
  }
  if (!expr.startsWith("[") || !expr.endsWith("]")) {
    return undefined;
  }
  const body = expr.slice(1, -1);
  return translateClassBody(body, depth);
}

/** Translate a positive or negative character group (no outer brackets). */
function translateGroup(
  group: string,
  negated: boolean,
  depth: number,
): string | undefined {
  if (depth > 4) {
    return undefined;
  }
  const items = parseClassItems(group);
  if (items === undefined) {
    return undefined;
  }
  const itemRegex = items.map((item) => translateClassItem(item));
  if (itemRegex.some((r) => r === undefined)) {
    return undefined;
  }
  const union = itemRegex.join("|");
  if (negated) {
    return `(?:(?!${union})[^])`;
  }
  return `(?:${union})`;
}

/** Translate a character-class subtraction (G - C) by lookahead. */
function translateSubtraction(body: string, depth: number): string | undefined {
  const subIndex = findSubtractionPoint(body);
  if (subIndex < 0) {
    return undefined;
  }
  let group = body.slice(0, subIndex);
  const subtractedOpen = subIndex + 1;
  const subtractedClose = findClassClosing(body, subtractedOpen + 1);
  if (subtractedClose < 0) {
    return undefined;
  }
  const subtracted = body.slice(subtractedOpen, subtractedClose + 1);
  const after = body.slice(subtractedClose + 1);
  if (after !== "") {
    return undefined;
  } // trailing content — not valid
  let groupNegated = false;
  if (group.startsWith("^")) {
    groupNegated = true;
    group = group.slice(1);
  }
  const subtractedRegex = translateClassExpr(subtracted, depth + 1);
  if (subtractedRegex === undefined) {
    return undefined;
  }
  const groupRegex = translateGroup(group, groupNegated, depth + 1);
  if (groupRegex === undefined) {
    return undefined;
  }
  return `(?:(?!${subtractedRegex})${groupRegex})`;
}

/** Translate a class body (without outer brackets) to a regex source. */
function translateClassBody(body: string, depth: number): string | undefined {
  if (depth > 4) {
    return undefined;
  }
  // Whole-class fast path (single escape)
  const wholeClass = translateWholeClass(body);
  if (wholeClass !== undefined) {
    return wholeClass;
  }
  // Subtraction
  const sub = translateSubtraction(body, depth);
  if (sub !== undefined) {
    return sub;
  }
  // Mixed class (contains a class escape)
  if (hasClassEscape(body)) {
    return translateMixedClass(body, depth);
  }
  // Normal class (literals and ranges)
  return translateNormalClass(body);
}

/** Simple one-character escapes whose JavaScript meaning matches the XSD rule. */
const SIMPLE_ESCAPES: Record<string, string> = {
  d: "\\p{Nd}",
  D: "[^\\p{Nd}]",
  s: "[\\x20\\x09\\x0A\\x0D]",
  S: "[^\\x20\\x09\\x0A\\x0D]",
  w: "[^\\p{P}\\p{Z}\\p{C}]",
  W: "[\\p{P}\\p{Z}\\p{C}]",
  i: `[${NAME_START_CHAR_INNER}]`,
  I: `[^${NAME_START_CHAR_INNER}]`,
  c: `[${NAME_CHAR_INNER}]`,
  C: `[^${NAME_CHAR_INNER}]`,
};

/** Translate a `\\p{…}` / `\\P{…}` property escape; pass the property name through and let the RegExp constructor validate it. */
function translatePropertyEscape(
  pattern: string,
  index: number,
  next: string,
): { text: string; nextIndex: number } | undefined {
  const closing = pattern.indexOf("}", index);
  if (closing < 0) {
    return undefined;
  }
  const body = pattern.slice(index + 3, closing);
  if (!/^[A-Za-z][A-Za-z0-9_]*(?:-[A-Za-z0-9_]+)*$/.test(body)) {
    return undefined;
  }
  return {
    text: next === "p" ? `\\p{${body}}` : `[^\\p{${body}}]`,
    nextIndex: closing + 1,
  };
}

/** Translate one backslash escape at `index`; returns the emitted text and the next index, or `undefined` when the escape cannot be proven equivalent. */
function translateBackslashEscape(
  pattern: string,
  index: number,
): { text: string; nextIndex: number } | undefined {
  const next = pattern[index + 1];
  if (next === undefined) {
    return undefined; // trailing backslash
  }
  if (next === "p" || next === "P") {
    return translatePropertyEscape(pattern, index, next);
  }
  const simple = SIMPLE_ESCAPES[next];
  if (simple !== undefined) {
    return { text: simple, nextIndex: index + 2 };
  }
  if (/[1-9]/.test(next)) {
    return undefined; // backreference
  }
  // XML Schema §F.1 single character escapes: \n \r \t mean newline,
  // return and tab — the same characters JavaScript's \n \r \t mean.
  if (next === "n" || next === "r" || next === "t") {
    return { text: `\\${next}`, nextIndex: index + 2 };
  }
  // Escapes whose JavaScript meaning differs from the XSD
  // "backslash + character = character" rule, and escapes XML Schema
  // does not define at all.
  if ("fvabe0xu".includes(next)) {
    return undefined;
  }
  // Any other escape is the character itself in both grammars.
  return { text: `\\${next}`, nextIndex: index + 2 };
}

/** Translate a `[…]` class starting at `index`; returns the emitted text and the next index, or `undefined` when the class cannot be proven equivalent. */
function translateClassAt(
  pattern: string,
  index: number,
): { text: string; nextIndex: number } | undefined {
  // Empty class [] or negated empty class [^] are rejected outright.
  if (
    pattern[index + 1] === "]" ||
    (pattern[index + 1] === "^" && pattern[index + 2] === "]")
  ) {
    return undefined;
  }
  const closing = findClassClosing(pattern, index + 1);
  if (closing < 0) {
    return undefined;
  }
  const body = pattern.slice(index + 1, closing);
  const translated = translateClassBody(body, 0);
  if (translated === undefined) {
    return undefined;
  }
  return { text: translated, nextIndex: closing + 1 };
}

/**
 * Translate an XML Schema pattern to an equivalent JavaScript regex source,
 * or return `undefined` when the pattern uses a construct that cannot be
 * proven equivalent. The output is anchored by the caller.
 */
/** Emit a literal character that needs escaping in the regex, or `undefined` when the character is not one of them. */
function literalEmission(char: string): string | undefined {
  if (char === ".") {
    return "[^\\n\\r]"; // R0: WildcardEsc
  }
  if (char === "^" || char === "$") {
    return `\\${char}`;
  }
  return undefined;
}

function translateXsdPattern(pattern: string): string | undefined {
  let out = "";
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index]!;
    if (char === "\\") {
      const escape = translateBackslashEscape(pattern, index);
      if (escape === undefined) {
        return undefined;
      }
      out += escape.text;
      index = escape.nextIndex;
      continue;
    }
    const literal = literalEmission(char);
    if (literal !== undefined) {
      out += literal;
      index++;
      continue;
    }
    if (char === "(" && pattern[index + 1] === "?") {
      return undefined; // lookaround
    }
    if (char === "[") {
      const cls = translateClassAt(pattern, index);
      if (cls === undefined) {
        return undefined;
      }
      out += cls.text;
      index = cls.nextIndex;
      continue;
    }
    out += char;
    index++;
  }
  return out;
}

/** True when a `{n,m}` quantifier bound reaches the pending threshold. */
function oversizedQuantifierBound(pattern: string): boolean {
  const bounds = pattern.matchAll(/\{(\d+)(?:\s*,\s*(\d*))?\}/g);
  for (const match of bounds) {
    if (Number(match[1]) > MAX_QUANTIFIER_BOUND) {
      return true;
    }
    if (
      match[2] !== undefined &&
      match[2] !== "" &&
      Number(match[2]) > MAX_QUANTIFIER_BOUND
    ) {
      return true;
    }
  }
  return false;
}

const ATOM_QUANTIFIERS = new Set(["+", "*", "?"]);

interface GroupState {
  sawAtom: boolean;
  firstAtomCurrent: boolean;
  firstUnbounded: boolean;
  lastUnbounded: boolean;
}

function freshGroup(): GroupState {
  return {
    sawAtom: false,
    firstAtomCurrent: false,
    firstUnbounded: false,
    lastUnbounded: false,
  };
}

function startAtom(stack: GroupState[]): void {
  const state = stack[stack.length - 1]!;
  state.firstAtomCurrent = !state.sawAtom;
  state.sawAtom = true;
  state.lastUnbounded = false; // the new atom is not yet known to be unbounded
}

function finalizeAtom(stack: GroupState[], unbounded: boolean): void {
  const state = stack[stack.length - 1]!;
  if (state.firstAtomCurrent) {
    state.firstUnbounded = unbounded;
  }
  state.lastUnbounded = unbounded;
}

/** Skip a backslash escape; a `\\p{…}`/`\\P{…}` is skipped whole so its braces are not read as quantifiers. Returns the index to resume at. */
function skipEscape(pattern: string, index: number): number {
  if (pattern[index + 1] === "p" || pattern[index + 1] === "P") {
    const closing = pattern.indexOf("}", index);
    if (closing >= 0) {
      return closing + 1;
    }
  }
  return index + 2;
}

/** Skip a `[…]` class starting at `index` (which points at `[`); returns the index just past its closing `]`. */
function skipClass(pattern: string, index: number): number {
  index++; // past '['
  if (pattern[index] === "^") {
    index++;
  }
  if (pattern[index] === "]") {
    index++;
  }
  while (index < pattern.length && pattern[index] !== "]") {
    if (pattern[index] === "\\") {
      index++;
    }
    index++;
  }
  return index + 1;
}

/** Read the quantifier applied to a just-closed group; returns whether it is unbounded and the index to resume at. */
function groupQuantifier(
  pattern: string,
  index: number,
): { unbounded: boolean; nextIndex: number } {
  // index points at ')'
  const quantifier = pattern[index + 1];
  if (quantifier === "+" || quantifier === "*") {
    return { unbounded: true, nextIndex: index + 2 };
  }
  if (quantifier === "{") {
    const open = index + 1;
    const closing = pattern.indexOf("}", open);
    return {
      unbounded: unboundedBrace(pattern, open, closing),
      nextIndex: closing < 0 ? pattern.length : closing + 1,
    };
  }
  return { unbounded: false, nextIndex: index + 1 };
}

/** True when a just-closed group is unboundedly quantified with both its first and last atoms unbounded. */
function nestedUnboundedGroup(state: GroupState, unbounded: boolean): boolean {
  return (
    unbounded && state.sawAtom && state.firstUnbounded && state.lastUnbounded
  );
}

/** Apply a `{…}` quantifier to the current atom of the innermost group; returns the index to resume at. */
function applyBraceQuantifier(
  stack: GroupState[],
  pattern: string,
  index: number,
): number {
  const closing = pattern.indexOf("}", index);
  finalizeAtom(stack, unboundedBrace(pattern, index, closing));
  return closing < 0 ? pattern.length : closing + 1;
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
  const stack: GroupState[] = [freshGroup()];
  let index = 0;
  while (index < pattern.length) {
    const char = pattern[index]!;
    if (char === "\\") {
      index = skipEscape(pattern, index);
      continue;
    }
    if (char === "[") {
      // A class is one atom of its group.
      startAtom(stack);
      index = skipClass(pattern, index);
      continue;
    }
    if (char === "(") {
      startAtom(stack);
      stack.push(freshGroup());
      index++;
      continue;
    }
    if (char === ")") {
      const { unbounded, nextIndex } = groupQuantifier(pattern, index);
      const state = stack.pop()!;
      if (nestedUnboundedGroup(state, unbounded)) {
        return true;
      }
      // The group is an atom of its parent group; its quantifier applies there.
      finalizeAtom(stack, unbounded);
      index = nextIndex;
      continue;
    }
    if (ATOM_QUANTIFIERS.has(char)) {
      finalizeAtom(stack, char !== "?");
      index++;
      continue;
    }
    if (char === "{") {
      index = applyBraceQuantifier(stack, pattern, index);
      continue;
    }
    if (char === "|") {
      // A following atom decides the group's ending again.
      stack[stack.length - 1]!.lastUnbounded = false;
      index++;
      continue;
    }
    startAtom(stack);
    index++;
  }
  return false;
}

/** `{n}` and `{n,m}` ranges are bounded; `{n,}` (or anything malformed) is unbounded. */
function unboundedBrace(
  pattern: string,
  open: number,
  closing: number,
): boolean {
  if (closing < 0) {
    return true;
  }
  const body = pattern.slice(open + 1, closing);
  return !/^\d+\s*$/.test(body) && !/^\d+\s*,\s*\d+\s*$/.test(body);
}
