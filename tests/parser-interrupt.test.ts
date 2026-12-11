import { describe, expect, it } from "vitest";
import {
  parseYang,
  resolveModuleSet,
  YangParseInterruptedError,
} from "../src/index.js";

// Stage 1 regression: the synchronous parser honors a cooperative budget.
// Before this fix, deadline/abort were only checked before each load, so a
// large document could not be interrupted mid-parse.

const bigDocument = (statements: number): string => {
  const parts = [
    "module big { yang-version 1.1;",
    '  namespace "urn:big";',
    "  prefix b;",
  ];
  for (let index = 0; index < statements; index++) {
    parts.push(`  leaf leaf-${index} { type string; }`);
  }
  parts.push("}");
  return parts.join("\n");
};

describe("interruptible parser (Stage 1)", () => {
  it("throws YangParseInterruptedError when the signal is aborted mid-parse", () => {
    const controller = new AbortController();
    // Abort before the parse: the first statement boundary must fire.
    controller.abort();
    expect(() =>
      parseYang(bigDocument(50), { signal: controller.signal }),
    ).toThrow(YangParseInterruptedError);
    try {
      parseYang(bigDocument(50), { signal: controller.signal });
    } catch (error) {
      expect(error).toBeInstanceOf(YangParseInterruptedError);
      expect((error as YangParseInterruptedError).reason).toBe("cancelled");
    }
  });

  it("throws YangParseInterruptedError when the deadline is spent mid-parse", () => {
    try {
      // A spent deadline must be expressed deterministically: the parser's
      // boundary check compares strictly (`elapsed > deadlineMs`), so 0 only
      // fires when a whole millisecond has elapsed and flakes on fast runs.
      parseYang(bigDocument(50), { deadlineMs: -1 });
      expect.unreachable("the deadline must fire");
    } catch (error) {
      expect(error).toBeInstanceOf(YangParseInterruptedError);
      expect((error as YangParseInterruptedError).reason).toBe("deadline");
    }
  });

  it("still parses a document with no options (backward compatibility)", () => {
    const module = parseYang(bigDocument(20));
    expect(module.keyword).toBe("module");
    expect(module.argument).toBe("big");
  });

  it("still parses a document with an unused signal and deadline", () => {
    const controller = new AbortController();
    const module = parseYang(bigDocument(20), {
      signal: controller.signal,
      deadlineMs: 60_000,
    });
    expect(module.keyword).toBe("module");
  });

  it("resolveModuleSet reports a cancelled diagnostic when the parser is interrupted mid-load", async () => {
    const controller = new AbortController();
    const root = parseYang(
      `module root { yang-version 1.1; namespace "urn:root"; prefix r; import dep { prefix d; } }`,
    );
    const loader = {
      async loadModule(name: string) {
        if (name !== "dep") {
          return undefined;
        }
        // Abort during the load, before the parse: the parser must refuse the
        // document instead of returning it.
        controller.abort();
        return bigDocument(50);
      },
    };
    const result = await resolveModuleSet([root], loader, {
      signal: controller.signal,
    });
    expect(result.diagnostics.some((item) => item.code === "cancelled")).toBe(
      true,
    );
    expect(result.modules.some((module) => module.argument === "dep")).toBe(
      false,
    );
  });

  it("resolveModuleSet reports a budget-exceeded diagnostic when the parse deadline is spent mid-load", async () => {
    const root = parseYang(
      `module root { yang-version 1.1; namespace "urn:root"; prefix r; import dep { prefix d; } }`,
    );
    const loader = {
      async loadModule(name: string) {
        if (name !== "dep") {
          return undefined;
        }
        // The budget is spent before the parse: the parser must refuse the
        // document instead of returning it. -1 (not 0) keeps that spent state
        // deterministic — the parser compares strictly, so 0 flakes when the
        // parse starts within the same millisecond.
        return bigDocument(50);
      },
    };
    const result = await resolveModuleSet([root], loader, {
      budget: { deadlineMs: -1 },
    });
    expect(
      result.diagnostics.some((item) => item.code === "budget-exceeded"),
    ).toBe(true);
    expect(result.modules.some((module) => module.argument === "dep")).toBe(
      false,
    );
  });
});
