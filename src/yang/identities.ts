/**
 * Identity compilation — the identity cluster extracted from
 * `compileYangModules` (ROADMAP audit backlog: one extraction per change).
 * Owns identity collection (if-feature jail, base resolution into canonical
 * `module:name` ids), the unresolved-base jail and the inheritance cycle
 * guard; every dependency arrives through `IdentityDeps` — no module-level
 * state, no back-reference to the compiler except the injected helpers.
 */
import { childOf, childrenOf } from "./parser.js";
import type { YangModule, YangStatement } from "./ast.js";
import type { FeatureRequirement } from "./feature-eval.js";
import type { CompilerDiagnostic, CompiledIdentity } from "./compiler.js";

export interface IdentityDeps {
  modules: readonly YangModule[];
  submodulesFor: (module: YangModule) => YangModule[];
  enabledFeatures: ReadonlySet<string> | undefined;
  featureRequirementsEnabled: (
    requirements: readonly FeatureRequirement[],
  ) => boolean;
  resolveQName: (
    context: YangModule,
    qname: string,
    modules: readonly YangModule[],
  ) => { module: YangModule; name: string } | undefined;
  canonicalModule: (context: YangModule) => YangModule;
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void;
}

function requirementsFor(
  statement: YangStatement,
  moduleArgument: string,
): FeatureRequirement[] {
  return childrenOf(statement, "if-feature").map((feature) => ({
    module: moduleArgument,
    expression: feature.argument ?? "",
    source: feature,
  }));
}

function basesFor(
  statement: YangStatement,
  source: YangModule,
  modules: readonly YangModule[],
  resolveQName: IdentityDeps["resolveQName"],
  canonicalModule: IdentityDeps["canonicalModule"],
  report: IdentityDeps["report"],
  module: YangModule,
): string[] {
  const bases: string[] = [];
  for (const base of childrenOf(statement, "base")) {
    const resolved = resolveQName(source, base.argument ?? "", modules);
    if (!resolved) {
      report(
        "unresolved-identity",
        `Identity base '${base.argument ?? ""}' could not be resolved`,
        module,
        base,
      );
      continue;
    }
    bases.push(`${canonicalModule(resolved.module).argument}:${resolved.name}`);
  }
  return bases;
}

function reportUnresolvedBases(
  identities: readonly CompiledIdentity[],
  identityById: Map<string, CompiledIdentity>,
  modules: readonly YangModule[],
  report: IdentityDeps["report"],
): void {
  for (const identity of identities) {
    for (const base of identity.bases) {
      if (identityById.has(base)) {
        continue;
      }
      const owner = modules.find(
        (module) => module.argument === identity.module,
      )!;
      report(
        "unresolved-identity",
        `Identity base '${base}' is not defined in the module set`,
        owner,
        identity.source,
      );
    }
  }
}

function reportIdentityCycles(
  identities: readonly CompiledIdentity[],
  identityById: Map<string, CompiledIdentity>,
  modules: readonly YangModule[],
  report: IdentityDeps["report"],
): void {
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const checkIdentityCycle = (
    identity: CompiledIdentity,
    chain: readonly string[] = [],
  ): void => {
    const id = `${identity.module}:${identity.name}`;
    if (visiting.has(id)) {
      report(
        "identity-cycle",
        `Identity inheritance cycle: ${[...chain, id].join(" -> ")}`,
        modules.find((module) => module.argument === identity.module)!,
        identity.source,
      );
      return;
    }
    if (visited.has(id)) {
      return;
    }
    visiting.add(id);
    for (const baseId of identity.bases) {
      const base = identityById.get(baseId);
      if (base) {
        checkIdentityCycle(base, [...chain, id]);
      }
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const identity of identities) {
    checkIdentityCycle(identity);
  }
}

export function createIdentityCompiler(deps: IdentityDeps): CompiledIdentity[] {
  const {
    modules,
    submodulesFor,
    enabledFeatures,
    featureRequirementsEnabled,
    resolveQName,
    canonicalModule,
    report,
  } = deps;
  const identities: CompiledIdentity[] = [];
  for (const module of modules) {
    for (const source of [module, ...submodulesFor(module)]) {
      for (const statement of childrenOf(source, "identity")) {
        const requirements = requirementsFor(statement, module.argument);
        if (enabledFeatures && !featureRequirementsEnabled(requirements)) {
          continue;
        }
        const bases = basesFor(
          statement,
          source,
          modules,
          resolveQName,
          canonicalModule,
          report,
          module,
        );
        identities.push({
          name: statement.argument ?? "",
          module: module.argument,
          namespace: childOf(module, "namespace")?.argument ?? "",
          bases,
          source: statement,
        });
      }
    }
  }
  const identityById = new Map(
    identities.map((identity) => [
      `${identity.module}:${identity.name}`,
      identity,
    ]),
  );
  reportUnresolvedBases(identities, identityById, modules, report);
  reportIdentityCycles(identities, identityById, modules, report);
  return identities;
}
