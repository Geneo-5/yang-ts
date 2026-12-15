import { describe, expect, it } from "vitest";
import { compileXsdPattern } from "../src/types/xsd-pattern.js";

// Arm-level characterization of the XSD pattern translator: the clusters the
// Stage 7b translator tests never reach — whole-class negated arms, mixed-class
// item arms, subtraction nesting guards, quantifier/ReDoS guards and the text
// cache ceiling. Pending patterns assert `undefined` (fail-closed), compiling
// patterns assert an anchored RegExp.

describe("xsd-pattern coverage: whole-class arms", () => {
  it.each([
    ["[\\w]", "w"],
    ["[^\\w]", " "],
    ["[\\W]", " "],
    ["[^\\W]", "w"],
    ["[\\d]", "5"],
    ["[^\\d]", "x"],
    ["[\\D]", "x"],
    ["[^\\D]", "5"],
    ["[\\s]", " "],
    ["[^\\s]", "x"],
    ["[\\S]", "x"],
    ["[^\\S]", " "],
    ["[\\i]", "A"],
    ["[^\\i]", "5"],
    ["[\\I]", "5"],
    ["[^\\I]", "A"],
    ["[\\c]", "A"],
    ["[^\\c]", " "],
    ["[\\C]", " "],
    ["[^\\C]", "A"],
  ])("compiles %s", (pattern, sample) => {
    const compiled = compileXsdPattern(pattern);
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test(sample)).toBe(true);
  });

  it("compiles negated P-property whole classes and refuses a malformed property", () => {
    expect(compileXsdPattern("[\\P{L}]")).toBeInstanceOf(RegExp);
    expect(compileXsdPattern("[^\\P{L}]")).toBeInstanceOf(RegExp);
    expect(compileXsdPattern("[\\P{!}]")).toBeUndefined();
  });
});

describe("xsd-pattern coverage: mixed-class item arms", () => {
  it.each([
    ["[\\dx]", "5"],
    ["[\\sx]", " "],
    ["[\\Sx]", "x"],
    ["[\\wx]", "w"],
    ["[\\Wx]", " "],
    ["[\\ix]", "A"],
    ["[\\Ix]", "5"],
    ["[\\cx]", "A"],
    ["[\\Cx]", " "],
    ["[\\nx]", "\n"],
  ])("compiles %s", (pattern, sample) => {
    const compiled = compileXsdPattern(pattern);
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test(sample)).toBe(true);
  });

  it("compiles a mixed P-property class", () => {
    const compiled = compileXsdPattern("[\\P{L}x]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("5")).toBe(true);
    expect(compiled!.test("x")).toBe(true);
  });

  it("compiles a SingleCharEsc item inside a mixed class", () => {
    const compiled = compileXsdPattern("[\\\\x]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("\\")).toBe(true);
    expect(compiled!.test("x")).toBe(true);
  });

  it("keeps untranslatable mixed classes pending", () => {
    expect(compileXsdPattern("[\\fx]")).toBeUndefined();
    expect(compileXsdPattern("[\\d-a]")).toBeUndefined();
    expect(compileXsdPattern("[\\p{")).toBeUndefined();
    expect(compileXsdPattern("[\\p{!}]")).toBeUndefined();
    expect(compileXsdPattern("[a-\\p]")).toBeUndefined();
  });
});

describe("xsd-pattern coverage: class parsing arms", () => {
  it("treats a leading or trailing dash as a literal", () => {
    expect(compileXsdPattern("[-a]")).toBeInstanceOf(RegExp);
    expect(compileXsdPattern("[a-]")).toBeInstanceOf(RegExp);
  });

  it("keeps a range whose from-endpoint is not a literal pending", () => {
    expect(compileXsdPattern("[\\d-a]")).toBeUndefined();
  });

  it("keeps a range whose to-endpoint is a multi-character escape pending", () => {
    // The translated range is invalid, so the pattern stays pending.
    expect(compileXsdPattern("[a-\\d]")).toBeUndefined();
  });

  it("compiles a normal class with an n/r/t escape and a SingleCharEsc", () => {
    expect(compileXsdPattern("[\\n]")).toBeInstanceOf(RegExp);
    expect(compileXsdPattern("[\\a]")).toBeUndefined();
  });
});

describe("xsd-pattern coverage: subtraction arms", () => {
  it("keeps an unterminated subtracted class pending", () => {
    expect(compileXsdPattern("[a-[b]")).toBeUndefined();
  });

  it("keeps trailing content after the subtracted class pending", () => {
    expect(compileXsdPattern("[a-[b]c]")).toBeUndefined();
  });

  it("keeps a subtracted class that does not translate pending", () => {
    expect(compileXsdPattern("[a-[\\fx]]")).toBeUndefined();
  });

  it("keeps a group that does not translate pending", () => {
    expect(compileXsdPattern("[\\fx-[a]]")).toBeUndefined();
    expect(compileXsdPattern("[\\d-a-[b]]")).toBeUndefined();
  });

  it("keeps deeply nested subtractions pending past the nesting cap", () => {
    expect(compileXsdPattern("[a-[b-[c-[d-[e-[f]]]]]]")).toBeUndefined();
    expect(compileXsdPattern("[a-[b-[c-[d-[e-[f-[g]]]]]]]")).toBeUndefined();
  });
});

describe("xsd-pattern coverage: top-level escape arms", () => {
  it("keeps a trailing backslash pending", () => {
    expect(compileXsdPattern("abc\\")).toBeUndefined();
  });

  it("keeps an unterminated or malformed \\p escape pending", () => {
    expect(compileXsdPattern("\\p{")).toBeUndefined();
    expect(compileXsdPattern("\\p{!}")).toBeUndefined();
  });

  it("keeps a class that does not translate pending", () => {
    expect(compileXsdPattern("[\\fx]")).toBeUndefined();
  });
});

describe("xsd-pattern coverage: quantifier and ReDoS guards", () => {
  it("keeps an upper bound at or above the pending threshold pending", () => {
    expect(compileXsdPattern("a{1,1000}")).toBeUndefined();
  });

  it("keeps a group followed by a malformed brace pending", () => {
    expect(compileXsdPattern("(a{")).toBeUndefined();
  });

  it("compiles a group followed by a bounded brace", () => {
    const compiled = compileXsdPattern("(a){2}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("aa")).toBe(true);
    expect(compiled!.test("a")).toBe(false);
  });

  it("compiles a bare bounded brace", () => {
    const compiled = compileXsdPattern("a{2}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("aa")).toBe(true);
    expect(compiled!.test("a")).toBe(false);
  });

  it("keeps a \\p escape without a closing brace pending", () => {
    expect(compileXsdPattern("\\p")).toBeUndefined();
  });
});

describe("xsd-pattern coverage: text cache ceiling", () => {
  it("clears the cache past the ceiling without breaking compilation", () => {
    for (let index = 0; index < 2049; index++) {
      expect(compileXsdPattern(`ceiling-${index}`)).toBeInstanceOf(RegExp);
    }
    expect(compileXsdPattern("ceiling-trigger")).toBeInstanceOf(RegExp);
  });
});

describe("xsd-pattern coverage: arms reached only via subtraction and mixed paths", () => {
  it("keeps a subtraction group that does not translate pending", () => {
    // Group `\p{` reaches parseClassItems with no closing brace.
    expect(compileXsdPattern("[\\p{-[x]]")).toBeUndefined();
  });

  it("treats a trailing dash as a literal inside a mixed class", () => {
    const compiled = compileXsdPattern("[\\d-]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("5")).toBe(true);
    expect(compiled!.test("-")).toBe(true);
  });

  it("keeps a p escape as a range end pending", () => {
    expect(compileXsdPattern("[\\da-\\p]")).toBeUndefined();
  });

  it("compiles n/r/t escape items inside a mixed class", () => {
    const compiled = compileXsdPattern("[\\d\\n]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("5")).toBe(true);
    expect(compiled!.test("\n")).toBe(true);
  });

  it("compiles a SingleCharEsc item inside a mixed class", () => {
    const compiled = compileXsdPattern("[\\d\\\\]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("5")).toBe(true);
    expect(compiled!.test("\\")).toBe(true);
  });

  it("keeps a mixed class with an untranslatable escape pending", () => {
    expect(compileXsdPattern("[\\df\\x]")).toBeUndefined();
  });

  it("compiles a negated mixed class", () => {
    const compiled = compileXsdPattern("[^\\dx]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test(" ")).toBe(true);
    expect(compiled!.test("5")).toBe(false);
    expect(compiled!.test("x")).toBe(false);
  });

  it("compiles a negated normal class", () => {
    const compiled = compileXsdPattern("[^ab]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("c")).toBe(true);
    expect(compiled!.test("a")).toBe(false);
  });

  it("compiles a plain range inside a mixed class", () => {
    const compiled = compileXsdPattern("[\\da-b]");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("5")).toBe(true);
    expect(compiled!.test("a")).toBe(true);
    expect(compiled!.test("b")).toBe(true);
    expect(compiled!.test("c")).toBe(false);
  });

  it("keeps trailing content after a subtracted class pending", () => {
    expect(compileXsdPattern("[\\da-[b]x]")).toBeUndefined();
  });

  it("keeps a subtracted class that does not translate pending", () => {
    expect(compileXsdPattern("[\\da-[\\fx]]")).toBeUndefined();
  });

  it("keeps a subtraction group that does not translate pending", () => {
    expect(compileXsdPattern("[\\df\\x-[y]]")).toBeUndefined();
  });

  it("keeps a lower bound at or above the pending threshold pending", () => {
    expect(compileXsdPattern("a{1000}")).toBeUndefined();
  });

  it("keeps a group followed by a malformed brace pending", () => {
    expect(compileXsdPattern("(a){")).toBeUndefined();
  });

  it("compiles a bounded range quantifier", () => {
    const compiled = compileXsdPattern("a{1,2}");
    expect(compiled).toBeInstanceOf(RegExp);
    expect(compiled!.test("a")).toBe(true);
    expect(compiled!.test("aa")).toBe(true);
    expect(compiled!.test("aaa")).toBe(false);
  });
});
