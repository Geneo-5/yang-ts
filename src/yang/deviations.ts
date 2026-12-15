/**
 * Deviation application — the deviation-application cluster extracted from
 * `compileYangModules` (ROADMAP audit backlog: one extraction per change).
 * Owns the RFC 7950 §7.20.3 target locators (data nodes and operation
 * parameter nodes), the deviable-property jail, config refresh and the
 * deviation loop itself; every dependency arrives through `DeviationDeps` —
 * no module-level state, no back-reference to the compiler except the
 * injected helpers.
 */
import { childrenOf } from "./parser.js";
import type { YangModule, YangStatement } from "./ast.js";
import type { ScopeLevel } from "./augments.js";
import type {
  CompilerDiagnostic,
  CompiledOperation,
  CompiledSchemaNode,
} from "./compiler.js";

export interface DeviationDeps {
  modules: readonly YangModule[];
  roots: CompiledSchemaNode[];
  operations: readonly CompiledOperation[];
  submodulesFor: (module: YangModule) => YangModule[];
  qnamePath: (
    module: YangModule,
    path: string,
  ) => Array<{ module: YangModule; name: string }> | undefined;
  resolveType: (
    owner: YangModule,
    type: YangStatement,
    stack?: readonly string[],
    scope?: readonly ScopeLevel[],
  ) => { name?: string; chain: YangStatement[]; chainModules: string[] };
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void;
}

const DEVIABLE_PROPERTIES = new Set([
  "config",
  "default",
  "mandatory",
  "max-elements",
  "min-elements",
  "must",
  "type",
  "unique",
  "units",
]);

function repeatableProperty(
  node: CompiledSchemaNode,
  property: string,
): boolean {
  return (
    property === "must" ||
    property === "unique" ||
    (property === "default" && node.kind === "leaf-list")
  );
}

function walkSchemaSegments(
  siblings: CompiledSchemaNode[],
  path: readonly { module: YangModule; name: string }[],
):
  | { siblings: CompiledSchemaNode[]; index: number; node: CompiledSchemaNode }
  | undefined {
  for (let partIndex = 0; partIndex < path.length; partIndex++) {
    const part = path[partIndex]!;
    const index = siblings.findIndex(
      (node) => node.module === part.module.argument && node.name === part.name,
    );
    if (index < 0) {
      return undefined;
    }
    const node = siblings[index]!;
    if (partIndex === path.length - 1) {
      return { siblings, index, node };
    }
    siblings = node.children;
  }
  return undefined;
}

function locateTarget(
  roots: CompiledSchemaNode[],
  path: Array<{ module: YangModule; name: string }>,
) {
  return walkSchemaSegments(roots, path);
}

function locateOperationTarget(
  roots: CompiledSchemaNode[],
  operations: readonly CompiledOperation[],
  path: Array<{ module: YangModule; name: string }>,
) {
  // The operation node may sit behind data-node ancestors (actions), so the
  // longest schema-path prefix of the target addresses the operation.
  for (let split = path.length; split >= 1; split--) {
    const operation = operations.find(
      (candidate) =>
        candidate.schemaPath.length === split &&
        candidate.schemaPath.every(
          (part, index) =>
            part.module === path[index]!.module.argument &&
            part.name === path[index]!.name,
        ),
    );
    if (!operation) {
      continue;
    }
    const parameterPath = path.slice(split);
    if (operation.kind === "notification") {
      if (!parameterPath.length) {
        continue;
      }
      return walkSchemaSegments(operation.data, parameterPath);
    }
    if (
      parameterPath[0]?.name !== "input" &&
      parameterPath[0]?.name !== "output"
    ) {
      continue;
    }
    return walkSchemaSegments(
      operation[parameterPath[0].name],
      parameterPath.slice(1),
    );
  }
  return undefined;
}

function refreshConfig(
  node: CompiledSchemaNode,
  inheritedConfig: boolean,
): void {
  const ownConfig = node.properties.config?.[0]?.argument;
  node.config =
    ownConfig === "true"
      ? true
      : ownConfig === "false"
        ? false
        : inheritedConfig;
  node.children.forEach((child) => refreshConfig(child, node.config));
}

function applyDeviateProperty(
  action: string,
  property: YangStatement,
  deviate: YangStatement,
  node: CompiledSchemaNode,
  module: YangModule,
  report: DeviationDeps["report"],
): void {
  if (!DEVIABLE_PROPERTIES.has(property.keyword)) {
    report(
      "invalid-deviation",
      `Property '${property.keyword}' cannot be changed by a deviation`,
      module,
      property,
    );
    return;
  }
  const current = node.properties[property.keyword] ?? [];
  if (action === "add") {
    if (!repeatableProperty(node, property.keyword) && current.length > 0) {
      report(
        "invalid-deviation",
        `Cannot add '${property.keyword}': the property already exists`,
        module,
        property,
      );
      return;
    }
    node.properties[property.keyword] = [...current, property];
    return;
  }
  if (action === "replace") {
    if (current.length === 0) {
      report(
        "invalid-deviation",
        `Cannot replace '${property.keyword}': the property does not exist`,
        module,
        property,
      );
      return;
    }
    node.properties[property.keyword] = [
      ...deviate.children.filter((child) => child.keyword === property.keyword),
    ];
    return;
  }
  const match = current.findIndex(
    (existing) => existing.argument === property.argument,
  );
  if (match < 0) {
    report(
      "invalid-deviation",
      `Cannot delete '${property.keyword} ${property.argument ?? ""}': no matching property exists`,
      module,
      property,
    );
    return;
  }
  node.properties[property.keyword] = current.filter(
    (_, currentIndex) => currentIndex !== match,
  );
}

/** Returns true when the target was removed by a `not-supported` deviate. */
function applyDeviate(
  action: string | undefined,
  deviate: YangStatement,
  node: CompiledSchemaNode,
  siblings: CompiledSchemaNode[],
  index: number,
  module: YangModule,
  report: DeviationDeps["report"],
): boolean {
  if (action === "not-supported") {
    siblings.splice(index, 1);
    return true;
  }
  if (action !== "add" && action !== "replace" && action !== "delete") {
    report(
      "invalid-deviation",
      `Unknown deviate operation '${action ?? ""}'`,
      module,
      deviate,
    );
    return false;
  }
  for (const property of deviate.children) {
    applyDeviateProperty(action, property, deviate, node, module, report);
  }
  return false;
}

function refreshReplacementType(
  node: CompiledSchemaNode,
  module: YangModule,
  resolveType: DeviationDeps["resolveType"],
  report: DeviationDeps["report"],
): void {
  node.must = node.properties.must ?? [];
  const replacementType = node.properties.type?.[0];
  if (!replacementType) {
    return;
  }
  node.type = replacementType;
  const resolved = resolveType(module, replacementType);
  if (!resolved.name) {
    report(
      "invalid-deviation",
      `Replacement type '${replacementType.argument ?? ""}' could not be resolved`,
      module,
      replacementType,
    );
    return;
  }
  node.resolvedType = resolved.name;
  node.typedefChain = resolved.chain;
  node.typedefChainModules = resolved.chainModules;
}

interface DeviationContext {
  module: YangModule;
  source: YangModule;
  statement: YangStatement;
  roots: CompiledSchemaNode[];
  operations: readonly CompiledOperation[];
  qnamePath: DeviationDeps["qnamePath"];
  resolveType: DeviationDeps["resolveType"];
  report: DeviationDeps["report"];
}

function resolveDeviationLocation(
  roots: CompiledSchemaNode[],
  operations: readonly CompiledOperation[],
  source: YangModule,
  statement: YangStatement,
  qnamePath: DeviationDeps["qnamePath"],
) {
  const path = qnamePath(source, statement.argument ?? "");
  const targetLocation = path ? locateTarget(roots, path) : undefined;
  const operationLocation =
    !targetLocation && path
      ? locateOperationTarget(roots, operations, path)
      : undefined;
  return targetLocation ?? operationLocation;
}

function applyDeviates(
  statement: YangStatement,
  node: CompiledSchemaNode,
  siblings: CompiledSchemaNode[],
  index: number,
  module: YangModule,
  report: DeviationDeps["report"],
): boolean {
  for (const deviate of childrenOf(statement, "deviate")) {
    if (
      applyDeviate(
        deviate.argument,
        deviate,
        node,
        siblings,
        index,
        module,
        report,
      )
    ) {
      return true;
    }
  }
  return false;
}

function processDeviation(context: DeviationContext): void {
  const {
    module,
    source,
    statement,
    roots,
    operations,
    qnamePath,
    resolveType,
    report,
  } = context;
  const location = resolveDeviationLocation(
    roots,
    operations,
    source,
    statement,
    qnamePath,
  );
  if (!location) {
    report(
      "unresolved-deviation",
      `Deviation target '${statement.argument ?? ""}' was not found`,
      module,
      statement,
    );
    return;
  }
  const { siblings, index, node } = location;
  node.deviations.push(statement);
  if (applyDeviates(statement, node, siblings, index, module, report)) {
    return;
  }
  refreshReplacementType(node, module, resolveType, report);
}

export function applyDeviations(deps: DeviationDeps): void {
  const {
    modules,
    roots,
    operations,
    submodulesFor,
    qnamePath,
    resolveType,
    report,
  } = deps;

  // RFC 7950 section 7.20.3: deviations may target operation parameter nodes
  // (`/rpc/input/param`, nested `/cont/act/input/param`, notification data).
  const deviationSources = modules.flatMap((module) =>
    [module, ...submodulesFor(module)].flatMap((source) =>
      childrenOf(source, "deviation").map((statement) => ({
        module,
        source,
        statement,
      })),
    ),
  );
  for (const { module, source, statement } of deviationSources) {
    processDeviation({
      module,
      source,
      statement,
      roots,
      operations,
      qnamePath,
      resolveType,
      report,
    });
  }
  roots.forEach((node) => refreshConfig(node, true));
}
