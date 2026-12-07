import { YangModule, YangStatement } from "./ast.js";
import { childOf, childrenOf } from "./parser.js";
import { YangModuleSet } from "./module-set.js";
import { BUILTIN_TYPES, RESTRICTION_BUILTINS } from "../types/builtins.js";
import { compileXsdPattern } from "../types/xsd-pattern.js";

/** The document (module or submodule) named `documentName`, or `undefined`. */
export function documentOf(schema: CompiledYangSchema, documentName: string): YangModule | undefined {
  return schema.modules.find(module => module.argument === documentName)
    ?? schema.submodules.find(submodule => submodule.argument === documentName);
}

/** The namespace URN that unprefixed node tests of expressions belong to (RFC 7950 §6.4.1). */
export function documentNamespace(schema: CompiledYangSchema, documentName: string): string | undefined {
  const doc = documentOf(schema, documentName);
  if (!doc) return undefined;
  const belongsTo = childOf(doc, "belongs-to");
  const parent = belongsTo && schema.modules.find(module => module.argument === belongsTo.argument);
  return childOf(doc, "namespace")?.argument ?? (parent ? childOf(parent, "namespace")?.argument : undefined);
}

/**
 * Prefix → namespace map for the namespace declarations IN SCOPE for
 * expressions of the document named `documentName` (RFC 7950 §6.4.1): a
 * module contributes only its own prefix and imports; a submodule contributes
 * its `belongs-to` prefix, its own imports, and its parent module's prefix
 * and imports. Prefixes of other submodules (siblings) are never in scope.
 * A document's own declarations win over the parent's on collision.
 */
export function documentNamespacePrefixes(schema: CompiledYangSchema, documentName: string): Record<string, string> {
  const map: Record<string, string> = {};
  const put = (prefix: string | undefined, namespace: string | undefined) => {
    if (prefix && namespace && map[prefix] === undefined) map[prefix] = namespace;
  };
  const doc = documentOf(schema, documentName);
  if (!doc) return map;
  const belongsTo = childOf(doc, "belongs-to");
  const parent = belongsTo && schema.modules.find(module => module.argument === belongsTo.argument);
  if (belongsTo && parent) {
    // The submodule's belongs-to prefix resolves in the parent's namespace.
    for (const importNode of [...childrenOf(parent, "import"), ...childrenOf(doc, "import")]) {
      const imported = schema.modules.find(module => module.argument === importNode.argument);
      put(childOf(importNode, "prefix")?.argument, imported && childOf(imported, "namespace")?.argument);
    }
    put(childOf(parent, "prefix")?.argument, childOf(parent, "namespace")?.argument);
    put(childOf(belongsTo, "prefix")?.argument, childOf(parent, "namespace")?.argument);
  } else {
    for (const importNode of childrenOf(doc, "import")) {
      const imported = schema.modules.find(module => module.argument === importNode.argument);
      put(childOf(importNode, "prefix")?.argument, imported && childOf(imported, "namespace")?.argument);
    }
    put(childOf(doc, "prefix")?.argument, childOf(doc, "namespace")?.argument);
  }
  return map;
}

/**
 * Prefix map of the namespace declarations of the MODULE document named
 * `moduleName` — the map for expressions written in the module itself
 * (RFC 7950 §6.4.1). Included submodules contribute nothing; prefer
 * `documentNamespacePrefixes` when the declaring document may be a submodule.
 */
export function moduleNamespacePrefixes(schema: CompiledYangSchema, moduleName: string): Record<string, string> {
  return documentNamespacePrefixes(schema, moduleName);
}
export type SchemaNodeKind = "container" | "list" | "leaf" | "leaf-list" | "choice" | "case" | "anydata" | "anyxml";
export interface CompiledSchemaNode {
  kind: SchemaNodeKind;
  name: string;
  module: string;
  namespace: string;
  /** Document (module or submodule name) carrying the node's statements (RFC 7950 §5.6.2/§6.4.1). */
  declaredIn: string;
  path: string;
  config: boolean;
  keys: string[];
  type?: YangStatement;
  resolvedType?: string;
  typedefChain: readonly YangStatement[];
  /** Module declaring each typedef of typedefChain, in the same order. */
  typedefChainModules: readonly string[];
  must: readonly YangStatement[];
  whenConstraints: readonly YangStatement[];
  /** Schema path of the node each whenConstraints entry applies to (same order). */
  whenHolders: readonly string[];
  ifFeatures: readonly string[];
  featureRequirements: readonly { module: string; expression: string }[];
  properties: Record<string, YangStatement[]>;
  deviations: YangStatement[];
  /** RFC 7952: metadata substatements keyed by substatement keyword (source-linked). */
  metadata?: Record<string, YangStatement[]>;
  /** RFC 7950 §9.6.4/§9.7.4: enum/bit values whose own `if-feature` is disabled. */
  featureDisabledValues?: readonly string[];
  /** RFC 8528: the `mount-point` extension statement (source-linked), when the node is a mount point. */
  mountPoint?: YangStatement;
  source: YangStatement;
  children: CompiledSchemaNode[];
}
export interface CompiledOperation {
  kind: "rpc" | "action" | "notification";
  name: string;
  module: string;
  /** Schema path to an RPC/action/notification; actions include their data-node ancestors. */
  path: string;
  schemaPath: readonly { module: string; name: string }[];
  /** Data-node ancestors of an action (RPC/notification have none) — the schema path without the operation itself. */
  parentSchemaPath: readonly { module: string; name: string }[];
  source: YangStatement;
  /** RFC 7952: metadata substatements keyed by substatement keyword (source-linked). */
  metadata?: Record<string, YangStatement[]>;
  data: CompiledSchemaNode[];
  input: CompiledSchemaNode[];
  output: CompiledSchemaNode[];
}
export interface CompiledIdentity {
  name: string;
  module: string;
  namespace: string;
  bases: readonly string[];
  source: YangStatement;
}
export interface CompilerDiagnostic {
  code: "duplicate-node" | "unresolved-prefix" | "unresolved-augment" | "unresolved-grouping" |
    "uses-cycle" | "augment-conflict" | "invalid-key" | "unresolved-type" | "typedef-cycle" |
    "unresolved-feature" | "invalid-feature-expression" | "unresolved-deviation" | "invalid-deviation" |
    "unresolved-refine" | "invalid-refine" | "unresolved-identity" | "identity-cycle" |
    "invalid-augment-target" | "invalid-augment-child" | "invalid-statement-cardinality" |
    "invalid-type-restriction" | "budget-exceeded" | "invalid-metadata" | "invalid-schema-mount" | "pending-pattern";
  message: string;
  module: string;
  source: YangStatement;
}
export interface CompiledYangSchema {
  roots: CompiledSchemaNode[];
  operations: CompiledOperation[];
  identities: readonly CompiledIdentity[];
  diagnostics: CompilerDiagnostic[];
  modules: readonly YangModule[];
  submodules: readonly YangModule[];
  /** RFC 8528 §3.3: mount-point index keyed by `module:label` (the module where a grouping is USED binds the label). */
  mountPoints: Readonly<Record<string, readonly CompiledSchemaNode[]>>;
}

export interface YangCompilerOptions {
  /** Feature identifiers use the declaring module name, e.g. `ietf-interfaces:arbitrary-names`. */
  enabledFeatures?: ReadonlySet<string>;
  /** Resource budget for untrusted modules; expansion stops with one `budget-exceeded` diagnostic when tripped. */
  budget?: {
    /** Maximum number of schema nodes the whole module set may expand to (grouping/`uses` fan-out included). */
    maxSchemaNodes?: number;
  };
}

const DATA_KINDS = new Set<SchemaNodeKind>(["container", "list", "leaf", "leaf-list", "choice", "case", "anydata", "anyxml"]);

/**
 * RFC 7952: collect the metadata substatements of a statement, keyed by
 * substatement keyword (source-linked, like `properties`). Returns `undefined`
 * when the statement carries no metadata statement.
 */
function metadataOf(statement: YangStatement): Record<string, YangStatement[]> | undefined {
  const metadata: Record<string, YangStatement[]> = {};
  for (const child of childrenOf(statement, "metadata")) {
    for (const substatement of child.children) {
      (metadata[substatement.keyword] ??= []).push(substatement);
    }
  }
  return Object.keys(metadata).length ? metadata : undefined;
}

const revisionOf = (module: YangModule) => childOf(module, "revision")?.argument ?? "";
const moduleId = (module: YangModule) => `${module.argument}@${revisionOf(module)}`;

function importedModule(context: YangModule, prefix: string, modules: readonly YangModule[]): YangModule | undefined {
  if (childOf(context, "prefix")?.argument === prefix) return context;
  const belongsTo = childOf(context, "belongs-to");
  if (belongsTo && childOf(belongsTo, "prefix")?.argument === prefix) {
    return modules.find(module => module.argument === belongsTo.argument);
  }
  const importNode = childrenOf(context, "import").find(item => childOf(item, "prefix")?.argument === prefix);
  const name = importNode?.argument;
  const candidates = modules.filter(candidate => candidate.argument === name);
  const pinnedRevision = importNode && childOf(importNode, "revision-date")?.argument;
  if (pinnedRevision) return candidates.find(candidate => revisionOf(candidate) === pinnedRevision);
  return candidates.sort((a, b) => revisionOf(b).localeCompare(revisionOf(a)))[0];
}

function resolveQName(context: YangModule, qname: string, modules: readonly YangModule[]): { module: YangModule; name: string } | undefined {
  const split = qname.split(":");
  if (split.length === 1) return { module: context, name: split[0]! };
  if (split.length !== 2) return undefined;
  const module = importedModule(context, split[0]!, modules);
  return module ? { module, name: split[1]! } : undefined;
}

function dataChildren(node: YangStatement): YangStatement[] {
  return node.children.filter(child => DATA_KINDS.has(child.keyword as SchemaNodeKind) || child.keyword === "uses");
}

/** Compile data trees and apply schema-node augments; type and expression statements remain source-linked for later passes. */
// eslint-disable-next-line complexity -- ROADMAP refactor candidate (95); ceiling tightens as it splits
export function compileYangModules(moduleSet: YangModuleSet, options: YangCompilerOptions = {}): CompiledYangSchema {
  const diagnostics: CompilerDiagnostic[] = [];
  // RFC 8528 §3.3: mount-point index keyed by `module:label`. The module where
  // a grouping is USED binds the label (per the extension's description).
  const mountPoints: Record<string, CompiledSchemaNode[]> = {};
  const addMountPoint = (node: CompiledSchemaNode): void => {
    if (!node.mountPoint) return;
    const label = node.mountPoint.argument?.trim();
    if (!label) return;
    const key = `${node.module}:${label}`;
    (mountPoints[key] ??= []).push(node);
  };
  const walkMountPoints = (nodes: readonly CompiledSchemaNode[]): void => {
    for (const node of nodes) {
      addMountPoint(node);
      walkMountPoints(node.children);
    }
  };
  // RFC 7950 section 5.6.5: differently pinned imports may pull several
  // revisions of one module into the closure, but every reference binds by
  // module name here, so compilation keeps one revision per name — the
  // newest. `resolveModuleSet` reports `duplicate-revision` when this happens.
  const newestPerName = (nodes: readonly YangModule[]): YangModule[] => {
    const byName = new Map<string, YangModule>();
    for (const node of nodes) {
      const revision = childOf(node, "revision")?.argument ?? "";
      const existing = byName.get(node.argument ?? "");
      byName.set(node.argument ?? "", existing && (childOf(existing, "revision")?.argument ?? "") >= revision ? existing : node);
    }
    return [...byName.values()];
  };
  const modules = newestPerName(moduleSet.modules);
  const submodules = newestPerName(moduleSet.submodules);
  const roots: CompiledSchemaNode[] = [];
  // Resource budget for hostile grouping trees: every node makeNode produces
  // counts; past the ceiling expansion stops dead, so a `uses` fan-out cannot
  // grow the tree unbounded.
  let expandedNodes = 0;
  let nodeBudgetExceeded = false;
  const report = (code: CompilerDiagnostic["code"], message: string, module: YangModule, source: YangStatement) =>
    diagnostics.push({ code, message, module: module.argument, source });
  const singletonChildren: Readonly<Record<string, readonly string[]>> = {
    module: ["yang-version", "namespace", "prefix", "organization", "contact", "description", "reference"],
    submodule: ["yang-version", "belongs-to", "organization", "contact", "description", "reference"],
    "belongs-to": ["prefix"], "leaf": ["type", "units", "default", "config", "mandatory", "status", "description", "reference", "when"],
    "leaf-list": ["type", "units", "config", "min-elements", "max-elements", "ordered-by", "status", "description", "reference", "when"],
    typedef: ["type", "units", "default", "status", "description", "reference"],
    type: ["range", "length", "path", "require-instance", "fraction-digits"],
    container: ["presence", "config", "status", "description", "reference", "when"],
    list: ["key", "config", "min-elements", "max-elements", "ordered-by", "status", "description", "reference", "when"],
    choice: ["default", "config", "mandatory", "status", "description", "reference", "when"],
    case: ["status", "description", "reference", "when"],
    rpc: ["input", "output", "status", "description", "reference"],
    action: ["input", "output", "status", "description", "reference"],
    notification: ["status", "description", "reference"],
    enum: ["value", "status", "description", "reference"], bit: ["position", "status", "description", "reference"],
    augment: ["when", "status", "description", "reference"],
    anydata: ["when", "config", "mandatory", "status", "description", "reference"],
    anyxml: ["when", "config", "mandatory", "status", "description", "reference"],
    grouping: ["status", "description", "reference"],
    feature: ["status", "description", "reference"],
    identity: ["status", "description", "reference"],
    extension: ["argument", "status", "description", "reference"],
    deviation: ["description", "reference"],
    uses: ["when", "status", "description", "reference"],
    refine: ["presence", "config", "mandatory", "min-elements", "max-elements", "description", "reference"],
    when: ["description", "reference"],
  };
  /**
   * Is `endpoint` a lexical bound for `builtinType` (RFC 7950 §9.2.4 range,
   * §9.4.4 length)? `min`/`max` are always legal; ranges take signed integers
   * (plus fixed-point decimals for decimal64 with the declared
   * `fraction-digits`), lengths take non-negative integers.
   */
  const intervalEndpointValid = (endpoint: string, builtinType: string, fractionDigits: string | undefined): boolean => {
    if (endpoint === "min" || endpoint === "max") return true;
    if (builtinType === "decimal64") {
      if (!/^[+-]?\d+(\.\d+)?$/.test(endpoint) || fractionDigits === undefined) return false;
      return (/\.(\d+)$/.exec(endpoint)?.[1]?.length ?? 0) <= Number(fractionDigits);
    }
    if (builtinType === "string") return /^\d+$/.test(endpoint);
    return /^[+-]?\d+$/.test(endpoint);
  };
  const requiredChildren: Readonly<Record<string, readonly string[]>> = {
    module: ["yang-version", "namespace", "prefix"], submodule: ["yang-version", "belongs-to"], typedef: ["type"],
    leaf: ["type"], "leaf-list": ["type"], "belongs-to": ["prefix"],
  };
  // RFC 7952: the metadata statement is allowed in data nodes and operations,
  // and carries only the substatements the RFC defines, each taking a single
  // string argument and no children.
  const METADATA_PARENTS = new Set(["leaf", "leaf-list", "container", "list", "choice", "case", "anydata", "anyxml", "rpc", "action", "notification"]);
  const METADATA_SUBSTATEMENTS = new Set(["when", "must", "if-feature", "revision", "description", "reference", "must-supported", "must-not-supported"]);
  const validateMetadata = (statement: YangStatement, root: YangModule): void => {
    for (const child of statement.children) {
      if (!METADATA_SUBSTATEMENTS.has(child.keyword)) {
        report("invalid-metadata", `Statement '${child.keyword}' is not a valid metadata substatement`, root, child);
        continue;
      }
      if (child.children.length > 0) {
        report("invalid-metadata", `Metadata substatement '${child.keyword}' takes no children`, root, child);
      }
      if (child.argument === undefined || child.argument.trim() === "") {
        report("invalid-metadata", `Metadata substatement '${child.keyword}' requires a string argument`, root, child);
        continue;
      }
      if (child.keyword === "revision" && !/^\d{4}-\d{2}-\d{2}$/.test(child.argument)) {
        report("invalid-metadata", `Metadata revision '${child.argument}' is not a YYYY-MM-DD date`, root, child);
      }
    }
  };
  // RFC 8528 §3.1: the mount-point extension statement may appear only as a
  // substatement of container and list statements, at most once per
  // container/list. Its argument is a YANG identifier (RFC 7950 §7.1.2). The
  // statement MUST NOT be used in YANG version 1 modules.
  const MOUNT_POINT_PARENTS = new Set(["container", "list"]);
  const YANG_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_.-]*$/;
  // RFC 8528 §3.1: a YANG 1 module must not reach a mount-point, neither
  // explicitly nor via uses. Recursively check a statement tree.
  const containsMountPoint = (statement: YangStatement): boolean => {
    if (childrenOf(statement, "mount-point").length > 0) return true;
    for (const child of statement.children) {
      if (containsMountPoint(child)) return true;
    }
    return false;
  };
  const validateSchemaMount = (statement: YangStatement, root: YangModule): void => {
    const mountPoints = childrenOf(statement, "mount-point");
    if (mountPoints.length === 0) return;
    const yangVersion = childOf(root, "yang-version")?.argument;
    const isYangVersion1 = yangVersion === undefined || yangVersion === "1";
    if (!MOUNT_POINT_PARENTS.has(statement.keyword)) {
      for (const mountPoint of mountPoints) {
        report("invalid-schema-mount", `Statement 'mount-point' is not allowed under '${statement.keyword}'`, root, mountPoint);
      }
      return;
    }
    if (mountPoints.length > 1) {
      for (const duplicate of mountPoints.slice(1)) {
        report("invalid-schema-mount", `Statement 'mount-point' may appear at most once under '${statement.keyword}'`, root, duplicate);
      }
    }
    for (const mountPoint of mountPoints) {
      if (isYangVersion1) {
        report("invalid-schema-mount", `Statement 'mount-point' is not allowed in a YANG version 1 module`, root, mountPoint);
        continue;
      }
      const label = mountPoint.argument?.trim();
      if (!label) {
        report("invalid-schema-mount", `Statement 'mount-point' requires a label argument`, root, mountPoint);
        continue;
      }
      if (!YANG_IDENTIFIER.test(label)) {
        report("invalid-schema-mount", `Statement 'mount-point' label '${label}' is not a valid YANG identifier`, root, mountPoint);
      }
    }
  };
  const validateCardinality = (root: YangModule): void => {
    // eslint-disable-next-line complexity -- ROADMAP refactor candidate (38); ceiling tightens as it splits
    const visit = (statement: YangStatement, owner: YangModule): void => {
      for (const keyword of singletonChildren[statement.keyword] ?? []) {
        const occurrences = childrenOf(statement, keyword);
        if (occurrences.length > 1) for (const duplicate of occurrences.slice(1)) {
          report("invalid-statement-cardinality", `Statement '${keyword}' may appear at most once under '${statement.keyword}'`, root, duplicate);
        }
      }
      for (const keyword of requiredChildren[statement.keyword] ?? []) if (childrenOf(statement, keyword).length === 0) {
        report("invalid-statement-cardinality", `Statement '${keyword}' is required under '${statement.keyword}'`, root, statement);
      }
      if (statement.keyword === "type") {
        const typeName = statement.argument ?? "";
        const required = typeName === "decimal64" ? "fraction-digits"
          : typeName === "leafref" ? "path"
          : typeName === "enumeration" ? "enum"
          : typeName === "bits" ? "bit"
          : typeName === "union" ? "type"
          : typeName === "identityref" ? "base" : undefined;
        if (required && childrenOf(statement, required).length === 0) {
          report("invalid-statement-cardinality", `Statement '${required}' is required for type '${typeName}'`, root, statement);
        }
        // RFC 7950 section 9.2.1: a restriction is only legal for the built-in
        // type it derives from, resolved through the full typedef chain.
        const builtinType = resolveBuiltinQuietly(owner, statement);
        for (const child of statement.children) {
          const allowed = RESTRICTION_BUILTINS[child.keyword];
          if (!allowed || !builtinType) continue;
          if (!allowed.has(builtinType)) {
            report("invalid-type-restriction", `Restriction '${child.keyword}' is not valid for type '${typeName}' of kind '${builtinType}'`, root, child);
          } else if (child.keyword === "pattern") {
            // RFC 7950 §9.4.6: a pattern that cannot be proven equivalent to
            // the XML Schema grammar stays pending — report it so the author
            // learns why validation is pending.
            if (!compileXsdPattern(child.argument ?? "")) {
              report("pending-pattern", `Pattern '${child.argument ?? ""}' uses a construct that cannot be proven equivalent to XML Schema and stays pending`, root, child);
            }
          } else if (child.keyword === "range" || child.keyword === "length") {
            // RFC 7950 §9.2.4/§9.3.4/§9.4.4: every interval endpoint must be a
            // lexical bound of the restricted built-in (or min/max); an
            // unparsable endpoint is a restriction error, not an unbounded
            // range.
            for (const interval of (child.argument ?? "").split("|")) {
              const [lowText = "", highText] = interval.trim().split("..");
              const high = (highText ?? lowText).trim();
              for (const endpoint of [lowText.trim(), high]) {
                if (!intervalEndpointValid(endpoint, builtinType, childOf(statement, "fraction-digits")?.argument)) {
                  report("invalid-type-restriction", `Endpoint '${endpoint ?? ""}' of '${child.keyword} ${statement.argument ?? ""}' is not a valid bound for '${builtinType}'`, root, child);
                }
              }
            }
          }
        }
      }
      if (statement.keyword === "metadata") validateMetadata(statement, root);
      validateSchemaMount(statement, root);
      statement.children.forEach(child => {
        if (child.keyword === "metadata" && !METADATA_PARENTS.has(statement.keyword)) {
          report("invalid-metadata", `Statement 'metadata' is not allowed under '${statement.keyword}'`, root, child);
        }
        visit(child, owner);
      });
    };
    visit(root, root);
  };
  /** Resolve a type reference to its underlying built-in name without emitting diagnostics. */
  const resolveBuiltinQuietly = (owner: YangModule, type: YangStatement, seen: ReadonlySet<string> = new Set(), scope: readonly ScopeLevel[] = []): string | undefined => {
    const name = type.argument ?? "";
    if (builtinTypes.has(name)) return name;
    const entry = name.includes(":")
      ? (() => {
        const resolved = resolveQName(owner, name, modules);
        return resolved ? familyIndexOf(resolved.module).typedefs.get(resolved.name) : undefined;
      })()
      : findSymbol("typedef", scope, owner, name);
    if (!entry) return undefined;
    const key = `${moduleId(entry.document)}:${entry.statement.argument ?? ""}`;
    if (seen.has(key)) return undefined;
    const baseType = childOf(entry.statement, "type");
    if (!baseType) return undefined;
    return resolveBuiltinQuietly(entry.document, baseType, new Set([...seen, key]), entry.scope);
  };
  const checkDuplicates = (nodes: readonly CompiledSchemaNode[], owner: YangModule) => {
    const seen = new Set<string>();
    for (const node of nodes) {
      const key = `${node.module}:${node.name}`;
      if (seen.has(key)) report("duplicate-node", `Duplicate schema node '${key}'`, owner, node.source);
      seen.add(key);
    }
  };
  const submodulesFor = (module: YangModule): YangModule[] => submodules.filter(submodule =>
    childOf(submodule, "belongs-to")?.argument === module.argument,
  );
  const parentModuleFor = (context: YangModule): YangModule => {
    const parentName = childOf(context, "belongs-to")?.argument;
    return parentName ? modules.find(module => module.argument === parentName) ?? context : context;
  };
  const relatedSources = (context: YangModule): YangModule[] => {
    const parent = parentModuleFor(context);
    return [parent, ...submodulesFor(parent)];
  };
  const canonicalModule = (context: YangModule): YangModule => parentModuleFor(context);
  /** One enclosing grouping level of a scope chain, with its declaring document for prefix resolution. */
  type ScopeLevel = { statement: YangStatement; document: YangModule };
  interface SymbolEntry { statement: YangStatement; document: YangModule; scope: readonly ScopeLevel[]; }
  interface FamilyIndex { typedefs: Map<string, SymbolEntry>; groupings: Map<string, SymbolEntry>; }
  // Per-module-family index of TOP-LEVEL symbols (RFC 7950 §6.2.1): built
  // once instead of walking whole documents per reference.
  const familyIndexes = new Map<string, FamilyIndex>();
  const familyIndexOf = (module: YangModule): FamilyIndex => {
    const parent = parentModuleFor(module);
    const key = moduleId(parent);
    let index = familyIndexes.get(key);
    if (!index) {
      index = { typedefs: new Map(), groupings: new Map() };
      for (const source of [parent, ...submodulesFor(parent)]) {
        for (const child of source.children) {
          if (child.keyword === "typedef" && child.argument) index.typedefs.set(child.argument, { statement: child, document: source, scope: [] });
          if (child.keyword === "grouping" && child.argument) index.groupings.set(child.argument, { statement: child, document: source, scope: [] });
        }
      }
      familyIndexes.set(key, index);
    }
    return index;
  };
  /**
   * Scoped symbol lookup (RFC 7950 §6.2.1): declarations nested in an
   * enclosing grouping are visible only within that grouping, innermost
   * shadows outer and shadows top-level; a module's own prefix and its
   * imports resolve in the declaring document.
   */
  const findSymbol = (kind: "typedef" | "grouping", scope: readonly ScopeLevel[], module: YangModule, name: string): SymbolEntry | undefined => {
    for (let index = scope.length - 1; index >= 0; index--) {
      const found = scope[index]!.statement.children.find(child => child.keyword === kind && child.argument === name);
      if (found) return { statement: found, document: scope[index]!.document, scope: scope.slice(0, index + 1) };
    }
    return familyIndexOf(module)[kind === "typedef" ? "typedefs" : "groupings"].get(name);
  };
  const builtinTypes = BUILTIN_TYPES;
  const featureCache = new Map<string, boolean>();
  const evaluatingFeatures = new Set<string>();
  const evaluateFeature = (moduleName: string, expression: string, source: YangStatement): boolean => {
    const cacheKey = `${moduleName}:${expression}`;
    if (featureCache.has(cacheKey)) return featureCache.get(cacheKey)!;
    const context = [...modules, ...submodules].find(module => module.argument === moduleName);
    if (!context) return false;
    const tokens = expression.match(/[A-Za-z_][A-Za-z0-9_.-]*(?::[A-Za-z_][A-Za-z0-9_.-]*)?|[()]/g) ?? [];
    if (tokens.join("") !== expression.replace(/\s+/g, "")) {
      report("invalid-feature-expression", `Invalid if-feature expression '${expression}'`, context, source);
      featureCache.set(cacheKey, false);
      return false;
    }
    let index = 0;
    const peek = () => tokens[index];
    const primary = (): boolean => {
      if (peek() === "not") { index++; return !primary(); }
      if (peek() === "(") {
        index++;
        const value = disjunction();
        if (peek() !== ")") throw new Error("Missing closing parenthesis");
        index++;
        return value;
      }
      const token = tokens[index++];
      if (!token || token === "and" || token === "or" || token === ")") throw new Error("Expected feature identifier");
      const resolved = resolveQName(context, token, modules);
      const feature = resolved
        ? relatedSources(resolved.module).flatMap(declared => childrenOf(declared, "feature")).find(declared => declared.argument === resolved.name)
        : undefined;
      if (!resolved || !feature) {
        report("unresolved-feature", `Feature '${token}' could not be resolved`, context, source);
        return false;
      }
      // No supplied feature set means every declared feature is available,
      // matching how feature-gated nodes are kept by default.
      if (options.enabledFeatures && !options.enabledFeatures.has(`${canonicalModule(resolved.module).argument}:${resolved.name}`)) return false;
      // RFC 7950 section 7.20.2: a feature's own if-feature gates the feature
      // itself; the inner expression resolves in the feature's declaring
      // module. An in-flight name seen again means the requirements cycle.
      const requirements = childrenOf(feature, "if-feature").map(item => ({ module: resolved.module.argument, expression: item.argument ?? "", source: item }));
      if (!requirements.length) return true;
      const stackKey = `${resolved.module.argument}:${resolved.name}`;
      if (evaluatingFeatures.has(stackKey)) return false;
      evaluatingFeatures.add(stackKey);
      try {
        return requirements.every(requirement => evaluateFeature(requirement.module, requirement.expression, requirement.source));
      } finally {
        evaluatingFeatures.delete(stackKey);
      }
    };
    const conjunction = (): boolean => {
      let value = primary();
      while (peek() === "and") { index++; const right = primary(); value = value && right; }
      return value;
    };
    const disjunction = (): boolean => {
      let value = conjunction();
      while (peek() === "or") { index++; const right = conjunction(); value = value || right; }
      return value;
    };
    try {
      const value = disjunction();
      if (index !== tokens.length) throw new Error("Unexpected token");
      featureCache.set(cacheKey, value);
      return value;
    } catch {
      report("invalid-feature-expression", `Invalid if-feature expression '${expression}'`, context, source);
      featureCache.set(cacheKey, false);
      return false;
    }
  };
  const featureRequirementsEnabled = (requirements: readonly { module: string; expression: string; source: YangStatement }[]) =>
    requirements.every(requirement => evaluateFeature(requirement.module, requirement.expression, requirement.source));
  const resolveType = (owner: YangModule, type: YangStatement, stack: readonly string[] = [], scope: readonly ScopeLevel[] = []): { name?: string; chain: YangStatement[]; chainModules: string[] } => {
    const typeName = type.argument ?? "";
    if (builtinTypes.has(typeName)) return { name: typeName, chain: [], chainModules: [] };
    const entry = typeName.includes(":")
      ? (() => {
        const resolved = resolveQName(owner, typeName, modules);
        return resolved ? familyIndexOf(resolved.module).typedefs.get(resolved.name) : undefined;
      })()
      : findSymbol("typedef", scope, owner, typeName);
    if (!entry) return { chain: [], chainModules: [] };
    const key = `${moduleId(entry.document)}:${entry.statement.argument ?? ""}`;
    if (stack.includes(key)) {
      report("typedef-cycle", `Typedef cycle: ${[...stack, key].join(" -> ")}`, owner, type);
      return { chain: [], chainModules: [] };
    }
    const baseType = childOf(entry.statement, "type");
    if (!baseType) return { chain: [], chainModules: [] };
    const base = resolveType(entry.document, baseType, [...stack, key], entry.scope);
    // chainModules[i] names the module that declared chain[i] so callers can
    // compile statements nested in each typedef (e.g. leafref paths) in the
    // typedef's own prefix context, whatever module ends up using the type.
    return {
      ...(base.name ? { name: base.name } : {}),
      chain: [entry.statement, ...base.chain],
      chainModules: [entry.document.argument ?? "", ...base.chainModules],
    };
  };
  for (const module of modules) for (const source of [module, ...submodulesFor(module)]) validateCardinality(source);

  /** A `when` statement and the schema path of the node it constrains (RFC 7950 §7.21.5 context). */
  type WhenOrigin = { statement: YangStatement; holder: string };
  /**
   * Names of enum/bit values whose own `if-feature` evaluates false (RFC 7950
   * §9.6.4/§9.7.4). The value's document is the layer that declares it: the
   * node's own type belongs to `declaring`, typedef layers to their entry in
   * `chainModules`.
   */
  const featureDisabledValuesOf = (
    declaring: YangModule,
    typeStatement: YangStatement | undefined,
    resolvedType: { name?: string; chain: readonly YangStatement[]; chainModules?: readonly string[] },
  ): string[] => {
    const documentOfName = (name: string): YangModule =>
      modules.find(module => module.argument === name) ?? submodules.find(submodule => submodule.argument === name) ?? declaring;
    const layers: { statement: YangStatement | undefined; document: YangModule }[] = [
      { statement: typeStatement, document: declaring },
      ...resolvedType.chain.map((typedef, index) => ({
        statement: childOf(typedef, "type"),
        document: documentOfName(resolvedType.chainModules?.[index] ?? declaring.argument ?? ""),
      })),
    ];
    const kind = resolvedType.name === "enumeration" ? "enum" : "bit";
    let baseIndex = -1;
    for (let index = layers.length - 1; index >= 0; index--) {
      if (layers[index]!.statement?.argument === resolvedType.name) { baseIndex = index; break; }
    }
    if (baseIndex < 0) return [];
    const disabled: string[] = [];
    for (const value of childrenOf(layers[baseIndex]!.statement!, kind)) {
      const requirements = childrenOf(value, "if-feature").map(feature => ({
        module: layers[baseIndex]!.document.argument ?? "",
        expression: feature.argument ?? "",
        source: feature,
      }));
      if (requirements.length && !featureRequirementsEnabled(requirements)) disabled.push(value.argument ?? "");
    }
    return disabled;
  };
  const makeNode = (
    statement: YangStatement, owner: YangModule, parentPath: string, inheritedConfig: boolean,
    groupingStack: readonly ScopeLevel[] = [], inheritedWhen: readonly WhenOrigin[] = [],
    inheritedFeatures: readonly { module: string; expression: string; source: YangStatement }[] = [],
    instantiatingModule: YangModule = owner,
    // Prefixes of type/uses references resolve in the document that carries the
    // statement (module or submodule, RFC 7950 §5.6.2), not in the namespace module.
    sourceModule: YangModule = owner,
  // eslint-disable-next-line complexity -- ROADMAP refactor candidate (89); ceiling tightens as it splits
  ): CompiledSchemaNode[] => {
    expandedNodes++;
    const maxSchemaNodes = options.budget?.maxSchemaNodes;
    if (maxSchemaNodes !== undefined && (expandedNodes > maxSchemaNodes && !nodeBudgetExceeded)) {
      nodeBudgetExceeded = true;
      report("budget-exceeded", `Schema node budget ${maxSchemaNodes} exceeded while expanding '${statement.keyword}${statement.argument ? ` ${statement.argument}` : ""}'`, owner, statement);
    }
    if (nodeBudgetExceeded) return [];
    if (statement.keyword === "uses") {
      const rawName = statement.argument ?? "";
      // Grouping references resolve with the RFC 7950 §6.2.1 scope of the
      // statement itself: unqualified names look through the enclosing
      // grouping levels first, then the module family's top level; qualified
      // names address the family (groupings are never imported).
      const entry = rawName.includes(":")
        ? (() => {
          const resolved = resolveQName(sourceModule, rawName, modules);
          return resolved ? familyIndexOf(resolved.module).groupings.get(resolved.name) : undefined;
        })()
        : findSymbol("grouping", groupingStack, sourceModule, rawName);
      if (!entry) { report("unresolved-grouping", `Grouping '${rawName}' was not found`, owner, statement); return []; }
      // RFC 8528 §3.1: a YANG 1 module must not reach a mount-point, neither
      // explicitly nor via uses.
      const ownerYangVersion = childOf(owner, "yang-version")?.argument;
      if (ownerYangVersion === undefined || ownerYangVersion === "1") {
        if (containsMountPoint(entry.statement)) {
          report("invalid-schema-mount", `Grouping '${rawName}' contains a mount-point, which is not allowed in a YANG version 1 module`, owner, statement);
          return [];
        }
      }
      if (groupingStack.some(level => level.statement === entry.statement)) {
        report("uses-cycle", `Grouping uses cycle: ${[...groupingStack.map(level => level.statement.argument ?? ""), rawName].join(" -> ")}`, owner, statement);
        return [];
      }
      const childScope = [...entry.scope, { statement: entry.statement, document: entry.document }];
      const features = [...inheritedFeatures, ...childrenOf(statement, "if-feature").map(item => ({ module: owner.argument, expression: item.argument ?? "", source: item }))];
      if (options.enabledFeatures && !featureRequirementsEnabled(features)) return [];
      const when = [...inheritedWhen, ...childrenOf(statement, "when").map(item => ({ statement: item, holder: parentPath }))];
      const expanded = dataChildren(entry.statement).flatMap(child => makeNode(child, entry.document, parentPath, inheritedConfig, childScope, when, features, instantiatingModule, entry.document));
      const refineAllowed: Record<string, ReadonlySet<string>> = {
        // RFC 7950 §7.13.2: a refine may change a leaf's mandatory statement.
        leaf: new Set(["default", "description", "reference", "config", "mandatory", "must", "if-feature"]),
        "leaf-list": new Set(["default", "description", "reference", "config", "min-elements", "max-elements", "must", "if-feature"]),
        list: new Set(["description", "reference", "config", "min-elements", "max-elements", "must", "if-feature"]),
        container: new Set(["description", "reference", "config", "presence", "must", "if-feature"]),
        choice: new Set(["default", "description", "reference", "config", "mandatory", "if-feature"]),
        case: new Set(["description", "reference", "if-feature"]),
        anydata: new Set(["description", "reference", "config", "mandatory", "must", "if-feature"]),
        anyxml: new Set(["description", "reference", "config", "mandatory", "must", "if-feature"]),
      };
      const findRelative = (nodes: CompiledSchemaNode[], names: string[]): CompiledSchemaNode | undefined => {
        let siblings = nodes;
        let found: CompiledSchemaNode | undefined;
        for (const name of names) {
          // RFC 7950 sections 7.13.2/7.17: refine and uses-augment targets are
          // (descendant) schema node identifiers whose prefixes resolve in this
          // document; the resolved module either instantiates the grouping (its
          // namespace owns the nodes) or defines it.
          const resolved = resolveQName(sourceModule, name, modules);
          const local = resolved ? resolved.name : name;
          found = siblings.find(node => node.name === local
            && (!resolved
              || resolved.module.argument === owner.argument
              || resolved.module.argument === entry.document.argument
              || node.namespace === childOf(resolved.module, "namespace")?.argument));
          if (!found) return undefined;
          siblings = found.children;
        }
        return found;
      };
      for (const refine of childrenOf(statement, "refine")) {
        const target = findRelative(expanded, (refine.argument ?? "").split("/").filter(Boolean));
        if (!target) { report("unresolved-refine", `Refine target '${refine.argument ?? ""}' was not found in grouping '${entry.statement.argument ?? ""}'`, owner, refine); continue; }
        const allowed = refineAllowed[target.kind];
        for (const property of refine.children) {
          if (!allowed?.has(property.keyword)) { report("invalid-refine", `Property '${property.keyword}' cannot refine a '${target.kind}' node`, owner, property); continue; }
          if (property.keyword === "must" || property.keyword === "if-feature") {
            target.properties[property.keyword] = [...(target.properties[property.keyword] ?? []), property];
          } else {
            target.properties[property.keyword] = [property];
          }
        }
        if (target.kind === "leaf-list" && refine.children.some(property => property.keyword === "default")) {
          target.properties.default = refine.children.filter(property => property.keyword === "default");
        }
        target.must = target.properties.must ?? [];
        const refinedFeatures = (target.properties["if-feature"] ?? []).map(feature => ({ module: owner.argument, expression: feature.argument ?? "", source: feature }));
        target.featureRequirements = [...target.featureRequirements, ...refinedFeatures.map(({ module, expression }) => ({ module, expression }))];
        target.ifFeatures = [...target.ifFeatures, ...refinedFeatures.map(feature => feature.expression)];
      }
      // RFC 7950 §7.17: an augment inside uses adds nodes to a target inside
      // the expanded grouping (target relative to the grouping instance);
      // the uses' when/if-feature apply to the additions as well.
      for (const augment of childrenOf(statement, "augment")) {
        const target = findRelative(expanded, (augment.argument ?? "").split("/").filter(Boolean));
        if (!target) { report("unresolved-augment", `Augment target '${augment.argument ?? ""}' was not found in grouping '${entry.statement.argument ?? ""}'`, owner, augment); continue; }
        if (!["container", "list", "choice", "case"].includes(target.kind)) {
          report("invalid-augment-target", `Node '${target.path}' of kind '${target.kind}' cannot be augmented`, owner, augment);
          continue;
        }
        const augmentWhen = [...when, ...childrenOf(augment, "when").map(item => ({ statement: item, holder: target.path }))];
        const augmentFeatures = [...features, ...childrenOf(augment, "if-feature").map(feature => ({ module: owner.argument, expression: feature.argument ?? "", source: feature }))];
        if (options.enabledFeatures && !featureRequirementsEnabled(augmentFeatures)) continue;
        const additions = normalizeChoiceChildren(
          augment.children
            .filter(child => DATA_KINDS.has(child.keyword as SchemaNodeKind)
              || child.keyword === "uses" || child.keyword === "action" || child.keyword === "notification")
            .flatMap(child => makeNode(child, instantiatingModule, target.path, target.config, childScope, augmentWhen, augmentFeatures, instantiatingModule, sourceModule)),
          target,
        );
        for (const addition of additions) {
          if (target.children.some(child => child.module === addition.module && child.name === addition.name)) {
            report("augment-conflict", `Augment adds duplicate node '${addition.name}' at '${target.path}'`, owner, addition.source);
          } else target.children.push(addition);
        }
        checkDuplicates(target.children, owner);
      }
      const keepEnabledFeatures = (nodes: CompiledSchemaNode[]): CompiledSchemaNode[] => nodes.flatMap(node => {
        const requirements = node.featureRequirements.map(requirement => ({ ...requirement, source: node.source }));
        if (options.enabledFeatures && !featureRequirementsEnabled(requirements)) return [];
        node.children = keepEnabledFeatures(node.children);
        return [node];
      });
      return keepEnabledFeatures(expanded);
    }
    if (!DATA_KINDS.has(statement.keyword as SchemaNodeKind)) return [];
    const kind = statement.keyword as SchemaNodeKind;
    const name = statement.argument ?? "";
    const nodeFeatureRequirements = [...inheritedFeatures, ...childrenOf(statement, "if-feature").map(item => ({ module: owner.argument, expression: item.argument ?? "", source: item }))];
    if (options.enabledFeatures && !featureRequirementsEnabled(nodeFeatureRequirements)) return [];
    const path = `${parentPath}/${name}`;
    const configStatement = childOf(statement, "config")?.argument;
    const config = configStatement === "false" ? false : configStatement === "true" ? true : inheritedConfig;
    const keys = (childOf(statement, "key")?.argument ?? "").split(/\s+/).filter(Boolean);
    const nodeWhen = [...inheritedWhen, ...childrenOf(statement, "when").map(item => ({ statement: item, holder: path }))];
    const nodeFeatures = nodeFeatureRequirements.map(requirement => requirement.expression);
    const typeStatement = childOf(statement, "type");
    const resolvedType = typeStatement ? resolveType(sourceModule, typeStatement, [], groupingStack) : undefined;
    if (typeStatement && !resolvedType?.name) report("unresolved-type", `Type '${typeStatement.argument ?? ""}' could not be resolved`, owner, typeStatement);
    const metadata = metadataOf(statement);
    const node: CompiledSchemaNode = {
      kind, name, module: instantiatingModule.argument, namespace: childOf(instantiatingModule, "namespace")?.argument ?? "",
      declaredIn: sourceModule.argument ?? "",
      path, config, keys,
      ...(typeStatement ? { type: typeStatement } : {}),
      ...(resolvedType?.name ? { resolvedType: resolvedType.name } : {}),
      typedefChain: resolvedType?.chain ?? [],
      typedefChainModules: resolvedType?.chainModules ?? [],
      must: childrenOf(statement, "must"),
      whenConstraints: nodeWhen.map(origin => origin.statement),
      whenHolders: nodeWhen.map(origin => origin.holder),
      ifFeatures: nodeFeatures,
      featureRequirements: nodeFeatureRequirements.map(({ module, expression }) => ({ module, expression })),
      properties: statement.children.reduce<Record<string, YangStatement[]>>((properties, child) => {
        if (DATA_KINDS.has(child.keyword as SchemaNodeKind) || child.keyword === "uses") return properties;
        (properties[child.keyword] ??= []).push(child);
        return properties;
      }, {}),
      ...(metadata ? { metadata } : {}),
      ...(childOf(statement, "mount-point") ? { mountPoint: childOf(statement, "mount-point")! } : {}),
      deviations: [],
      source: statement, children: [],
    };
    // RFC 7950 §9.6.4/§9.7.4: a value carries no feature requirements for the
    // enabled set — record the gated names so value domains stay honest.
    if (resolvedType && (resolvedType.name === "enumeration" || resolvedType.name === "bits")) {
      const gated = featureDisabledValuesOf(sourceModule, typeStatement, resolvedType);
      if (gated.length) node.featureDisabledValues = gated;
    }
    // Nested nodes belong to the instantiating module too: only the grouping's
    // defining module resolves their type/prefix references, not their
    // namespace. Inherited when/if-feature keep propagating from the parent.
    // RFC 7950 §6.2.1: definitions declared inside this data node are visible
    // only to it and its descendants, so the node itself becomes a scope level
    // for its children (innermost levels are searched first and shadow outer
    // and top-level ones).
    const kindScopesSymbols = ["container", "list", "grouping", "rpc", "action", "notification", "input", "output"].includes(kind);
    const childGroupingStack = kindScopesSymbols ? [...groupingStack, { statement, document: sourceModule }] : groupingStack;
    node.children = normalizeChoiceChildren(
      dataChildren(statement).flatMap(child =>
        makeNode(child, owner, path, config, childGroupingStack, nodeWhen, nodeFeatureRequirements, instantiatingModule, sourceModule)),
      node,
    );
    if (kind === "list") {
      for (const key of keys) {
        const resolvedKey = resolveQName(instantiatingModule, key, modules);
        const keyLeaf = resolvedKey && node.children.find(child =>
          child.kind === "leaf" && child.name === resolvedKey.name && child.module === resolvedKey.module.argument,
        );
        if (!keyLeaf) {
          report("invalid-key", `List key '${key}' is not a direct leaf of '${path}'`, owner, statement);
        } else if (keyLeaf.config !== node.config) {
          report("invalid-key", `List key '${key}' must have the same config value as its list`, owner, keyLeaf.source);
        }
      }
    }
    // RFC 7950 §7.9: data nodes of different cases of the same choice must
    // have distinct names — the per-node duplicate check above runs per case
    // and never compares case siblings.
    if (node.kind === "choice") {
      const memberSeen = new Map<string, YangStatement>();
      for (const caseNode of node.children) {
        for (const member of caseNode.kind === "case" ? caseNode.children : [caseNode]) {
          const memberKey = `${member.module}:${member.name}`;
          if (memberSeen.has(memberKey)) {
            report("duplicate-node", `Node '${member.name}' is declared in more than one case of choice '${node.name}'`, owner, member.source);
          } else memberSeen.set(memberKey, member.source);
        }
      }
    }
    checkDuplicates(node.children, owner);
    return [node];
  };

  // RFC 7950 section 7.9.2: shorthand children of a choice still have a
  // case node in the schema tree. Keep it explicit in the IR so schema paths,
  // augments and UI consumers all see the same effective tree.
  const normalizeChoiceChildren = (children: CompiledSchemaNode[], parent: CompiledSchemaNode): CompiledSchemaNode[] => {
    if (parent.kind !== "choice") return children;
    return children.map(child => {
      if (child.kind === "case") return child;
      const path = `${parent.path}/${child.name}`;
      const rebase = (node: CompiledSchemaNode, oldPrefix: string, newPrefix: string): void => {
        node.path = `${newPrefix}${node.path.slice(oldPrefix.length)}`;
        for (const descendant of node.children) rebase(descendant, oldPrefix, newPrefix);
      };
      rebase(child, child.path, `${path}/${child.name}`);
      return {
        kind: "case", name: child.name, module: child.module, namespace: child.namespace, declaredIn: child.declaredIn,
        path, config: child.config, keys: [], typedefChain: [], typedefChainModules: [], must: [], whenConstraints: [], whenHolders: [],
        ifFeatures: [], featureRequirements: [], properties: {}, deviations: [], source: child.source,
        children: [child],
      };
    });
  };

  for (const module of modules) {
    const ownerStatements = [module, ...submodulesFor(module)];
    for (const owner of ownerStatements) {
      for (const statement of dataChildren(owner)) roots.push(...makeNode(statement, module, "", true, [], [], [], module, owner));
    }
  }
  for (const module of modules) checkDuplicates(roots.filter(node => node.module === module.argument), module);

  const qnamePath = (module: YangModule, path: string): Array<{ module: YangModule; name: string }> | undefined => {
    const parts = path.split("/").filter(Boolean);
    const resolved = parts.map(part => resolveQName(module, part, modules));
    return resolved.every(Boolean) ? resolved as Array<{ module: YangModule; name: string }> : undefined;
  };
  const findTarget = (path: Array<{ module: YangModule; name: string }>): CompiledSchemaNode | undefined => {
    let siblings = roots;
    let result: CompiledSchemaNode | undefined;
    for (const part of path) {
      result = siblings.find(node => node.module === part.module.argument && node.name === part.name);
      if (!result) return undefined;
      siblings = result.children;
    }
    return result;
  };
  const pendingAugmentActions: Array<{ module: YangModule; statement: YangStatement; parentPath: string; schemaPath: readonly { module: string; name: string }[]; source: YangModule }> = [];
  const pendingAugmentNotifications: Array<{ module: YangModule; statement: YangStatement; parentPath: string; schemaPath: readonly { module: string; name: string }[]; source: YangModule }> = [];
  const operationAugments: Array<{ module: YangModule; statement: YangStatement; target: Array<{ module: YangModule; name: string }>; scope: "input" | "output" | "data"; source: YangModule }> = [];
  const augments = modules.flatMap(module => [module, ...submodulesFor(module)].flatMap(source =>
    childrenOf(source, "augment").map(statement => ({ module, source, statement })),
  ));
  const pending = [...augments];
  let madeProgress = true;
  while (pending.length && madeProgress) {
    madeProgress = false;
    for (let index = pending.length - 1; index >= 0; index--) {
      const item = pending[index]!;
      const path = qnamePath(item.source, item.statement.argument ?? "");
      if (!path) { report("unresolved-prefix", `Cannot resolve augment path '${item.statement.argument ?? ""}'`, item.module, item.statement); pending.splice(index, 1); continue; }
      const target = findTarget(path);
      if (!target) {
        const last = path[path.length - 1];
        const notificationTarget = path.length === 1 && path[0] && [...modules.flatMap(module => [module, ...submodulesFor(module)])].some(source =>
          childrenOf(source, "notification").some(notification => notification.argument === last?.name)
            && canonicalModule(source).argument === last?.module.argument,
        );
        if (last && (last.name === "input" || last.name === "output" || notificationTarget)) {
          operationAugments.push({
            module: item.module, statement: item.statement, target: path,
            scope: last.name === "input" || last.name === "output" ? last.name : "data", source: item.source,
          });
          pending.splice(index, 1);
          madeProgress = true;
        }
        continue;
      }
      const augmentWhen = childrenOf(item.statement, "when").map(item2 => ({ statement: item2, holder: target.path }));
      const augmentFeatures = childrenOf(item.statement, "if-feature").map(feature => ({ module: item.module.argument, expression: feature.argument ?? "", source: feature }));
      if (options.enabledFeatures && !featureRequirementsEnabled(augmentFeatures)) { pending.splice(index, 1); madeProgress = true; continue; }
      if (!["container", "list", "choice", "case"].includes(target.kind)) {
        report("invalid-augment-target", `Node '${target.path}' of kind '${target.kind}' cannot be augmented`, item.module, item.statement);
        pending.splice(index, 1); madeProgress = true; continue;
      }
      const isAllowedAugmentChild = (keyword: string): boolean => {
        if (target.kind === "choice") return ["case", "anydata", "anyxml", "choice", "container", "leaf", "leaf-list", "list", "uses"].includes(keyword);
        if (target.kind === "container" || target.kind === "list") return ["action", "notification", "choice", "container", "leaf", "leaf-list", "list", "uses"].includes(keyword);
        return ["choice", "container", "leaf", "leaf-list", "list", "uses"].includes(keyword);
      };
      const augmentChildren = item.statement.children.filter(child => {
        if (isAllowedAugmentChild(child.keyword)) return true;
        if (DATA_KINDS.has(child.keyword as SchemaNodeKind) || child.keyword === "uses" || child.keyword === "action" || child.keyword === "notification") {
          report("invalid-augment-child", `Statement '${child.keyword}' cannot be added to a '${target.kind}' node`, item.module, child);
        }
        return false;
      });
      const additions = normalizeChoiceChildren(augmentChildren.flatMap(child => makeNode(child, item.module, target.path, target.config, [], augmentWhen, augmentFeatures, item.module, item.source)), target);
      if (target.kind === "container" || target.kind === "list") {
        for (const action of childrenOf(item.statement, "action")) pendingAugmentActions.push({
          module: item.module, statement: action, parentPath: target.path,
          schemaPath: path.map(part => ({ module: part.module.argument, name: part.name })), source: item.source,
        });
        for (const notification of childrenOf(item.statement, "notification")) pendingAugmentNotifications.push({
          module: item.module, statement: notification, parentPath: target.path,
          schemaPath: path.map(part => ({ module: part.module.argument, name: part.name })), source: item.source,
        });
      }
      for (const addition of additions) {
        if (target.children.some(child => child.module === addition.module && child.name === addition.name)) {
          report("augment-conflict", `Augment adds duplicate node '${addition.name}' at '${target.path}'`, item.module, addition.source);
        } else target.children.push(addition);
      }
      checkDuplicates(target.children, item.module);
      pending.splice(index, 1);
      madeProgress = true;
    }
  }
  for (const item of pending) report("unresolved-augment", `Augment target '${item.statement.argument ?? ""}' was not found`, item.module, item.statement);


  // RFC 7950 section 7.20.3: deviations may target operation parameter nodes
  // (`/rpc/input/param`, nested `/cont/act/input/param`, notification data).
  const walkSchemaSegments = (siblings: CompiledSchemaNode[], path: readonly { module: YangModule; name: string }[]) => {
    for (let partIndex = 0; partIndex < path.length; partIndex++) {
      const part = path[partIndex]!;
      const index = siblings.findIndex(node => node.module === part.module.argument && node.name === part.name);
      if (index < 0) return undefined;
      const node = siblings[index]!;
      if (partIndex === path.length - 1) return { siblings, index, node };
      siblings = node.children;
    }
    return undefined;
  };
  const locateTarget = (path: Array<{ module: YangModule; name: string }>) => walkSchemaSegments(roots, path);
  const locateOperationTarget = (path: Array<{ module: YangModule; name: string }>) => {
    // The operation node may sit behind data-node ancestors (actions), so the
    // longest schema-path prefix of the target addresses the operation.
    for (let split = path.length; split >= 1; split--) {
      const operation = operations.find(candidate =>
        candidate.schemaPath.length === split
        && candidate.schemaPath.every((part, index) => part.module === path[index]!.module.argument && part.name === path[index]!.name));
      if (!operation) continue;
      const parameterPath = path.slice(split);
      if (operation.kind === "notification") {
        if (!parameterPath.length) continue;
        return walkSchemaSegments(operation.data, parameterPath);
      }
      if (parameterPath[0]?.name !== "input" && parameterPath[0]?.name !== "output") continue;
      return walkSchemaSegments(operation[parameterPath[0].name], parameterPath.slice(1));
    }
    return undefined;
  };
  const deviableProperties = new Set(["config", "default", "mandatory", "max-elements", "min-elements", "must", "type", "unique", "units"]);
  const repeatableProperty = (node: CompiledSchemaNode, property: string) =>
    property === "must" || property === "unique" || (property === "default" && node.kind === "leaf-list");
  const refreshConfig = (node: CompiledSchemaNode, inheritedConfig: boolean) => {
    const ownConfig = node.properties.config?.[0]?.argument;
    node.config = ownConfig === "true" ? true : ownConfig === "false" ? false : inheritedConfig;
    node.children.forEach(child => refreshConfig(child, node.config));
  };



  const operations: CompiledOperation[] = [];
  const compileOperation = (
    module: YangModule, statement: YangStatement, parentPath = "",
    parentSchemaPath: readonly { module: string; name: string }[] = [],
    sourceModule: YangModule = module,
  ) => {
    if (statement.keyword !== "rpc" && statement.keyword !== "action" && statement.keyword !== "notification") return;
    const operationPath = `${parentPath}/${statement.argument ?? ""}`;
    // RFC 7950 §6.2.1: the operation and its input/output each scope the
    // definitions declared inside them to themselves and their descendants.
    const operationScope: ScopeLevel[] = [{ statement, document: sourceModule }];
    const compileScope = (scope: YangStatement | undefined, name: "input" | "output") => scope
      ? dataChildren(scope).flatMap(child => makeNode(child, module, `${operationPath}/${name}`, true,
        [...operationScope, { statement: scope, document: sourceModule }], [], [], module, sourceModule))
      : [];
    const data = statement.keyword === "notification"
      ? dataChildren(statement).flatMap(child => makeNode(child, module, operationPath, false, operationScope, [], [], module, sourceModule))
      : [];
    const operationMetadata = metadataOf(statement);
    operations.push({
      kind: statement.keyword, name: statement.argument ?? "", module: module.argument, path: operationPath, source: statement,
      schemaPath: [...parentSchemaPath, { module: module.argument, name: statement.argument ?? "" }],
      parentSchemaPath: [...parentSchemaPath],
      ...(operationMetadata ? { metadata: operationMetadata } : {}),
      data,
      input: compileScope(childOf(statement, "input"), "input"), output: compileScope(childOf(statement, "output"), "output"),
    });
  };
  for (const module of modules) {
    for (const source of [module, ...submodulesFor(module)]) {
      for (const statement of source.children) {
        if (statement.keyword === "rpc" || statement.keyword === "notification") compileOperation(module, statement, "", [], source);
      }
    }
  }
  const collectNestedActions = (nodes: readonly CompiledSchemaNode[], parentSchemaPath: readonly { module: string; name: string }[] = []) => {
    for (const node of nodes) {
      const operationModule = modules.find(module => module.argument === node.module);
      const nodeSchemaPath = [...parentSchemaPath, { module: node.module, name: node.name }];
      if (operationModule) for (const action of childrenOf(node.source, "action")) compileOperation(operationModule, action, node.path, nodeSchemaPath);
      collectNestedActions(node.children, nodeSchemaPath);
    }
  };
  collectNestedActions(roots);
  for (const action of pendingAugmentActions) {
    compileOperation(action.module, action.statement, action.parentPath, action.schemaPath, action.source);
  }
  for (const notification of pendingAugmentNotifications) {
    compileOperation(notification.module, notification.statement, notification.parentPath, notification.schemaPath, notification.source);
  }
  for (const augment of operationAugments) {
    const targetSchemaPath = (augment.scope === "data" ? augment.target : augment.target.slice(0, -1))
      .map(part => ({ module: part.module.argument, name: part.name }));
    const operation = operations.find(candidate => candidate.schemaPath.length === targetSchemaPath.length
      && (augment.scope !== "data" || candidate.kind === "notification")
      && candidate.schemaPath.every((part, index) => part.module === targetSchemaPath[index]?.module && part.name === targetSchemaPath[index]?.name));
    if (!operation) {
      report("unresolved-augment", `Augment target '${augment.statement.argument ?? ""}' was not found`, augment.module, augment.statement);
      continue;
    }
    const scope = augment.scope;
    const targetNodes = operation[scope];
    const targetPath = scope === "data" ? operation.path : `${operation.path}/${scope}`;
    const inheritedConfig = scope !== "data";
    const allowedChildren = new Set(["choice", "container", "leaf", "leaf-list", "list", "uses"]);
    const augmentChildren = augment.statement.children.filter(child => {
      if (allowedChildren.has(child.keyword)) return true;
      if (DATA_KINDS.has(child.keyword as SchemaNodeKind) || child.keyword === "uses" || child.keyword === "action" || child.keyword === "notification") {
        report("invalid-augment-child", `Statement '${child.keyword}' cannot be added to an operation parameter node`, augment.module, child);
      }
      return false;
    });
    const additions = augmentChildren.flatMap(child => makeNode(child, augment.module, targetPath, inheritedConfig, [], childrenOf(augment.statement, "when").map(item => ({ statement: item, holder: targetPath })), childrenOf(augment.statement, "if-feature").map(feature => ({ module: augment.module.argument, expression: feature.argument ?? "", source: feature })), augment.module, augment.source));
    for (const addition of additions) {
      if (targetNodes.some(child => child.module === addition.module && child.name === addition.name)) {
        report("augment-conflict", `Augment adds duplicate node '${addition.name}' at '${targetPath}'`, augment.module, addition.source);
      } else targetNodes.push(addition);
    }
    checkDuplicates(targetNodes, augment.module);
  }
  const deviationSources = modules.flatMap(module => [module, ...submodulesFor(module)].flatMap(source =>
    childrenOf(source, "deviation").map(statement => ({ module, source, statement })),
  ));
  for (const { module, source, statement } of deviationSources) {
    const path = qnamePath(source, statement.argument ?? "");
    const targetLocation = path && locateTarget(path);
    const operationLocation = !targetLocation && path ? locateOperationTarget(path) : undefined;
    if (!targetLocation && !operationLocation) {
      report("unresolved-deviation", `Deviation target '${statement.argument ?? ""}' was not found`, module, statement);
      continue;
    }
    const { siblings, index, node } = targetLocation ?? operationLocation!;
    node.deviations.push(statement);
    let removed = false;
    for (const deviate of childrenOf(statement, "deviate")) {
      const action = deviate.argument;
      if (action === "not-supported") { siblings.splice(index, 1); removed = true; break; }
      if (action !== "add" && action !== "replace" && action !== "delete") {
        report("invalid-deviation", `Unknown deviate operation '${action ?? ""}'`, module, deviate);
        continue;
      }
      for (const property of deviate.children) {
        if (!deviableProperties.has(property.keyword)) {
          report("invalid-deviation", `Property '${property.keyword}' cannot be changed by a deviation`, module, property);
          continue;
        }
        const current = node.properties[property.keyword] ?? [];
        if (action === "add") {
          if (!repeatableProperty(node, property.keyword) && current.length > 0) {
            report("invalid-deviation", `Cannot add '${property.keyword}': the property already exists`, module, property);
            continue;
          }
          node.properties[property.keyword] = [...current, property];
        } else if (action === "replace") {
          if (current.length === 0) {
            report("invalid-deviation", `Cannot replace '${property.keyword}': the property does not exist`, module, property);
            continue;
          }
          node.properties[property.keyword] = [...deviate.children.filter(child => child.keyword === property.keyword)];
        } else {
          const match = current.findIndex(existing => existing.argument === property.argument);
          if (match < 0) {
            report("invalid-deviation", `Cannot delete '${property.keyword} ${property.argument ?? ""}': no matching property exists`, module, property);
            continue;
          }
          node.properties[property.keyword] = current.filter((_, currentIndex) => currentIndex !== match);
        }
      }
    }
    if (removed) continue;
    node.must = node.properties.must ?? [];
    const replacementType = node.properties.type?.[0];
    if (replacementType) {
      node.type = replacementType;
      const resolved = resolveType(module, replacementType);
      if (!resolved.name) report("invalid-deviation", `Replacement type '${replacementType.argument ?? ""}' could not be resolved`, module, replacementType);
      else {
        node.resolvedType = resolved.name;
        node.typedefChain = resolved.chain;
        node.typedefChainModules = resolved.chainModules;
      }
    }
  }
  roots.forEach(node => refreshConfig(node, true));

  const identities: CompiledIdentity[] = [];
  for (const module of modules) {
    for (const source of [module, ...submodulesFor(module)]) {
      for (const statement of childrenOf(source, "identity")) {
        const requirements = childrenOf(statement, "if-feature").map(feature => ({ module: module.argument, expression: feature.argument ?? "", source: feature }));
        if (options.enabledFeatures && !featureRequirementsEnabled(requirements)) continue;
        const bases: string[] = [];
        for (const base of childrenOf(statement, "base")) {
      const resolved = resolveQName(source, base.argument ?? "", modules);
          if (!resolved) {
            report("unresolved-identity", `Identity base '${base.argument ?? ""}' could not be resolved`, module, base);
            continue;
          }
          bases.push(`${canonicalModule(resolved.module).argument}:${resolved.name}`);
        }
        identities.push({ name: statement.argument ?? "", module: module.argument, namespace: childOf(module, "namespace")?.argument ?? "", bases, source: statement });
      }
    }
  }
  const identityById = new Map(identities.map(identity => [`${identity.module}:${identity.name}`, identity]));
  for (const identity of identities) for (const base of identity.bases) {
    if (!identityById.has(base)) {
      const owner = modules.find(module => module.argument === identity.module)!;
      report("unresolved-identity", `Identity base '${base}' is not defined in the module set`, owner, identity.source);
    }
  }
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const checkIdentityCycle = (identity: CompiledIdentity, chain: readonly string[] = []) => {
    const id = `${identity.module}:${identity.name}`;
    if (visiting.has(id)) {
      report("identity-cycle", `Identity inheritance cycle: ${[...chain, id].join(" -> ")}`, modules.find(module => module.argument === identity.module)!, identity.source);
      return;
    }
    if (visited.has(id)) return;
    visiting.add(id);
    for (const baseId of identity.bases) {
      const base = identityById.get(baseId);
      if (base) checkIdentityCycle(base, [...chain, id]);
    }
    visiting.delete(id);
    visited.add(id);
  };
  for (const identity of identities) checkIdentityCycle(identity);
  walkMountPoints(roots);
  return { roots, operations, identities, diagnostics, modules, submodules, mountPoints };
}

/** Test transitive identity derivation using module-qualified `module:name` identities. */
export function isIdentityDerivedFrom(schema: CompiledYangSchema, identityRef: string, baseRef: string): boolean {
  const toIdentityId = (value: string): string | undefined => {
    const separator = value.indexOf(":");
    if (separator < 0) return undefined;
    const moduleName = value.slice(0, separator);
    const identityName = value.slice(separator + 1);
    const module = schema.modules.filter(candidate => candidate.argument === moduleName)
      .sort((a, b) => revisionOf(b).localeCompare(revisionOf(a)))[0];
    return module ? `${module.argument}:${identityName}` : undefined;
  };
  const target = toIdentityId(baseRef);
  const start = toIdentityId(identityRef);
  if (!target || !start || start === target) return false;
  const byId = new Map<string, CompiledIdentity>(schema.identities.map(identity => [`${identity.module}:${identity.name}`, identity]));
  const visited = new Set<string>();
  const pending = [...(byId.get(start)?.bases ?? [])];
  while (pending.length) {
    const current = pending.pop()!;
    if (current === target) return true;
    if (visited.has(current)) continue;
    visited.add(current);
    pending.push(...(byId.get(current)?.bases ?? []));
  }
  return false;
}
