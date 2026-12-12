/**
 * Schema-node builder extracted from `compileYangModules` (ROADMAP audit
 * backlog: one extraction per change). Owns the recursive `makeNode` — the
 * uses/refine/augment expansion, the non-uses data-node assembly and the
 * list-key / choice-duplicate jails — plus the enum/bit disabled-value jail
 * and the choice shorthand normalizer; every dependency arrives through
 * `NodeBuilderDeps` — no module-level state, no back-reference to the
 * compiler except the injected helpers. Budget state (`expandedNodes` /
 * `nodeBudgetExceeded`) lives inside the factory: it is read and written only
 * by `makeNode`.
 */
import { childOf, childrenOf } from "./parser.js";
import { containsMountPoint } from "./shape-validation.js";
import type { YangModule, YangStatement } from "./ast.js";
import type { FeatureRequirement } from "./feature-eval.js";
import type { FamilyIndex, ScopeLevel, SymbolEntry } from "./family-index.js";
import type {
  CompilerDiagnostic,
  CompiledSchemaNode,
  SchemaNodeKind,
} from "./compiler.js";

/** A `when` statement and the schema path of the node it constrains (RFC 7950 §7.21.5 context). */
export interface WhenOrigin {
  statement: YangStatement;
  holder: string;
}

export interface NodeBuilderDeps {
  modules: readonly YangModule[];
  submodules: readonly YangModule[];
  /** Resource budget for hostile grouping trees; expansion stops dead past the ceiling. */
  maxSchemaNodes: number | undefined;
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
  familyIndexOf: (module: YangModule) => FamilyIndex;
  findSymbol: (
    kind: "typedef" | "grouping",
    scope: readonly ScopeLevel[],
    module: YangModule,
    name: string,
  ) => SymbolEntry | undefined;
  featureRequirementsEnabled: (
    requirements: readonly FeatureRequirement[],
  ) => boolean;
  resolveType: (
    owner: YangModule,
    type: YangStatement,
    stack?: readonly string[],
    scope?: readonly ScopeLevel[],
  ) => { name?: string; chain: YangStatement[]; chainModules: string[] };
  checkDuplicates: (
    nodes: readonly CompiledSchemaNode[],
    owner: YangModule,
  ) => void;
  metadataOf: (
    statement: YangStatement,
  ) => Record<string, YangStatement[]> | undefined;
  dataChildren: (node: YangStatement) => YangStatement[];
  dataKinds: ReadonlySet<SchemaNodeKind>;
}

export interface NodeBuilder {
  makeNode: (
    statement: YangStatement,
    owner: YangModule,
    parentPath: string,
    inheritedConfig: boolean,
    groupingStack?: readonly ScopeLevel[],
    inheritedWhen?: readonly WhenOrigin[],
    inheritedFeatures?: readonly {
      module: string;
      expression: string;
      source: YangStatement;
    }[],
    instantiatingModule?: YangModule,
    sourceModule?: YangModule,
  ) => CompiledSchemaNode[];
}

// RFC 7950 section 7.9.2: shorthand children of a choice still have a
// case node in the schema tree. Keep it explicit in the IR so schema paths,
// augments and UI consumers all see the same effective tree.
/** RFC 7950 §7.13.2: which properties each node kind may take via a refine. */
const REFINEMENT_ALLOWED: Record<string, ReadonlySet<string>> = {
  // RFC 7950 §7.13.2: a refine may change a leaf's mandatory statement.
  leaf: new Set([
    "default",
    "description",
    "reference",
    "config",
    "mandatory",
    "must",
    "if-feature",
  ]),
  "leaf-list": new Set([
    "default",
    "description",
    "reference",
    "config",
    "min-elements",
    "max-elements",
    "must",
    "if-feature",
  ]),
  list: new Set([
    "description",
    "reference",
    "config",
    "min-elements",
    "max-elements",
    "must",
    "if-feature",
  ]),
  container: new Set([
    "description",
    "reference",
    "config",
    "presence",
    "must",
    "if-feature",
  ]),
  choice: new Set([
    "default",
    "description",
    "reference",
    "config",
    "mandatory",
    "if-feature",
  ]),
  case: new Set(["description", "reference", "if-feature"]),
  anydata: new Set([
    "description",
    "reference",
    "config",
    "mandatory",
    "must",
    "if-feature",
  ]),
  anyxml: new Set([
    "description",
    "reference",
    "config",
    "mandatory",
    "must",
    "if-feature",
  ]),
};

export function normalizeChoiceChildren(
  children: CompiledSchemaNode[],
  parent: CompiledSchemaNode,
): CompiledSchemaNode[] {
  if (parent.kind !== "choice") {
    return children;
  }
  return children.map((child) => {
    if (child.kind === "case") {
      return child;
    }
    const path = `${parent.path}/${child.name}`;
    const rebase = (
      node: CompiledSchemaNode,
      oldPrefix: string,
      newPrefix: string,
    ): void => {
      node.path = `${newPrefix}${node.path.slice(oldPrefix.length)}`;
      for (const descendant of node.children) {
        rebase(descendant, oldPrefix, newPrefix);
      }
    };
    rebase(child, child.path, `${path}/${child.name}`);
    return {
      kind: "case",
      name: child.name,
      module: child.module,
      namespace: child.namespace,
      declaredIn: child.declaredIn,
      path,
      config: child.config,
      keys: [],
      typedefChain: [],
      typedefChainModules: [],
      must: [],
      whenConstraints: [],
      whenHolders: [],
      ifFeatures: [],
      featureRequirements: [],
      properties: {},
      deviations: [],
      source: child.source,
      children: [child],
    };
  });
}

export function createNodeBuilder(deps: NodeBuilderDeps): NodeBuilder {
  const {
    modules,
    submodules,
    maxSchemaNodes,
    enabledFeatures,
    report,
    resolveQName,
    familyIndexOf,
    findSymbol,
    featureRequirementsEnabled,
    resolveType,
    checkDuplicates,
    metadataOf,
    dataChildren,
    dataKinds,
  } = deps;
  // Resource budget for hostile grouping trees: every node makeNode produces
  // counts; past the ceiling expansion stops dead, so a `uses` fan-out cannot
  // grow the tree unbounded.
  let expandedNodes = 0;
  let nodeBudgetExceeded = false;

  /**
   * Names of enum/bit values whose own `if-feature` evaluates false (RFC 7950
   * §9.6.4/§9.7.4). The value's document is the layer that declares it: the
   * node's own type belongs to `declaring`, typedef layers to their entry in
   * `chainModules`.
   */
  const featureDisabledValuesOf = (
    declaring: YangModule,
    typeStatement: YangStatement | undefined,
    resolvedType: {
      name?: string;
      chain: readonly YangStatement[];
      chainModules?: readonly string[];
    },
  ): string[] => {
    const documentOfName = (name: string): YangModule =>
      modules.find((module) => module.argument === name) ??
      submodules.find((submodule) => submodule.argument === name) ??
      declaring;
    const layers: {
      statement: YangStatement | undefined;
      document: YangModule;
    }[] = [
      { statement: typeStatement, document: declaring },
      ...resolvedType.chain.map((typedef, index) => ({
        statement: childOf(typedef, "type"),
        document: documentOfName(
          resolvedType.chainModules?.[index] ?? declaring.argument ?? "",
        ),
      })),
    ];
    const kind = resolvedType.name === "enumeration" ? "enum" : "bit";
    let baseIndex = -1;
    for (let index = layers.length - 1; index >= 0; index--) {
      if (layers[index]!.statement?.argument === resolvedType.name) {
        baseIndex = index;
        break;
      }
    }
    if (baseIndex < 0) {
      return [];
    }
    const disabled: string[] = [];
    for (const value of childrenOf(layers[baseIndex]!.statement!, kind)) {
      const requirements = childrenOf(value, "if-feature").map((feature) => ({
        module: layers[baseIndex]!.document.argument ?? "",
        expression: feature.argument ?? "",
        source: feature,
      }));
      if (requirements.length && !featureRequirementsEnabled(requirements)) {
        disabled.push(value.argument ?? "");
      }
    }
    return disabled;
  };
  const exceedsBudget = (
    statement: YangStatement,
    owner: YangModule,
  ): boolean => {
    if (
      maxSchemaNodes !== undefined &&
      expandedNodes > maxSchemaNodes &&
      !nodeBudgetExceeded
    ) {
      nodeBudgetExceeded = true;
      report(
        "budget-exceeded",
        `Schema node budget ${maxSchemaNodes} exceeded while expanding '${statement.keyword}${statement.argument ? ` ${statement.argument}` : ""}'`,
        owner,
        statement,
      );
    }
    return nodeBudgetExceeded;
  };

  const resolveConfig = (
    statement: YangStatement,
    inheritedConfig: boolean,
  ): boolean => {
    const configStatement = childOf(statement, "config")?.argument;
    if (configStatement === "false") {
      return false;
    }
    if (configStatement === "true") {
      return true;
    }
    return inheritedConfig;
  };

  const recordGatedValues = (
    node: CompiledSchemaNode,
    resolvedType:
      | {
          name?: string;
          chain: readonly YangStatement[];
          chainModules?: readonly string[];
        }
      | undefined,
    typeStatement: YangStatement | undefined,
    sourceModule: YangModule,
  ): void => {
    if (
      !resolvedType ||
      (resolvedType.name !== "enumeration" && resolvedType.name !== "bits")
    ) {
      return;
    }
    const gated = featureDisabledValuesOf(
      sourceModule,
      typeStatement,
      resolvedType,
    );
    if (gated.length) {
      node.featureDisabledValues = gated;
    }
  };

  const checkListKeys = (
    node: CompiledSchemaNode,
    keys: string[],
    statement: YangStatement,
    owner: YangModule,
    instantiatingModule: YangModule,
    path: string,
  ): void => {
    if (node.kind !== "list") {
      return;
    }
    for (const key of keys) {
      const resolvedKey = resolveQName(instantiatingModule, key, modules);
      const keyLeaf =
        resolvedKey &&
        node.children.find(
          (child) =>
            child.kind === "leaf" &&
            child.name === resolvedKey.name &&
            child.module === resolvedKey.module.argument,
        );
      if (!keyLeaf) {
        report(
          "invalid-key",
          `List key '${key}' is not a direct leaf of '${path}'`,
          owner,
          statement,
        );
      } else if (keyLeaf.config !== node.config) {
        report(
          "invalid-key",
          `List key '${key}' must have the same config value as its list`,
          owner,
          keyLeaf.source,
        );
      }
    }
  };

  // RFC 7950 §7.9: data nodes of different cases of the same choice must
  // have distinct names — the per-node duplicate check above runs per case
  // and never compares case siblings.
  const checkChoiceDuplicates = (
    node: CompiledSchemaNode,
    owner: YangModule,
  ): void => {
    if (node.kind !== "choice") {
      return;
    }
    const memberSeen = new Map<string, YangStatement>();
    for (const caseNode of node.children) {
      for (const member of caseNode.kind === "case"
        ? caseNode.children
        : [caseNode]) {
        const memberKey = `${member.module}:${member.name}`;
        if (memberSeen.has(memberKey)) {
          report(
            "duplicate-node",
            `Node '${member.name}' is declared in more than one case of choice '${node.name}'`,
            owner,
            member.source,
          );
        } else {
          memberSeen.set(memberKey, member.source);
        }
      }
    }
  };

  // Grouping references resolve with the RFC 7950 §6.2.1 scope of the
  // statement itself: unqualified names look through the enclosing
  // grouping levels first, then the module family's top level; qualified
  // names address the family (groupings are never imported).
  const resolveGroupingEntry = (
    rawName: string,
    sourceModule: YangModule,
    groupingStack: readonly ScopeLevel[],
  ) => {
    if (!rawName.includes(":")) {
      return findSymbol("grouping", groupingStack, sourceModule, rawName);
    }
    const resolved = resolveQName(sourceModule, rawName, modules);
    return resolved
      ? familyIndexOf(resolved.module).groupings.get(resolved.name)
      : undefined;
  };

  // RFC 8528 §3.1: a YANG 1 module must not reach a mount-point, neither
  // explicitly nor via uses. Reports and returns true when the grouping must
  // be rejected.
  const rejectsMountPointGrouping = (
    owner: YangModule,
    entry: { statement: YangStatement },
    rawName: string,
    statement: YangStatement,
  ): boolean => {
    const ownerYangVersion = childOf(owner, "yang-version")?.argument;
    if (ownerYangVersion === undefined || ownerYangVersion === "1") {
      if (containsMountPoint(entry.statement)) {
        report(
          "invalid-schema-mount",
          `Grouping '${rawName}' contains a mount-point, which is not allowed in a YANG version 1 module`,
          owner,
          statement,
        );
        return true;
      }
    }
    return false;
  };

  const expandUses = (
    statement: YangStatement,
    owner: YangModule,
    parentPath: string,
    inheritedConfig: boolean,
    groupingStack: readonly ScopeLevel[],
    inheritedWhen: readonly WhenOrigin[],
    inheritedFeatures: readonly FeatureRequirement[],
    instantiatingModule: YangModule,
    sourceModule: YangModule,
  ): CompiledSchemaNode[] => {
    const rawName = statement.argument ?? "";
    const entry = resolveGroupingEntry(rawName, sourceModule, groupingStack);
    if (!entry) {
      report(
        "unresolved-grouping",
        `Grouping '${rawName}' was not found`,
        owner,
        statement,
      );
      return [];
    }
    if (rejectsMountPointGrouping(owner, entry, rawName, statement)) {
      return [];
    }
    if (groupingStack.some((level) => level.statement === entry.statement)) {
      report(
        "uses-cycle",
        `Grouping uses cycle: ${[...groupingStack.map((level) => level.statement.argument ?? ""), rawName].join(" -> ")}`,
        owner,
        statement,
      );
      return [];
    }
    const childScope = [
      ...entry.scope,
      { statement: entry.statement, document: entry.document },
    ];
    const features = [
      ...inheritedFeatures,
      ...childrenOf(statement, "if-feature").map((item) => ({
        module: owner.argument,
        expression: item.argument ?? "",
        source: item,
      })),
    ];
    if (enabledFeatures && !featureRequirementsEnabled(features)) {
      return [];
    }
    const when = [
      ...inheritedWhen,
      ...childrenOf(statement, "when").map((item) => ({
        statement: item,
        holder: parentPath,
      })),
    ];
    const expanded = dataChildren(entry.statement).flatMap((child) =>
      makeNode(
        child,
        entry.document,
        parentPath,
        inheritedConfig,
        childScope,
        when,
        features,
        instantiatingModule,
        entry.document,
      ),
    );
    const findRelative = (
      nodes: CompiledSchemaNode[],
      names: string[],
    ): CompiledSchemaNode | undefined => {
      let siblings = nodes;
      let found: CompiledSchemaNode | undefined;
      for (const name of names) {
        // RFC 7950 sections 7.13.2/7.17: refine and uses-augment targets are
        // (descendant) schema node identifiers whose prefixes resolve in this
        // document; the resolved module either instantiates the grouping (its
        // namespace owns the nodes) or defines it.
        const resolved = resolveQName(sourceModule, name, modules);
        const local = resolved ? resolved.name : name;
        found = siblings.find(
          (node) =>
            node.name === local &&
            (!resolved ||
              resolved.module.argument === owner.argument ||
              resolved.module.argument === entry.document.argument ||
              node.namespace ===
                childOf(resolved.module, "namespace")?.argument),
        );
        if (!found) {
          return undefined;
        }
        siblings = found.children;
      }
      return found;
    };
    const applyRefineProperty = (
      target: CompiledSchemaNode,
      property: YangStatement,
      owner: YangModule,
    ): void => {
      const allowed = REFINEMENT_ALLOWED[target.kind];
      if (!allowed?.has(property.keyword)) {
        report(
          "invalid-refine",
          `Property '${property.keyword}' cannot refine a '${target.kind}' node`,
          owner,
          property,
        );
        return;
      }
      if (property.keyword === "must" || property.keyword === "if-feature") {
        target.properties[property.keyword] = [
          ...(target.properties[property.keyword] ?? []),
          property,
        ];
      } else {
        target.properties[property.keyword] = [property];
      }
    };
    const refreshLeafListDefault = (
      target: CompiledSchemaNode,
      refine: YangStatement,
    ): void => {
      if (
        target.kind === "leaf-list" &&
        refine.children.some((property) => property.keyword === "default")
      ) {
        target.properties.default = refine.children.filter(
          (property) => property.keyword === "default",
        );
      }
    };
    const mergeRefinedFeatures = (
      target: CompiledSchemaNode,
      owner: YangModule,
    ): void => {
      target.must = target.properties.must ?? [];
      const refinedFeatures = (target.properties["if-feature"] ?? []).map(
        (feature) => ({
          module: owner.argument,
          expression: feature.argument ?? "",
          source: feature,
        }),
      );
      target.featureRequirements = [
        ...target.featureRequirements,
        ...refinedFeatures.map(({ module, expression }) => ({
          module,
          expression,
        })),
      ];
      target.ifFeatures = [
        ...target.ifFeatures,
        ...refinedFeatures.map((feature) => feature.expression),
      ];
    };
    const applyRefines = (expanded: CompiledSchemaNode[]): void => {
      for (const refine of childrenOf(statement, "refine")) {
        const target = findRelative(
          expanded,
          (refine.argument ?? "").split("/").filter(Boolean),
        );
        if (!target) {
          report(
            "unresolved-refine",
            `Refine target '${refine.argument ?? ""}' was not found in grouping '${entry.statement.argument ?? ""}'`,
            owner,
            refine,
          );
          continue;
        }
        for (const property of refine.children) {
          applyRefineProperty(target, property, owner);
        }
        refreshLeafListDefault(target, refine);
        mergeRefinedFeatures(target, owner);
      }
    };
    const augmentContext = (
      augment: YangStatement,
      target: CompiledSchemaNode,
      when: readonly WhenOrigin[],
      features: readonly FeatureRequirement[],
      owner: YangModule,
    ) => ({
      augmentWhen: [
        ...when,
        ...childrenOf(augment, "when").map((item) => ({
          statement: item,
          holder: target.path,
        })),
      ],
      augmentFeatures: [
        ...features,
        ...childrenOf(augment, "if-feature").map((feature) => ({
          module: owner.argument,
          expression: feature.argument ?? "",
          source: feature,
        })),
      ],
    });
    const pushAugmentAddition = (
      target: CompiledSchemaNode,
      addition: CompiledSchemaNode,
      owner: YangModule,
    ): void => {
      if (
        target.children.some(
          (child) =>
            child.module === addition.module && child.name === addition.name,
        )
      ) {
        report(
          "augment-conflict",
          `Augment adds duplicate node '${addition.name}' at '${target.path}'`,
          owner,
          addition.source,
        );
      } else {
        target.children.push(addition);
      }
    };
    const applyAugments = (expanded: CompiledSchemaNode[]): void => {
      // RFC 7950 §7.17: an augment inside uses adds nodes to a target inside
      // the expanded grouping (target relative to the grouping instance);
      // the uses' when/if-feature apply to the additions as well.
      for (const augment of childrenOf(statement, "augment")) {
        const target = findRelative(
          expanded,
          (augment.argument ?? "").split("/").filter(Boolean),
        );
        if (!target) {
          report(
            "unresolved-augment",
            `Augment target '${augment.argument ?? ""}' was not found in grouping '${entry.statement.argument ?? ""}'`,
            owner,
            augment,
          );
          continue;
        }
        if (!["container", "list", "choice", "case"].includes(target.kind)) {
          report(
            "invalid-augment-target",
            `Node '${target.path}' of kind '${target.kind}' cannot be augmented`,
            owner,
            augment,
          );
          continue;
        }
        const { augmentWhen, augmentFeatures } = augmentContext(
          augment,
          target,
          when,
          features,
          owner,
        );
        if (enabledFeatures && !featureRequirementsEnabled(augmentFeatures)) {
          continue;
        }
        const additions = normalizeChoiceChildren(
          augment.children
            .filter(
              (child) =>
                dataKinds.has(child.keyword as SchemaNodeKind) ||
                child.keyword === "uses" ||
                child.keyword === "action" ||
                child.keyword === "notification",
            )
            .flatMap((child) =>
              makeNode(
                child,
                instantiatingModule,
                target.path,
                target.config,
                childScope,
                augmentWhen,
                augmentFeatures,
                instantiatingModule,
                sourceModule,
              ),
            ),
          target,
        );
        for (const addition of additions) {
          pushAugmentAddition(target, addition, owner);
        }
        checkDuplicates(target.children, owner);
      }
    };
    const keepEnabledFeatures = (
      nodes: CompiledSchemaNode[],
    ): CompiledSchemaNode[] =>
      nodes.flatMap((node) => {
        const requirements = node.featureRequirements.map((requirement) => ({
          ...requirement,
          source: node.source,
        }));
        if (enabledFeatures && !featureRequirementsEnabled(requirements)) {
          return [];
        }
        node.children = keepEnabledFeatures(node.children);
        return [node];
      });
    applyRefines(expanded);
    applyAugments(expanded);
    return keepEnabledFeatures(expanded);
  };

  const featureRequirementsOf = (
    statement: YangStatement,
    owner: YangModule,
    inheritedFeatures: readonly FeatureRequirement[],
  ): FeatureRequirement[] => [
    ...inheritedFeatures,
    ...childrenOf(statement, "if-feature").map((item) => ({
      module: owner.argument,
      expression: item.argument ?? "",
      source: item,
    })),
  ];

  const whenOriginsOf = (
    statement: YangStatement,
    inheritedWhen: readonly WhenOrigin[],
    holder: string,
  ): WhenOrigin[] => [
    ...inheritedWhen,
    ...childrenOf(statement, "when").map((item) => ({
      statement: item,
      holder,
    })),
  ];

  const propertiesOf = (
    statement: YangStatement,
  ): Record<string, YangStatement[]> =>
    statement.children.reduce<Record<string, YangStatement[]>>(
      (properties, child) => {
        if (
          dataKinds.has(child.keyword as SchemaNodeKind) ||
          child.keyword === "uses"
        ) {
          return properties;
        }
        (properties[child.keyword] ??= []).push(child);
        return properties;
      },
      {},
    );

  // RFC 7950 §6.2.1: definitions declared inside this data node are visible
  // only to it and its descendants, so the node itself becomes a scope level
  // for its children (innermost levels are searched first and shadow outer
  // and top-level ones).
  const scopeStackFor = (
    kind: SchemaNodeKind,
    groupingStack: readonly ScopeLevel[],
    statement: YangStatement,
    sourceModule: YangModule,
  ): readonly ScopeLevel[] => {
    const kindScopesSymbols = [
      "container",
      "list",
      "grouping",
      "rpc",
      "action",
      "notification",
      "input",
      "output",
    ];
    return kindScopesSymbols.includes(kind)
      ? [...groupingStack, { statement, document: sourceModule }]
      : groupingStack;
  };

  const optionalNodeFields = (
    statement: YangStatement,
    typeStatement: YangStatement | undefined,
    resolvedType: { name?: string } | undefined,
    metadata: Record<string, YangStatement[]> | undefined,
  ) => ({
    ...(typeStatement ? { type: typeStatement } : {}),
    ...(resolvedType?.name ? { resolvedType: resolvedType.name } : {}),
    ...(metadata ? { metadata } : {}),
    ...(childOf(statement, "mount-point")
      ? { mountPoint: childOf(statement, "mount-point")! }
      : {}),
  });

  const assembleNode = (parts: {
    kind: SchemaNodeKind;
    name: string;
    statement: YangStatement;
    instantiatingModule: YangModule;
    sourceModule: YangModule;
    path: string;
    config: boolean;
    keys: string[];
    typeStatement: YangStatement | undefined;
    resolvedType:
      | { name?: string; chain: YangStatement[]; chainModules: string[] }
      | undefined;
    nodeWhen: readonly WhenOrigin[];
    nodeFeatureRequirements: readonly FeatureRequirement[];
  }): CompiledSchemaNode => {
    const {
      kind,
      name,
      statement,
      instantiatingModule,
      sourceModule,
      path,
      config,
      keys,
      typeStatement,
      resolvedType,
      nodeWhen,
      nodeFeatureRequirements,
    } = parts;
    const metadata = metadataOf(statement);
    return {
      kind,
      name,
      module: instantiatingModule.argument,
      namespace: childOf(instantiatingModule, "namespace")?.argument ?? "",
      declaredIn: sourceModule.argument ?? "",
      path,
      config,
      keys,
      typedefChain: resolvedType?.chain ?? [],
      typedefChainModules: resolvedType?.chainModules ?? [],
      must: childrenOf(statement, "must"),
      whenConstraints: nodeWhen.map((origin) => origin.statement),
      whenHolders: nodeWhen.map((origin) => origin.holder),
      ifFeatures: nodeFeatureRequirements.map(
        (requirement) => requirement.expression,
      ),
      featureRequirements: nodeFeatureRequirements.map(
        ({ module, expression }) => ({ module, expression }),
      ),
      properties: propertiesOf(statement),
      ...optionalNodeFields(statement, typeStatement, resolvedType, metadata),
      deviations: [],
      source: statement,
      children: [],
    };
  };

  const disabledByFeatures = (
    nodeFeatureRequirements: readonly FeatureRequirement[],
  ): boolean =>
    enabledFeatures !== undefined &&
    !featureRequirementsEnabled(nodeFeatureRequirements);

  const resolveNodeType = (
    sourceModule: YangModule,
    typeStatement: YangStatement | undefined,
    groupingStack: readonly ScopeLevel[],
  ) =>
    typeStatement
      ? resolveType(sourceModule, typeStatement, [], groupingStack)
      : undefined;

  const keysOf = (statement: YangStatement): string[] =>
    (childOf(statement, "key")?.argument ?? "").split(/\s+/).filter(Boolean);

  const reportUnresolvedType = (
    typeStatement: YangStatement,
    owner: YangModule,
  ): void => {
    report(
      "unresolved-type",
      `Type '${typeStatement.argument ?? ""}' could not be resolved`,
      owner,
      typeStatement,
    );
  };

  const assembleChildren = (
    statement: YangStatement,
    node: CompiledSchemaNode,
    owner: YangModule,
    path: string,
    config: boolean,
    childGroupingStack: readonly ScopeLevel[],
    nodeWhen: readonly WhenOrigin[],
    nodeFeatureRequirements: readonly FeatureRequirement[],
    instantiatingModule: YangModule,
    sourceModule: YangModule,
  ): CompiledSchemaNode[] =>
    normalizeChoiceChildren(
      dataChildren(statement).flatMap((child) =>
        makeNode(
          child,
          owner,
          path,
          config,
          childGroupingStack,
          nodeWhen,
          nodeFeatureRequirements,
          instantiatingModule,
          sourceModule,
        ),
      ),
      node,
    );

  const buildDataNode = (parts: {
    statement: YangStatement;
    owner: YangModule;
    parentPath: string;
    inheritedConfig: boolean;
    groupingStack: readonly ScopeLevel[];
    inheritedWhen: readonly WhenOrigin[];
    inheritedFeatures: readonly FeatureRequirement[];
    instantiatingModule: YangModule;
    sourceModule: YangModule;
  }): CompiledSchemaNode[] => {
    const {
      statement,
      owner,
      parentPath,
      inheritedConfig,
      groupingStack,
      inheritedWhen,
      inheritedFeatures,
      instantiatingModule,
      sourceModule,
    } = parts;
    const kind = statement.keyword as SchemaNodeKind;
    const name = statement.argument ?? "";
    const nodeFeatureRequirements = featureRequirementsOf(
      statement,
      owner,
      inheritedFeatures,
    );
    if (disabledByFeatures(nodeFeatureRequirements)) {
      return [];
    }
    const path = `${parentPath}/${name}`;
    const config = resolveConfig(statement, inheritedConfig);
    const keys = keysOf(statement);
    const nodeWhen = whenOriginsOf(statement, inheritedWhen, path);
    const typeStatement = childOf(statement, "type");
    const resolvedType = resolveNodeType(
      sourceModule,
      typeStatement,
      groupingStack,
    );
    if (typeStatement && !resolvedType?.name) {
      reportUnresolvedType(typeStatement, owner);
    }
    const node = assembleNode({
      kind,
      name,
      statement,
      instantiatingModule,
      sourceModule,
      path,
      config,
      keys,
      typeStatement,
      resolvedType,
      nodeWhen,
      nodeFeatureRequirements,
    });
    // RFC 7950 §9.6.4/§9.7.4: a value carries no feature requirements for the
    // enabled set — record the gated names so value domains stay honest.
    recordGatedValues(node, resolvedType, typeStatement, sourceModule);
    // Nested nodes belong to the instantiating module too: only the grouping's
    // defining module resolves their type/prefix references, not their
    // namespace. Inherited when/if-feature keep propagating from the parent.
    const childGroupingStack = scopeStackFor(
      kind,
      groupingStack,
      statement,
      sourceModule,
    );
    node.children = assembleChildren(
      statement,
      node,
      owner,
      path,
      config,
      childGroupingStack,
      nodeWhen,
      nodeFeatureRequirements,
      instantiatingModule,
      sourceModule,
    );
    checkListKeys(node, keys, statement, owner, instantiatingModule, path);
    checkChoiceDuplicates(node, owner);
    checkDuplicates(node.children, owner);
    return [node];
  };

  const makeNode = (
    statement: YangStatement,
    owner: YangModule,
    parentPath: string,
    inheritedConfig: boolean,
    groupingStack: readonly ScopeLevel[] = [],
    inheritedWhen: readonly WhenOrigin[] = [],
    inheritedFeatures: readonly FeatureRequirement[] = [],
    instantiatingModule: YangModule = owner,
    // Prefixes of type/uses references resolve in the document that carries the
    // statement (module or submodule, RFC 7950 §5.6.2), not in the namespace module.
    sourceModule: YangModule = owner,
  ): CompiledSchemaNode[] => {
    expandedNodes++;
    if (exceedsBudget(statement, owner)) {
      return [];
    }
    if (statement.keyword === "uses") {
      return expandUses(
        statement,
        owner,
        parentPath,
        inheritedConfig,
        groupingStack,
        inheritedWhen,
        inheritedFeatures,
        instantiatingModule,
        sourceModule,
      );
    }
    if (!dataKinds.has(statement.keyword as SchemaNodeKind)) {
      return [];
    }
    return buildDataNode({
      statement,
      owner,
      parentPath,
      inheritedConfig,
      groupingStack,
      inheritedWhen,
      inheritedFeatures,
      instantiatingModule,
      sourceModule,
    });
  };

  return { makeNode };
}
