import { describe, expect, it } from "vitest";
import { parseYang } from "../src/index.js";
import {
  createFeatureEvaluator,
  type FeatureEvaluatorDeps,
  type FeatureRequirement,
} from "../src/yang/feature-eval.js";
import type { YangModule, YangStatement } from "../src/index.js";

const GATE_YANG = `module gate {
  yang-version 1.1;
  namespace "urn:gate"; prefix g;
  feature loop { if-feature loop; }
  feature base;
  feature advanced { if-feature base; }
}`;

function makeModule(): YangModule {
  return parseYang(GATE_YANG);
}

function makeDeps(
  modules: readonly YangModule[],
  reports: Array<{ code: string; message: string }>,
  enabledFeatures?: ReadonlySet<string>,
): FeatureEvaluatorDeps {
  return {
    modules,
    submodules: [],
    enabledFeatures,
    report: (code, message) => {
      reports.push({ code, message });
    },
    resolveQName: (context, qname, mods) => {
      const split = qname.split(":");
      if (split.length === 1) {
        return { module: context, name: split[0]! };
      }
      if (split.length !== 2) {
        return undefined;
      }
      const module = mods.find((m) => m.argument === split[0]);
      return module ? { module, name: split[1]! } : undefined;
    },
    relatedSources: (context) => [context],
    canonicalModule: (context) => context,
  };
}

function sourceOf(module: YangModule): YangStatement {
  return module.children[0]!;
}

describe("feature-eval error paths (ROADMAP dev-phase gap)", () => {
  it("evaluates a declared feature with no gate as true", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("gate", "base", sourceOf(module))).toBe(
      true,
    );
    expect(reports).toEqual([]);
  });

  it("reports invalid-feature-expression when the tokenizer cannot consume the expression, and caches the refusal", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("gate", "base!", sourceOf(module))).toBe(
      false,
    );
    expect(reports).toHaveLength(1);
    expect(reports[0]?.code).toBe("invalid-feature-expression");
    // Cached refusal: a second call must not report again.
    expect(evaluator.evaluateFeature("gate", "base!", sourceOf(module))).toBe(
      false,
    );
    expect(reports).toHaveLength(1);
  });

  it("reports invalid-feature-expression for a missing closing parenthesis", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("gate", "(base", sourceOf(module))).toBe(
      false,
    );
    expect(reports.map((r) => r.code)).toEqual(["invalid-feature-expression"]);
  });

  it("reports invalid-feature-expression when a conjunction starts with an operator", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(
      evaluator.evaluateFeature("gate", "and base", sourceOf(module)),
    ).toBe(false);
    expect(reports.map((r) => r.code)).toEqual(["invalid-feature-expression"]);
  });

  it("reports invalid-feature-expression for trailing tokens after a complete expression", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("gate", "base)", sourceOf(module))).toBe(
      false,
    );
    expect(reports.map((r) => r.code)).toEqual(["invalid-feature-expression"]);
  });

  it("reports unresolved-feature for a single-part name with no declared feature", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("gate", "nope", sourceOf(module))).toBe(
      false,
    );
    expect(reports.map((r) => r.code)).toEqual(["unresolved-feature"]);
  });

  it("reports unresolved-feature for a qualified name whose module is not available", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(
      evaluator.evaluateFeature("gate", "other:nope", sourceOf(module)),
    ).toBe(false);
    expect(reports.map((r) => r.code)).toEqual(["unresolved-feature"]);
  });

  it("refuses a cyclic feature gate without reporting", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("gate", "loop", sourceOf(module))).toBe(
      false,
    );
    expect(reports).toEqual([]);
  });

  it("refuses a feature absent from the supplied enabled set, and admits it when named", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const withheld = createFeatureEvaluator(
      makeDeps([module], reports, new Set()),
    );
    expect(withheld.evaluateFeature("gate", "base", sourceOf(module))).toBe(
      false,
    );
    const granted = createFeatureEvaluator(
      makeDeps([module], reports, new Set(["gate:base"])),
    );
    expect(granted.evaluateFeature("gate", "base", sourceOf(module))).toBe(
      true,
    );
  });

  it("refuses a feature whose own gate is not enabled even when the inner gate is", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(
      makeDeps([module], reports, new Set(["gate:base"])),
    );
    expect(
      evaluator.evaluateFeature("gate", "advanced", sourceOf(module)),
    ).toBe(false);
    const both = createFeatureEvaluator(
      makeDeps([module], reports, new Set(["gate:advanced", "gate:base"])),
    );
    expect(both.evaluateFeature("gate", "advanced", sourceOf(module))).toBe(
      true,
    );
  });

  it("evaluates a gated feature through its inner gate when nothing is supplied", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(
      evaluator.evaluateFeature("gate", "advanced", sourceOf(module)),
    ).toBe(true);
  });

  it("refuses silently when the named module is not in the set", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("ghost", "base", sourceOf(module))).toBe(
      false,
    );
    expect(reports).toEqual([]);
  });

  it("evaluates a parenthesized group and a negated identifier", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(evaluator.evaluateFeature("gate", "(base)", sourceOf(module))).toBe(
      true,
    );
    expect(
      evaluator.evaluateFeature("gate", "not base", sourceOf(module)),
    ).toBe(false);
    expect(reports).toEqual([]);
  });

  it("evaluates conjunctions and disjunctions, reporting each unresolvable operand", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    expect(
      evaluator.evaluateFeature("gate", "base and advanced", sourceOf(module)),
    ).toBe(true);
    expect(
      evaluator.evaluateFeature("gate", "base or nope", sourceOf(module)),
    ).toBe(true);
    expect(
      evaluator.evaluateFeature("gate", "nope or base", sourceOf(module)),
    ).toBe(true);
    expect(
      evaluator.evaluateFeature("gate", "base and nope", sourceOf(module)),
    ).toBe(false);
    expect(
      reports.filter((r) => r.code === "unresolved-feature").length,
    ).toBeGreaterThanOrEqual(2);
  });

  it("featureRequirementsEnabled requires every requirement to evaluate", () => {
    const module = makeModule();
    const reports: Array<{ code: string; message: string }> = [];
    const evaluator = createFeatureEvaluator(makeDeps([module], reports));
    const source = sourceOf(module);
    const requirements: FeatureRequirement[] = [
      { module: "gate", expression: "base", source },
      { module: "gate", expression: "nope", source },
    ];
    expect(evaluator.featureRequirementsEnabled(requirements)).toBe(false);
    expect(
      evaluator.featureRequirementsEnabled([
        { module: "gate", expression: "base", source },
      ]),
    ).toBe(true);
  });
});
