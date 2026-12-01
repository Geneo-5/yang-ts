import { describe, expect, it } from "vitest";
import { compileXsdPattern } from "../src/types/xsd-pattern.js";

// Stage 7b P2: the XSD -> JavaScript pattern translator. `compileXsdPattern`
// returns a RegExp for the Unicode-aware subset and `undefined` for anything it
// must keep pending ("unknown is never valid"). RFC 7950 section 9.4.6 / RFC 6991.
describe("compileXsdPattern (XSD -> JS translator)", () => {
  it("translates the positive shorthand classes to Unicode-wide sets", () => {
    const d = compileXsdPattern("\\d+")!;
    expect(d).toBeInstanceOf(RegExp);
    expect(d.test("123")).toBe(true);
    expect(d.test("٣٤٥")).toBe(true); // Unicode Nd digits
    expect(d.test("12a")).toBe(false);
    expect(d.test("")).toBe(false);

    const w = compileXsdPattern("\\w+")!;
    expect(w.test("abc123_")).toBe(true);
    expect(w.test("a b")).toBe(false); // whitespace is not a word character

    const s = compileXsdPattern("\\s+")!;
    expect(s.test(" \t\n")).toBe(true);
    expect(s.test("ab")).toBe(false);

    // Inside a character class, too.
    expect(compileXsdPattern("[\\d0-9]+")!.test("09")).toBe(true);
    expect(compileXsdPattern("[\\da-z]+")!.test("a1")).toBe(true);
  });

  it("translates the negated shorthand classes outside a character class", () => {
    expect(compileXsdPattern("\\D+")!.test("abc")).toBe(true);
    expect(compileXsdPattern("\\D+")!.test("123")).toBe(false);
    expect(compileXsdPattern("\\W+")!.test("!@#")).toBe(true);
    expect(compileXsdPattern("\\W+")!.test("abc")).toBe(false);
    expect(compileXsdPattern("\\S+")!.test("ab")).toBe(true);
    expect(compileXsdPattern("\\S+")!.test(" \t")).toBe(false);
  });

  it("passes Unicode property escapes through under the unicode flag", () => {
    const p = compileXsdPattern("[\\p{N}\\p{L}]+")!;
    expect(p.test("eth0")).toBe(true);
    expect(p.test("%1")).toBe(false);
    expect(compileXsdPattern("\\p{Lu}+")!.test("ABC")).toBe(true);
    expect(compileXsdPattern("\\p{Lu}+")!.test("abc")).toBe(false);
    // The IETF inet-address zone-index shape validates end to end.
    const zone = compileXsdPattern("%[\\p{N}\\p{L}]+")!;
    expect(zone.test("%eth0")).toBe(true);
    expect(zone.test("%12")).toBe(true);
    expect(zone.test("%")).toBe(false);
  });

  it("keeps property names JavaScript does not know pending", () => {
    expect(compileXsdPattern("\\p{Latin}+")).toBeUndefined(); // a script, unknown to JS
    expect(compileXsdPattern("[\\p{Foo}]")).toBeUndefined(); // unknown property name
    expect(compileXsdPattern("\\p")).toBeUndefined(); // bare \p
  });

  it("keeps the divergent or inexpressible constructs pending", () => {
    // Identity/class escapes, other REBOL escapes and backreferences.
    expect(compileXsdPattern("\\i")).toBeUndefined();
    expect(compileXsdPattern("\\c")).toBeUndefined();
    expect(compileXsdPattern("a\\1")).toBeUndefined();
    expect(compileXsdPattern("\\x41")).toBeUndefined();
    // (? groups, class subtraction and ^ / $ outside a class.
    expect(compileXsdPattern("(?=a)")).toBeUndefined();
    expect(compileXsdPattern("[a-[aeiou]]")).toBeUndefined();
    expect(compileXsdPattern("^ab$")).toBeUndefined();
    expect(compileXsdPattern("a^b")).toBeUndefined();
    // A negation shorthand inside a character class is not expressible.
    expect(compileXsdPattern("[\\D0-9]")).toBeUndefined();
  });

  it("still anchors, rejects ReDoS shapes, and lets ordinary patterns compile", () => {
    expect(compileXsdPattern("[a-z]+")!.test("Example")).toBe(false);
    expect(compileXsdPattern("[a-z]+(-[a-z]+)*")!.test("mgmt-lan")).toBe(true);
    expect(compileXsdPattern("(a+)+")).toBeUndefined();
    expect(compileXsdPattern("[a-z]{2000}")).toBeUndefined();
  });
});