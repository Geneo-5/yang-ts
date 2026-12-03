import { describe, expect, it } from "vitest";
import { compileXsdPattern } from "../src/types/xsd-pattern.js";

// Stage 7b P2 regression: the XSD→JS pattern translator. Patterns that the
// conservative subset used to keep pending (\d \D \s \S \p{…} \P{…}, out-of-class
// ^/$) now compile to an equivalent JavaScript regex; patterns that cannot be
// proven equivalent still stay pending.

describe("XSD pattern translator (Stage 7b P2)", () => {
  it("translates \\d to the Unicode decimal-digit class", () => {
    const compiled = compileXsdPattern("\\d{3}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("123")).toBe(true);
    expect(compiled!.test("٠١٢")).toBe(true); // Arabic-Indic digits are Nd
    expect(compiled!.test("abc")).toBe(false);
    expect(compiled!.test("12a")).toBe(false);
  });

  it("translates \\D to the complement of the decimal-digit class", () => {
    const compiled = compileXsdPattern("\\D{3}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("abc")).toBe(true);
    expect(compiled!.test("123")).toBe(false);
    expect(compiled!.test("١٢٣")).toBe(false); // Arabic-Indic digits are Nd
  });

  it("translates \\s to XML whitespace (space, tab, LF, CR)", () => {
    const compiled = compileXsdPattern("\\s{2}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("  ")).toBe(true);
    expect(compiled!.test("\t\n")).toBe(true);
    expect(compiled!.test(" \r")).toBe(true);
    expect(compiled!.test(" ")).toBe(false);
    expect(compiled!.test("a")).toBe(false);
    expect(compiled!.test("\x0B")).toBe(false); // vertical tab is not XML whitespace
  });

  it("translates \\S to the complement of XML whitespace", () => {
    const compiled = compileXsdPattern("\\S{2}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("ab")).toBe(true);
    expect(compiled!.test(" ")).toBe(false);
    expect(compiled!.test("\t")).toBe(false);
  });

  it("translates \\p{…} and \\P{…} to Unicode property classes", () => {
    const upper = compileXsdPattern("\\p{Lu}+");
    expect(upper).toBeInstanceOf(RegExp);
    expect(upper!.test("ABC")).toBe(true);
    expect(upper!.test("Ä")).toBe(true);
    expect(upper!.test("abc")).toBe(false);
    expect(upper!.test("123")).toBe(false);

    const lower = compileXsdPattern("\\P{Lu}+");
    expect(lower).toBeInstanceOf(RegExp);
    expect(lower!.test("abc")).toBe(true);
    expect(lower!.test("123")).toBe(true);
    expect(lower!.test("ABC")).toBe(false);

    const numbers = compileXsdPattern("\\p{N}+");
    expect(numbers).toBeInstanceOf(RegExp);
    expect(numbers!.test("123")).toBe(true);
    expect(numbers!.test("١٢٣")).toBe(true);
    expect(numbers!.test("abc")).toBe(false);

    const zone = compileXsdPattern("\\p{N}\\p{L}");
    expect(zone).toBeInstanceOf(RegExp);
    expect(zone!.test("١A")).toBe(true);
    expect(zone!.test("١٢٣")).toBe(false);
  });

  it("translates out-of-class ^ and $ to literal characters", () => {
    const anchored = compileXsdPattern("^ab$");
    expect(anchored).toBeInstanceOf(RegExp);
    expect(anchored!.test("^ab$")).toBe(true);
    expect(anchored!.test("ab")).toBe(false);
    expect(anchored!.test("^ab$x")).toBe(false);

    const mid = compileXsdPattern("a^b");
    expect(mid).toBeInstanceOf(RegExp);
    expect(mid!.test("a^b")).toBe(true);
    expect(mid!.test("ab")).toBe(false);

    const end = compileXsdPattern("a$b");
    expect(end).toBeInstanceOf(RegExp);
    expect(end!.test("a$b")).toBe(true);
    expect(end!.test("ab")).toBe(false);
  });

  it("translates \\d inside a character class", () => {
    const compiled = compileXsdPattern("[\\d]{3}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("123")).toBe(true);
    expect(compiled!.test("abc")).toBe(false);
  });

  it("translates \\p{…} inside a character class", () => {
    const compiled = compileXsdPattern("[\\p{Lu}]+");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("ABC")).toBe(true);
    expect(compiled!.test("abc")).toBe(false);
  });

  it("compiles the ietf-inet-types zone-suffix pattern", () => {
    const compiled = compileXsdPattern(
      "(([0-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-5])\\.){3}([0-9]|[1-9][0-9]|1[0-9][0-9]|2[0-4][0-9]|25[0-5])(%[\\p{N}\\p{L}]+)?",
    );
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("192.168.0.1")).toBe(true);
    expect(compiled!.test("192.168.0.1%zone")).toBe(true);
    expect(compiled!.test("192.168.0.256")).toBe(false);
    expect(compiled!.test("192.168.0.1%")).toBe(false);
  });

  it("translates \\n \\r \\t to the XML Schema single character escapes", () => {
    const newline = compileXsdPattern("\\n");
    expect(newline).toBeInstanceOf(RegExp);
    expect(newline!.test("\n")).toBe(true);
    expect(newline!.test("n")).toBe(false);

    const carriageReturn = compileXsdPattern("\\r");
    expect(carriageReturn).toBeInstanceOf(RegExp);
    expect(carriageReturn!.test("\r")).toBe(true);
    expect(carriageReturn!.test("r")).toBe(false);

    const tab = compileXsdPattern("\\t");
    expect(tab).toBeInstanceOf(RegExp);
    expect(tab!.test("\t")).toBe(true);
    expect(tab!.test("t")).toBe(false);

    const mixed = compileXsdPattern("a\\nb\\tc\\rd");
    expect(mixed).toBeInstanceOf(RegExp);
    expect(mixed!.test("a\nb\tc\rd")).toBe(true);
    expect(mixed!.test("anbctrd")).toBe(false);
  });

  it("translates \\i and \\I to the XML Schema initial-name character class", () => {
    // XML Schema 2.0 section F.1: \i = Letter | '_' | ':' (initial name
    // characters), \I = [^\i]. Letter is a Unicode letter (\p{L}).
    const initial = compileXsdPattern("\\i");
    expect(initial).toBeInstanceOf(RegExp);
    expect(initial!.test("a")).toBe(true);
    expect(initial!.test("_")).toBe(true);
    expect(initial!.test(":")).toBe(true);
    expect(initial!.test("Ä")).toBe(true);
    expect(initial!.test("1")).toBe(false);
    expect(initial!.test("!")).toBe(false);
    expect(initial!.test(" ")).toBe(false);

    const notInitial = compileXsdPattern("\\I");
    expect(notInitial).toBeInstanceOf(RegExp);
    expect(notInitial!.test("1")).toBe(true);
    expect(notInitial!.test("!")).toBe(true);
    expect(notInitial!.test(" ")).toBe(true);
    expect(notInitial!.test("a")).toBe(false);
    expect(notInitial!.test("_")).toBe(false);
    expect(notInitial!.test(":")).toBe(false);

    // \i inside a character class is a positive class item.
    const inClass = compileXsdPattern("[\\i]{2}");
    expect(inClass).toBeInstanceOf(RegExp);
    expect(inClass!.test("a_")).toBe(true);
    expect(inClass!.test("1a")).toBe(false);

    // \I inside a character class is a complement, translated whole.
    const wholeNotInitial = compileXsdPattern("[\\I]{2}");
    expect(wholeNotInitial).toBeInstanceOf(RegExp);
    expect(wholeNotInitial!.test("12")).toBe(true);
    expect(wholeNotInitial!.test("aa")).toBe(false);
  });

  it("keeps divergent escapes pending (\\w \\b \\x \\u \\c \\W \\C)", () => {
    for (const pattern of ["\\w+", "\\b", "\\x41", "\\u0041", "\\cA", "\\W", "\\C"]) {
      expect(compileXsdPattern(pattern), `pattern ${JSON.stringify(pattern)} must stay pending`).toBeUndefined();
    }
  });

  it("keeps backreferences, lookarounds, subtraction and empty classes pending", () => {
    for (const pattern of ["\\1", "(?=a)", "[a-[b]]", "[]", "[^]", "\\D", "\\S"]) {
      if (pattern === "\\D" || pattern === "\\S") continue; // complements outside classes compile
      expect(compileXsdPattern(pattern), `pattern ${JSON.stringify(pattern)} must stay pending`).toBeUndefined();
    }
  });

  it("translates complement escapes inside a character class", () => {
    const notDigit = compileXsdPattern("[\\D]{2}");
    expect(notDigit).toBeInstanceOf(RegExp);
    expect(notDigit!.test("ab")).toBe(true);
    expect(notDigit!.test("1a")).toBe(false);
    expect(notDigit!.test("١٢")).toBe(false); // Arabic-Indic digits are Nd

    const notSpace = compileXsdPattern("[\\S]{2}");
    expect(notSpace).toBeInstanceOf(RegExp);
    expect(notSpace!.test("ab")).toBe(true);
    expect(notSpace!.test("a ")).toBe(false);
    expect(notSpace!.test("\t")).toBe(false);

    const notUpper = compileXsdPattern("[\\P{Lu}]{2}");
    expect(notUpper).toBeInstanceOf(RegExp);
    expect(notUpper!.test("ab")).toBe(true);
    expect(notUpper!.test("AB")).toBe(false);
  });

  it("translates XML whitespace inside a character class", () => {
    const whitespace = compileXsdPattern("[\\s]{2}");
    expect(whitespace).toBeInstanceOf(RegExp);
    expect(whitespace!.test("  ")).toBe(true);
    expect(whitespace!.test("\t\n")).toBe(true);
    expect(whitespace!.test("a ")).toBe(false);
  });

  it("keeps mixed complement classes pending", () => {
    expect(compileXsdPattern("[\\Dabc]")).toBeUndefined();
    expect(compileXsdPattern("[\\S\\w]")).toBeUndefined();
  });

  it("keeps ReDoS-shaped patterns pending", () => {
    expect(compileXsdPattern("(a+)+")).toBeUndefined();
    expect(compileXsdPattern("(a*b*)*")).toBeUndefined();
  });

  it("still compiles ordinary patterns", () => {
    expect(compileXsdPattern("[a-z]+")).toBeInstanceOf(RegExp);
    expect(compileXsdPattern("(ab|cd)+")).toBeInstanceOf(RegExp);
    expect(compileXsdPattern("[a-z]+(-[a-z]+)*")).toBeInstanceOf(RegExp);
  });
});
