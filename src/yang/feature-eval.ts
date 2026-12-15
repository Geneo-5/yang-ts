/**
 * if-feature evaluation — the tokenizer, recursive-descent parser and cycle
 * guard extracted from `compileYangModules` (ROADMAP audit backlog: one
 * extraction per change). Owns the per-run cache and the in-flight set; every
 * dependency arrives through `FeatureEvaluatorDeps` — no module-level state,
 * no back-reference to the compiler except the injected helpers.
 */
import type { YangModule, YangStatement } from "./ast.js";
import { childrenOf } from "./parser.js";
import type { CompilerDiagnostic } from "./compiler.js";

export interface FeatureRequirement {
  module: string;
  expression: string;
  source: YangStatement;
}

export interface FeatureEvaluatorDeps {
  modules: readonly YangModule[];
  submodules: readonly YangModule[];
  enabledFeatures: ReadonlySet<string> | undefined;
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void;
  resolveQName: (
    context: YangModule,
    qname: string,
    modules: readonly YangModule[],
  ) => { module: YangModule; name: string } | undefined;
  relatedSources: (context: YangModule) => YangModule[];
  canonicalModule: (context: YangModule) => YangModule;
}

export interface FeatureEvaluator {
  evaluateFeature(
    moduleName: string,
    expression: string,
    source: YangStatement,
  ): boolean;
  featureRequirementsEnabled(
    requirements: readonly FeatureRequirement[],
  ): boolean;
}

export function createFeatureEvaluator(
  deps: FeatureEvaluatorDeps,
): FeatureEvaluator {
  const {
    modules,
    submodules,
    enabledFeatures,
    report,
    resolveQName,
    relatedSources,
    canonicalModule,
  } = deps;
  const featureCache = new Map<string, boolean>();
  const evaluatingFeatures = new Set<string>();
  const evaluateFeature = (
    moduleName: string,
    expression: string,
    source: YangStatement,
  ): boolean => {
    const cacheKey = `${moduleName}:${expression}`;
    if (featureCache.has(cacheKey)) {
      return featureCache.get(cacheKey)!;
    }
    const context = [...modules, ...submodules].find(
      (module) => module.argument === moduleName,
    );
    if (!context) {
      return false;
    }
    const tokens =
      expression.match(
        /[A-Za-z_][A-Za-z0-9_.-]*(?::[A-Za-z_][A-Za-z0-9_.-]*)?|[()]/g,
      ) ?? [];
    if (tokens.join("") !== expression.replace(/\s+/g, "")) {
      report(
        "invalid-feature-expression",
        `Invalid if-feature expression '${expression}'`,
        context,
        source,
      );
      featureCache.set(cacheKey, false);
      return false;
    }
    let index = 0;
    const peek = () => tokens[index];
    const primary = (): boolean => {
      if (peek() === "not") {
        index++;
        return !primary();
      }
      if (peek() === "(") {
        index++;
        const value = disjunction();
        if (peek() !== ")") {
          throw new Error("Missing closing parenthesis");
        }
        index++;
        return value;
      }
      return featureToken();
    };
    const resolveFeature = (token: string) => {
      const resolved = resolveQName(context, token, modules);
      const feature = resolved
        ? relatedSources(resolved.module)
            .flatMap((declared) => childrenOf(declared, "feature"))
            .find((declared) => declared.argument === resolved.name)
        : undefined;
      return { resolved, feature };
    };
    const requirementsGate = (
      resolved: NonNullable<ReturnType<typeof resolveQName>>,
      feature: YangStatement,
    ): boolean => {
      // RFC 7950 section 7.20.2: a feature's own if-feature gates the feature
      // itself; the inner expression resolves in the feature's declaring
      // module. An in-flight name seen again means the requirements cycle.
      const requirements = childrenOf(feature, "if-feature").map((item) => ({
        module: resolved.module.argument,
        expression: item.argument ?? "",
        source: item,
      }));
      if (!requirements.length) {
        return true;
      }
      const stackKey = `${resolved.module.argument}:${resolved.name}`;
      if (evaluatingFeatures.has(stackKey)) {
        return false;
      }
      evaluatingFeatures.add(stackKey);
      try {
        return requirements.every((requirement) =>
          evaluateFeature(
            requirement.module,
            requirement.expression,
            requirement.source,
          ),
        );
      } finally {
        evaluatingFeatures.delete(stackKey);
      }
    };
    const featureToken = (): boolean => {
      const token = tokens[index++];
      if (!token || token === "and" || token === "or" || token === ")") {
        throw new Error("Expected feature identifier");
      }
      const { resolved, feature } = resolveFeature(token);
      if (!resolved || !feature) {
        report(
          "unresolved-feature",
          `Feature '${token}' could not be resolved`,
          context,
          source,
        );
        return false;
      }
      // No supplied feature set means every declared feature is available,
      // matching how feature-gated nodes are kept by default.
      if (
        enabledFeatures &&
        !enabledFeatures.has(
          `${canonicalModule(resolved.module).argument}:${resolved.name}`,
        )
      ) {
        return false;
      }
      return requirementsGate(resolved, feature);
    };
    const conjunction = (): boolean => {
      let value = primary();
      while (peek() === "and") {
        index++;
        const right = primary();
        value = value && right;
      }
      return value;
    };
    const disjunction = (): boolean => {
      let value = conjunction();
      while (peek() === "or") {
        index++;
        const right = conjunction();
        value = value || right;
      }
      return value;
    };
    try {
      const value = disjunction();
      if (index !== tokens.length) {
        throw new Error("Unexpected token");
      }
      featureCache.set(cacheKey, value);
      return value;
    } catch {
      report(
        "invalid-feature-expression",
        `Invalid if-feature expression '${expression}'`,
        context,
        source,
      );
      featureCache.set(cacheKey, false);
      return false;
    }
  };
  const featureRequirementsEnabled = (
    requirements: readonly FeatureRequirement[],
  ) =>
    requirements.every((requirement) =>
      evaluateFeature(
        requirement.module,
        requirement.expression,
        requirement.source,
      ),
    );
  return { evaluateFeature, featureRequirementsEnabled };
}
