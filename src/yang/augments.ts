/**
 * Augment collection and application — the augment-application block extracted
 * from `compileYangModules` (ROADMAP audit backlog: one extraction per change).
 * Owns the shared schema-path resolver (`qnamePath`) and the deferral lists
 * (operation augments, pending action/notification compilations); every
 * dependency arrives through `AugmentApplierDeps` — no module-level state, no
 * back-reference to the compiler except the injected helpers.
 */
import type { YangModule, YangStatement } from "./ast.js";
import { childrenOf } from "./parser.js";
import type { FeatureRequirement } from "./feature-eval.js";
import type { CompilerDiagnostic, CompiledSchemaNode } from "./compiler.js";

export interface ScopeLevel {
  statement: YangStatement;
  document: YangModule;
}

export interface WhenOrigin {
  statement: YangStatement;
  holder: string;
}

export interface PendingAugmentOperation {
  module: YangModule;
  statement: YangStatement;
  parentPath: string;
  schemaPath: readonly { module: string; name: string }[];
  source: YangModule;
}

export interface OperationAugment {
  module: YangModule;
  statement: YangStatement;
  target: Array<{ module: YangModule; name: string }>;
  scope: "input" | "output" | "data";
  source: YangModule;
}

export interface AugmentApplierDeps {
  roots: CompiledSchemaNode[];
  modules: readonly YangModule[];
  submodulesFor: (module: YangModule) => YangModule[];
  canonicalModule: (context: YangModule) => YangModule;
  enabledFeatures: ReadonlySet<string> | undefined;
  resolveQName: (
    context: YangModule,
    qname: string,
    modules: readonly YangModule[],
  ) => { module: YangModule; name: string } | undefined;
  featureRequirementsEnabled: (
    requirements: readonly FeatureRequirement[],
  ) => boolean;
  makeNode: (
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
  normalizeChoiceChildren: (
    children: CompiledSchemaNode[],
    parent: CompiledSchemaNode,
  ) => CompiledSchemaNode[];
  checkDuplicates: (
    nodes: readonly CompiledSchemaNode[],
    owner: YangModule,
  ) => void;
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void;
  dataKinds: ReadonlySet<string>;
}

export interface AugmentApplier {
  qnamePath: (
    module: YangModule,
    path: string,
  ) => Array<{ module: YangModule; name: string }> | undefined;
  operationAugments: OperationAugment[];
  pendingAugmentActions: PendingAugmentOperation[];
  pendingAugmentNotifications: PendingAugmentOperation[];
}

export function createAugmentApplier(deps: AugmentApplierDeps): AugmentApplier {
  const {
    roots,
    modules,
    submodulesFor,
    canonicalModule,
    enabledFeatures,
    resolveQName,
    featureRequirementsEnabled,
    makeNode,
    normalizeChoiceChildren,
    checkDuplicates,
    report,
    dataKinds,
  } = deps;

  const qnamePath = (
    module: YangModule,
    path: string,
  ): Array<{ module: YangModule; name: string }> | undefined => {
    const parts = path.split("/").filter(Boolean);
    const resolved = parts.map((part) => resolveQName(module, part, modules));
    return resolved.every(Boolean)
      ? (resolved as Array<{ module: YangModule; name: string }>)
      : undefined;
  };
  const findTarget = (
    path: Array<{ module: YangModule; name: string }>,
  ): CompiledSchemaNode | undefined => {
    let siblings = roots;
    let result: CompiledSchemaNode | undefined;
    for (const part of path) {
      result = siblings.find(
        (node) =>
          node.module === part.module.argument && node.name === part.name,
      );
      if (!result) {
        return undefined;
      }
      siblings = result.children;
    }
    return result;
  };
  const pendingAugmentActions: PendingAugmentOperation[] = [];
  const pendingAugmentNotifications: PendingAugmentOperation[] = [];
  const operationAugments: OperationAugment[] = [];
  const augments = modules.flatMap((module) =>
    [module, ...submodulesFor(module)].flatMap((source) =>
      childrenOf(source, "augment").map((statement) => ({
        module,
        source,
        statement,
      })),
    ),
  );
  const pending = [...augments];
  let madeProgress = true;
  while (pending.length && madeProgress) {
    madeProgress = false;
    for (let index = pending.length - 1; index >= 0; index--) {
      const item = pending[index]!;
      const path = qnamePath(item.source, item.statement.argument ?? "");
      if (!path) {
        report(
          "unresolved-prefix",
          `Cannot resolve augment path '${item.statement.argument ?? ""}'`,
          item.module,
          item.statement,
        );
        pending.splice(index, 1);
        continue;
      }
      const target = findTarget(path);
      if (!target) {
        const last = path[path.length - 1];
        const notificationTarget =
          path.length === 1 &&
          path[0] &&
          [
            ...modules.flatMap((module) => [module, ...submodulesFor(module)]),
          ].some(
            (source) =>
              childrenOf(source, "notification").some(
                (notification) => notification.argument === last?.name,
              ) && canonicalModule(source).argument === last?.module.argument,
          );
        if (
          last &&
          (last.name === "input" ||
            last.name === "output" ||
            notificationTarget)
        ) {
          operationAugments.push({
            module: item.module,
            statement: item.statement,
            target: path,
            scope:
              last.name === "input" || last.name === "output"
                ? last.name
                : "data",
            source: item.source,
          });
          pending.splice(index, 1);
          madeProgress = true;
        }
        continue;
      }
      const augmentWhen = childrenOf(item.statement, "when").map((item2) => ({
        statement: item2,
        holder: target.path,
      }));
      const augmentFeatures = childrenOf(item.statement, "if-feature").map(
        (feature) => ({
          module: item.module.argument,
          expression: feature.argument ?? "",
          source: feature,
        }),
      );
      if (enabledFeatures && !featureRequirementsEnabled(augmentFeatures)) {
        pending.splice(index, 1);
        madeProgress = true;
        continue;
      }
      if (!["container", "list", "choice", "case"].includes(target.kind)) {
        report(
          "invalid-augment-target",
          `Node '${target.path}' of kind '${target.kind}' cannot be augmented`,
          item.module,
          item.statement,
        );
        pending.splice(index, 1);
        madeProgress = true;
        continue;
      }
      const isAllowedAugmentChild = (keyword: string): boolean => {
        if (target.kind === "choice") {
          return [
            "case",
            "anydata",
            "anyxml",
            "choice",
            "container",
            "leaf",
            "leaf-list",
            "list",
            "uses",
          ].includes(keyword);
        }
        if (target.kind === "container" || target.kind === "list") {
          return [
            "action",
            "notification",
            "choice",
            "container",
            "leaf",
            "leaf-list",
            "list",
            "uses",
          ].includes(keyword);
        }
        return [
          "choice",
          "container",
          "leaf",
          "leaf-list",
          "list",
          "uses",
        ].includes(keyword);
      };
      const augmentChildren = item.statement.children.filter((child) => {
        if (isAllowedAugmentChild(child.keyword)) {
          return true;
        }
        if (
          dataKinds.has(child.keyword) ||
          child.keyword === "uses" ||
          child.keyword === "action" ||
          child.keyword === "notification"
        ) {
          report(
            "invalid-augment-child",
            `Statement '${child.keyword}' cannot be added to a '${target.kind}' node`,
            item.module,
            child,
          );
        }
        return false;
      });
      const additions = normalizeChoiceChildren(
        augmentChildren.flatMap((child) =>
          makeNode(
            child,
            item.module,
            target.path,
            target.config,
            [],
            augmentWhen,
            augmentFeatures,
            item.module,
            item.source,
          ),
        ),
        target,
      );
      if (target.kind === "container" || target.kind === "list") {
        for (const action of childrenOf(item.statement, "action")) {
          pendingAugmentActions.push({
            module: item.module,
            statement: action,
            parentPath: target.path,
            schemaPath: path.map((part) => ({
              module: part.module.argument,
              name: part.name,
            })),
            source: item.source,
          });
        }
        for (const notification of childrenOf(item.statement, "notification")) {
          pendingAugmentNotifications.push({
            module: item.module,
            statement: notification,
            parentPath: target.path,
            schemaPath: path.map((part) => ({
              module: part.module.argument,
              name: part.name,
            })),
            source: item.source,
          });
        }
      }
      for (const addition of additions) {
        if (
          target.children.some(
            (child) =>
              child.module === addition.module && child.name === addition.name,
          )
        ) {
          report(
            "augment-conflict",
            `Augment adds duplicate node '${addition.name}' at '${target.path}'`,
            item.module,
            addition.source,
          );
        } else {
          target.children.push(addition);
        }
      }
      checkDuplicates(target.children, item.module);
      pending.splice(index, 1);
      madeProgress = true;
    }
  }
  for (const item of pending) {
    report(
      "unresolved-augment",
      `Augment target '${item.statement.argument ?? ""}' was not found`,
      item.module,
      item.statement,
    );
  }

  return {
    qnamePath,
    operationAugments,
    pendingAugmentActions,
    pendingAugmentNotifications,
  };
}
