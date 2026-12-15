import { YangModule, YangStatement } from "./ast.js";
import { childOf, childrenOf } from "./parser.js";
import { YangModuleSet } from "./module-set.js";
import { validateStatementShape } from "./shape-validation.js";
import {
  createAugmentApplier,
  type OperationAugment,
  type PendingAugmentOperation,
} from "./augments.js";
import type { WhenOrigin } from "./node-builder.js";
import type { FeatureRequirement } from "./feature-eval.js";
import { createNodeBuilder, normalizeChoiceChildren } from "./node-builder.js";
import { applyDeviations } from "./deviations.js";
import type { ScopeLevel } from "./family-index.js";
import {
  DATA_KINDS,
  createCompilerContext,
  dataChildren,
  metadataOf,
  revisionOf,
  resolveQName,
} from "./compiler-context.js";
import { createIdentityCompiler } from "./identities.js";
import { createMountPointIndex } from "./mount-points.js";
import {
  createOperationCompiler,
  type CompileOperation,
} from "./operation-compiler.js";

/** The document (module or submodule) named `documentName`, or `undefined`. */
export function documentOf(
  schema: CompiledYangSchema,
  documentName: string,
): YangModule | undefined {
  return (
    schema.modules.find((module) => module.argument === documentName) ??
    schema.submodules.find((submodule) => submodule.argument === documentName)
  );
}

/** The namespace URN that unprefixed node tests of expressions belong to (RFC 7950 §6.4.1). */
export function documentNamespace(
  schema: CompiledYangSchema,
  documentName: string,
): string | undefined {
  const doc = documentOf(schema, documentName);
  if (!doc) {
    return undefined;
  }
  const belongsTo = childOf(doc, "belongs-to");
  const parent =
    belongsTo &&
    schema.modules.find((module) => module.argument === belongsTo.argument);
  return (
    childOf(doc, "namespace")?.argument ??
    (parent ? childOf(parent, "namespace")?.argument : undefined)
  );
}

/**
 * Prefix → namespace map for the namespace declarations IN SCOPE for
 * expressions of the document named `documentName` (RFC 7950 §6.4.1): a
 * module contributes only its own prefix and imports; a submodule contributes
 * its `belongs-to` prefix, its own imports, and its parent module's prefix
 * and imports. Prefixes of other submodules (siblings) are never in scope.
 * A document's own declarations win over the parent's on collision.
 */
/** Put `prefix -> namespace` into `map` unless the prefix is already taken. */
function putNamespacePrefix(
  map: Record<string, string>,
  prefix: string | undefined,
  namespace: string | undefined,
): void {
  if (prefix && namespace && map[prefix] === undefined) {
    map[prefix] = namespace;
  }
}

/** Put the prefix/namespace of every imported module into `map`. */
function putImportPrefixes(
  schema: CompiledYangSchema,
  importNodes: readonly YangStatement[],
  map: Record<string, string>,
): void {
  for (const importNode of importNodes) {
    const imported = schema.modules.find(
      (module) => module.argument === importNode.argument,
    );
    putNamespacePrefix(
      map,
      childOf(importNode, "prefix")?.argument,
      imported && childOf(imported, "namespace")?.argument,
    );
  }
}

/** Submodule flavor: belongs-to prefix resolves in the parent's namespace. */
function putSubmodulePrefixes(
  schema: CompiledYangSchema,
  doc: YangStatement,
  parent: YangModule,
  belongsTo: YangStatement,
  map: Record<string, string>,
): void {
  putImportPrefixes(
    schema,
    [...childrenOf(parent, "import"), ...childrenOf(doc, "import")],
    map,
  );
  putNamespacePrefix(
    map,
    childOf(parent, "prefix")?.argument,
    childOf(parent, "namespace")?.argument,
  );
  putNamespacePrefix(
    map,
    childOf(belongsTo, "prefix")?.argument,
    childOf(parent, "namespace")?.argument,
  );
}

export function documentNamespacePrefixes(
  schema: CompiledYangSchema,
  documentName: string,
): Record<string, string> {
  const map: Record<string, string> = {};
  const doc = documentOf(schema, documentName);
  if (!doc) {
    return map;
  }
  const belongsTo = childOf(doc, "belongs-to");
  const parent =
    belongsTo &&
    schema.modules.find((module) => module.argument === belongsTo.argument);
  if (belongsTo && parent) {
    putSubmodulePrefixes(schema, doc, parent, belongsTo, map);
  } else {
    putImportPrefixes(schema, childrenOf(doc, "import"), map);
    putNamespacePrefix(
      map,
      childOf(doc, "prefix")?.argument,
      childOf(doc, "namespace")?.argument,
    );
  }
  return map;
}

/**
 * Prefix map of the namespace declarations of the MODULE document named
 * `moduleName` — the map for expressions written in the module itself
 * (RFC 7950 §6.4.1). Included submodules contribute nothing; prefer
 * `documentNamespacePrefixes` when the declaring document may be a submodule.
 */
export function moduleNamespacePrefixes(
  schema: CompiledYangSchema,
  moduleName: string,
): Record<string, string> {
  return documentNamespacePrefixes(schema, moduleName);
}
/**
 * The eight data-node kinds the compiler recognizes (containers, lists, leaves, choices and their leaves).
 * @public
 */
export type SchemaNodeKind =
  | "container"
  | "list"
  | "leaf"
  | "leaf-list"
  | "choice"
  | "case"
  | "anydata"
  | "anyxml";
/** A fully-resolved data node: type chain, constraints, deviations, metadata and children, all source-linked.
 * @public
 */
export interface CompiledSchemaNode {
  /** Node kind (container, list, leaf, leaf-list, choice, case, anydata, anyxml). */
  kind: SchemaNodeKind;
  /** Node name as declared. */
  name: string;
  /** Module the node was declared in. */
  module: string;
  /** Namespace of the declaring module. */
  namespace: string;
  /** Document (module or submodule name) carrying the node's statements (RFC 7950 §5.6.2/§6.4.1). */
  declaredIn: string;
  /** Schema path of the node (container names accumulated). */
  path: string;
  /** True when the node is configurable (RFC 7950 §7.3.1). */
  config: boolean;
  /** Key leaf names of a list (empty otherwise). */
  keys: string[];
  /** The `type` statement as declared, when present. */
  type?: YangStatement;
  /** Name of the fully-resolved typedef chain head (absent when unresolved). */
  resolvedType?: string;
  /** The typedef statements forming the resolution chain, outermost first. */
  typedefChain: readonly YangStatement[];
  /** Module declaring each typedef of typedefChain, in the same order. */
  typedefChainModules: readonly string[];
  /** `must` constraint statements attached to the node. */
  must: readonly YangStatement[];
  /** `when` constraint statements attached to the node. */
  whenConstraints: readonly YangStatement[];
  /** Schema path of the node each whenConstraints entry applies to (same order). */
  whenHolders: readonly string[];
  /** `if-feature` expressions attached to the node. */
  ifFeatures: readonly string[];
  /** `if-feature` requirements lifted from the node's type chain (module + expression). */
  featureRequirements: readonly { module: string; expression: string }[];
  /** Statement properties keyed by keyword (e.g. default, units), each a source-linked list. */
  properties: Record<string, YangStatement[]>;
  /** `deviation` statements attached to the node. */
  deviations: YangStatement[];
  /** RFC 7952: metadata substatements keyed by substatement keyword (source-linked). */
  metadata?: Record<string, YangStatement[]>;
  /** RFC 7950 §9.6.4/§9.7.4: enum/bit values whose own `if-feature` is disabled. */
  /** Enum/bit values whose own `if-feature` is disabled (RFC 7950 §9.6.4/§9.7.4). */
  featureDisabledValues?: readonly string[];
  /** RFC 8528: the `mount-point` extension statement (source-linked), when the node is a mount point. */
  /** The `mount-point` extension statement, when the node is a mount point (RFC 8528). */
  mountPoint?: YangStatement;
  /** The declaring statement. */
  source: YangStatement;
  /** Child nodes in declaration order. */
  children: CompiledSchemaNode[];
}
/**
 * A compiled RPC, action or notification, with its input/output data nodes and schema path.
 * @public
 */
export interface CompiledOperation {
  /** `rpc`, `action` or `notification`. */
  kind: "rpc" | "action" | "notification";
  /** Operation identifier as declared (used as the invocation target). */
  name: string;
  /** Module the operation was declared in. */
  module: string;
  /** Schema path to an RPC/action/notification; actions include their data-node ancestors. */
  path: string;
  /** Schema path segments to the operation (module + name). */
  schemaPath: readonly { module: string; name: string }[];
  /** Data-node ancestors of an action (RPC/notification have none) — the schema path without the operation itself. */
  /** Data-node ancestors of an action (empty for RPC/notification). */
  parentSchemaPath: readonly { module: string; name: string }[];
  /** The declaring statement. */
  source: YangStatement;
  /** RFC 7952: metadata substatements keyed by substatement keyword (source-linked). */
  metadata?: Record<string, YangStatement[]>;
  /** Data nodes carried by the operation (notifications). */
  data: CompiledSchemaNode[];
  /** Input data nodes (RPCs/actions). */
  input: CompiledSchemaNode[];
  /** Output data nodes (RPCs/actions). */
  output: CompiledSchemaNode[];
}
/**
 * A compiled identity: its bases, namespace and declaring statement.
 * @public
 */
export interface CompiledIdentity {
  /** Identity identifier as declared (matched against instance identity claims). */
  name: string;
  /** Module the identity was declared in. */
  module: string;
  /** Namespace of the declaring module. */
  namespace: string;
  /** Base identity names, in declaration order. */
  bases: readonly string[];
  /** The declaring statement. */
  source: YangStatement;
}
/**
 * A non-fatal compiler finding: machine-readable code, human message, declaring module and source statement.
 * @public
 */
export interface CompilerDiagnostic {
  /** Machine-readable finding code. */
  code:
    | "duplicate-node"
    | "unresolved-prefix"
    | "unresolved-augment"
    | "unresolved-grouping"
    | "uses-cycle"
    | "augment-conflict"
    | "invalid-key"
    | "unresolved-type"
    | "typedef-cycle"
    | "unresolved-feature"
    | "invalid-feature-expression"
    | "unresolved-deviation"
    | "invalid-deviation"
    | "unresolved-refine"
    | "invalid-refine"
    | "unresolved-identity"
    | "identity-cycle"
    | "invalid-augment-target"
    | "invalid-augment-child"
    | "invalid-statement-cardinality"
    | "invalid-type-restriction"
    | "budget-exceeded"
    | "invalid-metadata"
    | "invalid-schema-mount"
    | "pending-pattern";
  /** Human-readable finding message. */
  message: string;
  /** Module the finding was lifted from. */
  module: string;
  /** The declaring statement. */
  source: YangStatement;
}
/** The compiler output: roots, operations, identities, diagnostics, modules and the RFC 8528 mount-point index.
 * @public
 */
export interface CompiledYangSchema {
  /** Top-level data nodes in declaration order. */
  roots: CompiledSchemaNode[];
  /** Compiled RPCs, actions and notifications. */
  operations: CompiledOperation[];
  /** Identity declarations with their bases and declaring statement. */
  identities: readonly CompiledIdentity[];
  /** Non-fatal compiler findings (budget trips included). */
  diagnostics: CompilerDiagnostic[];
  /** Primary modules of the set. */
  modules: readonly YangModule[];
  /** Submodules of the set. */
  submodules: readonly YangModule[];
  /** RFC 8528 §3.3: mount-point index keyed by `module:label` (the module where a grouping is USED binds the label). */
  mountPoints: Readonly<Record<string, readonly CompiledSchemaNode[]>>;
}

/**
 * Options for `compileYangModules`: enabled feature identifiers and an
 * untrusted-module resource budget.
 * @public
 */
export interface YangCompilerOptions {
  /** Feature identifiers use the declaring module name, e.g. `ietf-interfaces:arbitrary-names`. */
  enabledFeatures?: ReadonlySet<string>;
  /** Resource budget for untrusted modules; expansion stops with one `budget-exceeded` diagnostic when tripped. */
  budget?: {
    /** Maximum number of schema nodes the whole module set may expand to (grouping/`uses` fan-out included). */
    maxSchemaNodes?: number;
  };
}

/**
 * RFC 7952: collect the metadata substatements of a statement, keyed by
 * substatement keyword (source-linked, like `properties`). Returns `undefined`
 * when the statement carries no metadata statement.
 */
/** Push one compiled operation onto the operations list. */
function recordOperation(
  operations: CompiledOperation[],
  module: YangModule,
  statement: YangStatement,
  parentSchemaPath: readonly { module: string; name: string }[],
  sourceModule: YangModule,
  operationPath: string,
  operationScope: readonly ScopeLevel[],
  makeNode: MakeNode,
): void {
  const operationMetadata = metadataOf(statement);
  operations.push({
    kind: statement.keyword as CompiledOperation["kind"],
    name: statement.argument ?? "",
    module: module.argument,
    path: operationPath,
    source: statement,
    schemaPath: [
      ...parentSchemaPath,
      { module: module.argument, name: statement.argument ?? "" },
    ],
    parentSchemaPath: [...parentSchemaPath],
    ...(operationMetadata ? { metadata: operationMetadata } : {}),
    data: compileNotificationData(
      statement,
      operationPath,
      operationScope,
      module,
      sourceModule,
      makeNode,
    ),
    input: compileOperationScope(
      childOf(statement, "input"),
      "input",
      operationPath,
      operationScope,
      module,
      sourceModule,
      makeNode,
    ),
    output: compileOperationScope(
      childOf(statement, "output"),
      "output",
      operationPath,
      operationScope,
      module,
      sourceModule,
      makeNode,
    ),
  });
}

export type MakeNode = (
  statement: YangStatement,
  owner: YangModule,
  parentPath: string,
  inheritedConfig: boolean,
  groupingStack?: readonly ScopeLevel[],
  inheritedWhen?: readonly WhenOrigin[],
  inheritedFeatures?: readonly FeatureRequirement[],
  instantiatingModule?: YangModule,
  sourceModule?: YangModule,
) => CompiledSchemaNode[];

function validateAllStatements(
  modules: readonly YangModule[],
  submodulesFor: (module: YangModule) => YangModule[],
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void,
  resolveBuiltinQuietly: (
    owner: YangModule,
    type: YangStatement,
  ) => string | undefined,
): void {
  for (const module of modules) {
    for (const source of [module, ...submodulesFor(module)]) {
      validateStatementShape(source, {
        report,
        resolveBuiltinQuietly: (owner, type) =>
          resolveBuiltinQuietly(owner, type),
      });
    }
  }
}

/** Compile the data children of every module into the root node list. */
function buildRoots(
  modules: readonly YangModule[],
  submodulesFor: (module: YangModule) => YangModule[],
  makeNode: MakeNode,
): CompiledSchemaNode[] {
  const roots: CompiledSchemaNode[] = [];
  for (const module of modules) {
    const ownerStatements = [module, ...submodulesFor(module)];
    for (const owner of ownerStatements) {
      for (const statement of dataChildren(owner)) {
        roots.push(
          ...makeNode(statement, module, "", true, [], [], [], module, owner),
        );
      }
    }
  }
  return roots;
}

/** Report duplicate schema nodes per module. */
function checkRootDuplicates(
  modules: readonly YangModule[],
  roots: readonly CompiledSchemaNode[],
  checkDuplicates: (
    nodes: readonly CompiledSchemaNode[],
    owner: YangModule,
  ) => void,
): void {
  for (const module of modules) {
    checkDuplicates(
      roots.filter((node) => node.module === module.argument),
      module,
    );
  }
}

/** Compile top-level rpc/notification statements of every module. */
function compileTopLevelOperations(
  modules: readonly YangModule[],
  submodulesFor: (module: YangModule) => YangModule[],
  compileOperation: CompileOperation,
): void {
  for (const module of modules) {
    for (const source of [module, ...submodulesFor(module)]) {
      for (const statement of source.children) {
        if (
          statement.keyword === "rpc" ||
          statement.keyword === "notification"
        ) {
          compileOperation(module, statement, "", [], source);
        }
      }
    }
  }
}

/** Compile nested actions plus deferred augment actions/notifications. */
function compileNestedAndAugmentOperations(
  roots: readonly CompiledSchemaNode[],
  modules: readonly YangModule[],
  pendingAugmentActions: readonly PendingAugmentOperation[],
  pendingAugmentNotifications: readonly PendingAugmentOperation[],
  compileOperation: CompileOperation,
): void {
  const collectNestedActions = (
    nodes: readonly CompiledSchemaNode[],
    parentSchemaPath: readonly { module: string; name: string }[] = [],
  ): void => {
    for (const node of nodes) {
      const operationModule = modules.find(
        (module) => module.argument === node.module,
      );
      const nodeSchemaPath = [
        ...parentSchemaPath,
        { module: node.module, name: node.name },
      ];
      if (operationModule) {
        for (const action of childrenOf(node.source, "action")) {
          compileOperation(operationModule, action, node.path, nodeSchemaPath);
        }
      }
      collectNestedActions(node.children, nodeSchemaPath);
    }
  };
  collectNestedActions(roots);
  for (const action of pendingAugmentActions) {
    compileOperation(
      action.module,
      action.statement,
      action.parentPath,
      action.schemaPath,
      action.source,
    );
  }
  for (const notification of pendingAugmentNotifications) {
    compileOperation(
      notification.module,
      notification.statement,
      notification.parentPath,
      notification.schemaPath,
      notification.source,
    );
  }
}

/** Compile one input/output scope of an operation into schema nodes. */
function compileOperationScope(
  scope: YangStatement | undefined,
  name: "input" | "output",
  operationPath: string,
  operationScope: readonly ScopeLevel[],
  module: YangModule,
  sourceModule: YangModule,
  makeNode: MakeNode,
): CompiledSchemaNode[] {
  return scope
    ? dataChildren(scope).flatMap((child) =>
        makeNode(
          child,
          module,
          `${operationPath}/${name}`,
          true,
          [...operationScope, { statement: scope, document: sourceModule }],
          [],
          [],
          module,
          sourceModule,
        ),
      )
    : [];
}

/** Compile a notification's own data children; other keywords contribute none. */
function compileNotificationData(
  statement: YangStatement,
  operationPath: string,
  operationScope: readonly ScopeLevel[],
  module: YangModule,
  sourceModule: YangModule,
  makeNode: MakeNode,
): CompiledSchemaNode[] {
  return statement.keyword === "notification"
    ? dataChildren(statement).flatMap((child) =>
        makeNode(
          child,
          module,
          operationPath,
          false,
          operationScope,
          [],
          [],
          module,
          sourceModule,
        ),
      )
    : [];
}

/** Schema path the augment targets, honoring the input/output/data scope. */
function targetSchemaPathFor(
  augment: OperationAugment,
): Array<{ module: string; name: string }> {
  return (
    augment.scope === "data" ? augment.target : augment.target.slice(0, -1)
  ).map((part) => ({ module: part.module.argument, name: part.name }));
}

/** Find the compiled operation an operation-augment targets. */
function findOperationForAugment(
  augment: OperationAugment,
  operations: readonly CompiledOperation[],
): CompiledOperation | undefined {
  const targetSchemaPath = targetSchemaPathFor(augment);
  return operations.find(
    (candidate) =>
      candidate.schemaPath.length === targetSchemaPath.length &&
      (augment.scope !== "data" || candidate.kind === "notification") &&
      candidate.schemaPath.every(
        (part, index) =>
          part.module === targetSchemaPath[index]?.module &&
          part.name === targetSchemaPath[index]?.name,
      ),
  );
}

/** Filter augment children to allowed operation-parameter keywords. */
function allowedOperationAugmentChildren(
  augment: OperationAugment,
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void,
): YangStatement[] {
  const allowedChildren = new Set([
    "choice",
    "container",
    "leaf",
    "leaf-list",
    "list",
    "uses",
  ]);
  return augment.statement.children.filter((child) => {
    if (allowedChildren.has(child.keyword)) {
      return true;
    }
    if (
      DATA_KINDS.has(child.keyword as SchemaNodeKind) ||
      child.keyword === "uses" ||
      child.keyword === "action" ||
      child.keyword === "notification"
    ) {
      report(
        "invalid-augment-child",
        `Statement '${child.keyword}' cannot be added to an operation parameter node`,
        augment.module,
        child,
      );
    }
    return false;
  });
}

/** Inherited when/if-feature origins for additions under an operation. */
function inheritedOperationOrigins(
  augment: OperationAugment,
  targetPath: string,
): { when: WhenOrigin[]; features: FeatureRequirement[] } {
  return {
    when: childrenOf(augment.statement, "when").map((item) => ({
      statement: item,
      holder: targetPath,
    })),
    features: childrenOf(augment.statement, "if-feature").map((feature) => ({
      module: augment.module.argument,
      expression: feature.argument ?? "",
      source: feature,
    })),
  };
}

/** Push additions, reporting conflicts instead. */
function pushOperationAugmentAdditions(
  targetNodes: CompiledSchemaNode[],
  additions: readonly CompiledSchemaNode[],
  targetPath: string,
  augment: OperationAugment,
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void,
): void {
  for (const addition of additions) {
    if (
      targetNodes.some(
        (child) =>
          child.module === addition.module && child.name === addition.name,
      )
    ) {
      report(
        "augment-conflict",
        `Augment adds duplicate node '${addition.name}' at '${targetPath}'`,
        augment.module,
        addition.source,
      );
    } else {
      targetNodes.push(addition);
    }
  }
}

/** Apply one operation-augment to its compiled operation. */
function applyOperationAugment(
  augment: OperationAugment,
  operations: readonly CompiledOperation[],
  makeNode: MakeNode,
  checkDuplicates: (
    nodes: readonly CompiledSchemaNode[],
    owner: YangModule,
  ) => void,
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void,
): void {
  const operation = findOperationForAugment(augment, operations);
  if (!operation) {
    report(
      "unresolved-augment",
      `Augment target '${augment.statement.argument ?? ""}' was not found`,
      augment.module,
      augment.statement,
    );
    return;
  }
  const scope = augment.scope;
  const targetNodes = operation[scope];
  const targetPath =
    scope === "data" ? operation.path : `${operation.path}/${scope}`;
  const inheritedConfig = scope !== "data";
  const augmentChildren = allowedOperationAugmentChildren(augment, report);
  const { when, features } = inheritedOperationOrigins(augment, targetPath);
  const additions = augmentChildren.flatMap((child) =>
    makeNode(
      child,
      augment.module,
      targetPath,
      inheritedConfig,
      [],
      when,
      features,
      augment.module,
      augment.source,
    ),
  );
  pushOperationAugmentAdditions(
    targetNodes,
    additions,
    targetPath,
    augment,
    report,
  );
  checkDuplicates(targetNodes, augment.module);
}

/** Apply every operation-augment collected by the augment applier.
 * @public
 */
function applyOperationAugments(
  operationAugments: readonly OperationAugment[],
  operations: readonly CompiledOperation[],
  makeNode: MakeNode,
  checkDuplicates: (
    nodes: readonly CompiledSchemaNode[],
    owner: YangModule,
  ) => void,
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void,
): void {
  for (const augment of operationAugments) {
    applyOperationAugment(
      augment,
      operations,
      makeNode,
      checkDuplicates,
      report,
    );
  }
}

/** Compile a resolved module set into a {@link CompiledYangSchema} — the single entry point of the YANG pipeline.
 * @remarks
 * Compiles a resolved module set into a `CompiledYangSchema` ready for validation and forms. Inspect `schema.diagnostics` before relying on it.
 *
 * @param moduleSet - The resolved module set to compile.
 * @param options - Enabled feature identifiers and an untrusted-module resource budget.
 * @returns The compiled schema; inspect `schema.diagnostics` before relying on it.
 *
 * @example
 * ```ts
 * const schema = compileYangModules(moduleSet);
 * // inspect schema.diagnostics before relying on the schema
 * ```
 *
 * @public
 */
export function compileYangModules(
  moduleSet: YangModuleSet,
  options: YangCompilerOptions = {},
): CompiledYangSchema {
  const diagnostics: CompilerDiagnostic[] = [];
  const { mountPoints, walkMountPoints } = createMountPointIndex();
  const {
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
  } = createCompilerContext({
    moduleSet,
    enabledFeatures: options.enabledFeatures,
    diagnostics,
  });
  validateAllStatements(modules, submodulesFor, report, resolveBuiltinQuietly);

  const { makeNode } = createNodeBuilder({
    modules,
    submodules,
    maxSchemaNodes: options.budget?.maxSchemaNodes,
    enabledFeatures: options.enabledFeatures,
    report,
    resolveQName,
    familyIndexOf,
    findSymbol,
    featureRequirementsEnabled,
    resolveType,
    checkDuplicates,
    metadataOf,
    dataChildren,
    dataKinds: DATA_KINDS,
  });

  const roots = buildRoots(modules, submodulesFor, makeNode);
  checkRootDuplicates(modules, roots, checkDuplicates);

  const {
    qnamePath,
    operationAugments,
    pendingAugmentActions,
    pendingAugmentNotifications,
  } = createAugmentApplier({
    roots,
    modules,
    submodulesFor,
    canonicalModule,
    enabledFeatures: options.enabledFeatures,
    resolveQName,
    featureRequirementsEnabled,
    makeNode,
    normalizeChoiceChildren,
    checkDuplicates,
    report,
    dataKinds: DATA_KINDS,
  });

  const operations: CompiledOperation[] = [];
  const compileOperation = createOperationCompiler({
    operations,
    makeNode,
    recordOperation,
  });
  compileTopLevelOperations(modules, submodulesFor, compileOperation);
  compileNestedAndAugmentOperations(
    roots,
    modules,
    pendingAugmentActions,
    pendingAugmentNotifications,
    compileOperation,
  );
  applyOperationAugments(
    operationAugments,
    operations,
    makeNode,
    checkDuplicates,
    report,
  );
  applyDeviations({
    modules,
    roots,
    operations,
    submodulesFor,
    qnamePath,
    resolveType,
    report,
  });

  const identities = createIdentityCompiler({
    modules,
    submodulesFor,
    enabledFeatures: options.enabledFeatures,
    featureRequirementsEnabled,
    resolveQName,
    canonicalModule,
    report,
  });
  walkMountPoints(roots);
  return {
    roots,
    operations,
    identities,
    diagnostics,
    modules,
    submodules,
    mountPoints,
  };
}

/** Resolve a `module:name` identity reference to the newest pinned revision's id. */
function identityIdFor(
  schema: CompiledYangSchema,
  value: string,
): string | undefined {
  const separator = value.indexOf(":");
  if (separator < 0) {
    return undefined;
  }
  const moduleName = value.slice(0, separator);
  const identityName = value.slice(separator + 1);
  const module = schema.modules
    .filter((candidate) => candidate.argument === moduleName)
    .sort((a, b) => revisionOf(b).localeCompare(revisionOf(a)))[0];
  return module ? `${module.argument}:${identityName}` : undefined;
}

/** BFS over bases from `start`; true when `target` is reached. */
function basesReachTarget(
  byId: Map<string, CompiledIdentity>,
  start: string,
  target: string,
): boolean {
  const visited = new Set<string>();
  const pending = [...(byId.get(start)?.bases ?? [])];
  while (pending.length) {
    const current = pending.pop()!;
    if (current === target) {
      return true;
    }
    if (visited.has(current)) {
      continue;
    }
    visited.add(current);
    pending.push(...(byId.get(current)?.bases ?? []));
  }
  return false;
}

/** Test transitive identity derivation using module-qualified `module:name` identities. */
export function isIdentityDerivedFrom(
  schema: CompiledYangSchema,
  identityRef: string,
  baseRef: string,
): boolean {
  const target = identityIdFor(schema, baseRef);
  const start = identityIdFor(schema, identityRef);
  if (!target || !start || start === target) {
    return false;
  }
  const byId = new Map<string, CompiledIdentity>(
    schema.identities.map((identity) => [
      `${identity.module}:${identity.name}`,
      identity,
    ]),
  );
  return basesReachTarget(byId, start, target);
}
