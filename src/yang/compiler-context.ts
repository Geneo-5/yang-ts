/**
 * Compiler context jail — the wiring cluster extracted from
 * `compileYangModules` (ROADMAP Stage 10: one extraction per change). Owns
 * revision selection, prefix/QName resolution, metadata/data-child jails,
 * typedef resolution (entry lookup, cycle guard, chain merge) and the
 * assembled context every later jail receives: report, quiet type resolution,
 * duplicate checking, scoped symbol index, feature evaluation and the public
 * `resolveType`. Every dependency arrives through `CompilerContextDeps` — no
 * module-level state, no back-reference to the compiler except type-only
 * imports.
 */
import { childOf, childrenOf } from "./parser.js";
import type { YangModule, YangStatement } from "./ast.js";
import type { YangModuleSet } from "./module-set.js";
import { BUILTIN_TYPES } from "../types/builtins.js";
import { createFeatureEvaluator } from "./feature-eval.js";
import { createFamilyIndex, type ScopeLevel } from "./family-index.js";
import type {
  CompilerDiagnostic,
  CompiledSchemaNode,
  SchemaNodeKind,
} from "./compiler.js";
import type { FeatureRequirement } from "./feature-eval.js";

export const DATA_KINDS = new Set<SchemaNodeKind>([
  "container",
  "list",
  "leaf",
  "leaf-list",
  "choice",
  "case",
  "anydata",
  "anyxml",
]);

export const revisionOf = (module: YangModule): string =>
  childOf(module, "revision")?.argument ?? "";
export const moduleId = (module: YangModule): string =>
  `${module.argument}@${revisionOf(module)}`;

/** Keep only the newest revision per module name (RFC 7950 §5.6.5). */
export function newestRevisionPerName(
  nodes: readonly YangModule[],
): YangModule[] {
  const byName = new Map<string, YangModule>();
  for (const node of nodes) {
    const revision = childOf(node, "revision")?.argument ?? "";
    const existing = byName.get(node.argument ?? "");
    byName.set(
      node.argument ?? "",
      existing && (childOf(existing, "revision")?.argument ?? "") >= revision
        ? existing
        : node,
    );
  }
  return [...byName.values()];
}

export function metadataOf(
  statement: YangStatement,
): Record<string, YangStatement[]> | undefined {
  const metadata: Record<string, YangStatement[]> = {};
  for (const child of childrenOf(statement, "metadata")) {
    for (const substatement of child.children) {
      (metadata[substatement.keyword] ??= []).push(substatement);
    }
  }
  return Object.keys(metadata).length ? metadata : undefined;
}

export function dataChildren(node: YangStatement): YangStatement[] {
  return node.children.filter(
    (child) =>
      DATA_KINDS.has(child.keyword as SchemaNodeKind) ||
      child.keyword === "uses",
  );
}

function importedModule(
  context: YangModule,
  prefix: string,
  modules: readonly YangModule[],
): YangModule | undefined {
  if (childOf(context, "prefix")?.argument === prefix) {
    return context;
  }
  const belongsTo = childOf(context, "belongs-to");
  if (belongsTo && childOf(belongsTo, "prefix")?.argument === prefix) {
    return modules.find((module) => module.argument === belongsTo.argument);
  }
  const importNode = childrenOf(context, "import").find(
    (item) => childOf(item, "prefix")?.argument === prefix,
  );
  const name = importNode?.argument;
  const candidates = modules.filter((candidate) => candidate.argument === name);
  const pinnedRevision =
    importNode && childOf(importNode, "revision-date")?.argument;
  if (pinnedRevision) {
    return candidates.find(
      (candidate) => revisionOf(candidate) === pinnedRevision,
    );
  }
  return candidates.sort((a, b) =>
    revisionOf(b).localeCompare(revisionOf(a)),
  )[0];
}

export function resolveQName(
  context: YangModule,
  qname: string,
  modules: readonly YangModule[],
): { module: YangModule; name: string } | undefined {
  const split = qname.split(":");
  if (split.length === 1) {
    return { module: context, name: split[0]! };
  }
  if (split.length !== 2) {
    return undefined;
  }
  const module = importedModule(context, split[0]!, modules);
  return module ? { module, name: split[1]! } : undefined;
}

/** Resolve a typedef reference to its family-index entry, without diagnostics. */
function typedefEntryFor(
  owner: YangModule,
  typeName: string,
  modules: readonly YangModule[],
  familyIndexOf: (module: YangModule) => {
    typedefs: Map<
      string,
      {
        document: YangModule;
        statement: YangStatement;
        scope: readonly ScopeLevel[];
      }
    >;
  },
  findSymbol: (
    kind: "typedef" | "grouping",
    scope: readonly ScopeLevel[],
    owner: YangModule,
    name: string,
  ) =>
    | {
        document: YangModule;
        statement: YangStatement;
        scope: readonly ScopeLevel[];
      }
    | undefined,
  scope: readonly ScopeLevel[],
):
  | {
      document: YangModule;
      statement: YangStatement;
      scope: readonly ScopeLevel[];
    }
  | undefined {
  if (typeName.includes(":")) {
    const resolved = resolveQName(owner, typeName, modules);
    return resolved
      ? familyIndexOf(resolved.module).typedefs.get(resolved.name)
      : undefined;
  }
  return findSymbol("typedef", scope, owner, typeName);
}

/** Report a typedef cycle and return an empty resolution. */
function typedefCycleResolution(
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void,
  owner: YangModule,
  type: YangStatement,
  stack: readonly string[],
  key: string,
): { chain: YangStatement[]; chainModules: string[] } {
  report(
    "typedef-cycle",
    `Typedef cycle: ${[...stack, key].join(" -> ")}`,
    owner,
    type,
  );
  return { chain: [], chainModules: [] };
}

/** Merge a resolved base into the typedef chain that led here. */
function mergeTypedefChain(
  entry: { document: YangModule; statement: YangStatement },
  base: { name?: string; chain: YangStatement[]; chainModules: string[] },
): { name?: string; chain: YangStatement[]; chainModules: string[] } {
  // chainModules[i] names the module that declared chain[i] so callers can
  // compile statements nested in each typedef (e.g. leafref paths) in the
  // typedef's own prefix context, whatever module ends up using the type.
  return {
    ...(base.name ? { name: base.name } : {}),
    chain: [entry.statement, ...base.chain],
    chainModules: [entry.document.argument ?? "", ...base.chainModules],
  };
}

export interface CompilerContextDeps {
  moduleSet: YangModuleSet;
  enabledFeatures: ReadonlySet<string> | undefined;
  diagnostics: CompilerDiagnostic[];
}

export interface CompilerContext {
  modules: YangModule[];
  submodules: YangModule[];
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void;
  resolveBuiltinQuietly: (
    owner: YangModule,
    type: YangStatement,
    seen?: ReadonlySet<string>,
    scope?: readonly ScopeLevel[],
  ) => string | undefined;
  checkDuplicates: (
    nodes: readonly CompiledSchemaNode[],
    owner: YangModule,
  ) => void;
  submodulesFor: (module: YangModule) => YangModule[];
  canonicalModule: (context: YangModule) => YangModule;
  featureRequirementsEnabled: (
    requirements: readonly FeatureRequirement[],
  ) => boolean;
  familyIndexOf: ReturnType<typeof createFamilyIndex>["familyIndexOf"];
  findSymbol: ReturnType<typeof createFamilyIndex>["findSymbol"];
  resolveType: (
    owner: YangModule,
    type: YangStatement,
    stack?: readonly string[],
    scope?: readonly ScopeLevel[],
  ) => { name?: string; chain: YangStatement[]; chainModules: string[] };
}

export function createCompilerContext(
  deps: CompilerContextDeps,
): CompilerContext {
  const { moduleSet, enabledFeatures, diagnostics } = deps;
  // RFC 7950 section 5.6.5: differently pinned imports may pull several
  // revisions of one module into the closure, but every reference binds by
  // module name here, so compilation keeps one revision per name — the
  // newest. `resolveModuleSet` reports `duplicate-revision` when this happens.
  const modules = newestRevisionPerName(moduleSet.modules);
  const submodules = newestRevisionPerName(moduleSet.submodules);
  const report = (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => diagnostics.push({ code, message, module: module.argument, source });
  const submodulesFor = (module: YangModule): YangModule[] =>
    submodules.filter(
      (submodule) =>
        childOf(submodule, "belongs-to")?.argument === module.argument,
    );
  const parentModuleFor = (context: YangModule): YangModule => {
    const parentName = childOf(context, "belongs-to")?.argument;
    return parentName
      ? (modules.find((module) => module.argument === parentName) ?? context)
      : context;
  };
  const relatedSources = (context: YangModule): YangModule[] => {
    const parent = parentModuleFor(context);
    return [parent, ...submodulesFor(parent)];
  };
  const canonicalModule = (context: YangModule): YangModule =>
    parentModuleFor(context);
  const { familyIndexOf, findSymbol } = createFamilyIndex({
    parentModuleFor,
    moduleId,
    submodulesFor,
  });
  const builtinTypes = BUILTIN_TYPES;
  const { featureRequirementsEnabled } = createFeatureEvaluator({
    modules,
    submodules,
    enabledFeatures,
    report,
    resolveQName,
    relatedSources,
    canonicalModule,
  });
  /** Resolve a type reference to its underlying built-in name without emitting diagnostics. */
  const resolveBuiltinQuietly = (
    owner: YangModule,
    type: YangStatement,
    seen: ReadonlySet<string> = new Set(),
    scope: readonly ScopeLevel[] = [],
  ): string | undefined => {
    const name = type.argument ?? "";
    if (builtinTypes.has(name)) {
      return name;
    }
    const entry = name.includes(":")
      ? (() => {
          const resolved = resolveQName(owner, name, modules);
          return resolved
            ? familyIndexOf(resolved.module).typedefs.get(resolved.name)
            : undefined;
        })()
      : findSymbol("typedef", scope, owner, name);
    if (!entry) {
      return undefined;
    }
    const key = `${moduleId(entry.document)}:${entry.statement.argument ?? ""}`;
    if (seen.has(key)) {
      return undefined;
    }
    const baseType = childOf(entry.statement, "type");
    if (!baseType) {
      return undefined;
    }
    return resolveBuiltinQuietly(
      entry.document,
      baseType,
      new Set([...seen, key]),
      entry.scope,
    );
  };
  const checkDuplicates = (
    nodes: readonly CompiledSchemaNode[],
    owner: YangModule,
  ) => {
    const seen = new Set<string>();
    for (const node of nodes) {
      const key = `${node.module}:${node.name}`;
      if (seen.has(key)) {
        report(
          "duplicate-node",
          `Duplicate schema node '${key}'`,
          owner,
          node.source,
        );
      }
      seen.add(key);
    }
  };
  const resolveType = (
    owner: YangModule,
    type: YangStatement,
    stack: readonly string[] = [],
    scope: readonly ScopeLevel[] = [],
  ): { name?: string; chain: YangStatement[]; chainModules: string[] } => {
    const typeName = type.argument ?? "";
    if (builtinTypes.has(typeName)) {
      return { name: typeName, chain: [], chainModules: [] };
    }
    const entry = typedefEntryFor(
      owner,
      typeName,
      modules,
      familyIndexOf,
      findSymbol,
      scope,
    );
    if (!entry) {
      return { chain: [], chainModules: [] };
    }
    const key = `${moduleId(entry.document)}:${entry.statement.argument ?? ""}`;
    if (stack.includes(key)) {
      return typedefCycleResolution(report, owner, type, stack, key);
    }
    const baseType = childOf(entry.statement, "type");
    if (!baseType) {
      return { chain: [], chainModules: [] };
    }
    const base = resolveType(
      entry.document,
      baseType,
      [...stack, key],
      entry.scope,
    );
    return mergeTypedefChain(entry, base);
  };
  return {
    modules,
    submodules,
    report,
    resolveBuiltinQuietly,
    checkDuplicates,
    submodulesFor,
    canonicalModule,
    featureRequirementsEnabled,
    familyIndexOf,
    findSymbol,
    resolveType,
  };
}
