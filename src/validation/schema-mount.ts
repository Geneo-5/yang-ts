/**
 * RFC 8528 schema-mount jail — the mounted-schema recursion extracted from
 * `validateDataTree` (ROADMAP Stage 11: one extraction per change). Owns the
 * jail-exclusive helpers (accessible-tree stripping, graft construction,
 * namespace re-declaration) and the lazy per-mount-point resolution, forced
 * config-false shaping and recursive validation of mounted instances.
 *
 * Everything the jail needs from the enclosing validation run arrives through
 * `SchemaMountJailDeps` — no module-level state, no back-reference to
 * `validateDataTree` except the injected `validate` (the recursion target).
 */
import { parse } from "xpath";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../yang/compiler.js";
import { createYangFunctionLibrary } from "../xpath/yang-functions.js";
import type {
  InstanceValidationOptions,
  InstanceValidationResult,
  MountedSchemaResult,
  ValidationIssue,
} from "./validate-instance.js";

/** DOM predicate shared with the main walk — exported, not duplicated. */
export const isElement = (node: Node | null): node is Element =>
  node !== null && node.nodeType === 1;

export interface SchemaMountChannels {
  /** Push an already-shaped issue onto the enclosing run's issue list. */
  pushIssue(issue: ValidationIssue): void;
  /** Push an already-shaped pending issue onto the enclosing run's pending list. */
  pushPending(issue: ValidationIssue): void;
  /** Flag the enclosing run as indeterminate. */
  markIndeterminate(): void;
}

export interface SchemaMountJailDeps {
  instance: Document;
  schema: CompiledYangSchema;
  options: InstanceValidationOptions;
  deadlineAt: number | undefined;
  channels: SchemaMountChannels;
  /** The recursion target — `validateDataTree` itself, injected to keep the
   * dependency one-directional (this module never imports it at runtime). */
  validate: (
    schema: CompiledYangSchema,
    document: Document,
    options: InstanceValidationOptions,
  ) => InstanceValidationResult;
}

export interface SchemaMountJail {
  resolveMountSchema(
    mountPoint: CompiledSchemaNode,
  ): MountedSchemaResult | undefined | "unavailable";
  unmatchedMountPointChildren(
    element: Element,
    schemaNode: CompiledSchemaNode,
  ): Element[];
  validateMountedInstance(
    mountPoint: CompiledSchemaNode,
    element: Element,
    resolved: MountedSchemaResult,
  ): void;
  reportUnmatchedMountPointData(
    mountPoint: CompiledSchemaNode,
    element: Element,
  ): void;
}

function elementChildrenOf(
  element: Element,
  schemaNode: CompiledSchemaNode,
): Element[] {
  return Array.from(element.childNodes).filter(
    (child): child is Element =>
      child !== null &&
      child.nodeType === 1 &&
      (child as Element).localName === schemaNode.name &&
      (child as Element).namespaceURI === schemaNode.namespace,
  );
}

/**
 * RFC 8528 §4: the accessible tree used to evaluate parent-reference
 * expressions is the parent data tree without any nodes defined in modules
 * that are mounted inside the parent schema. Walks the copied parent document
 * in parallel with the parent schema tree and strips the children of every
 * mount-point element (the mount-point element itself stays — it is the
 * context node of the evaluation).
 */
/** Visit every element under a choice/case node, honoring nested cases. */
function visitChoiceMembers(
  child: CompiledSchemaNode,
  element: Element,
  visit: (node: CompiledSchemaNode, element: Element) => void,
): void {
  for (const member of child.children) {
    if (member.kind === "case") {
      for (const caseMember of member.children) {
        for (const entry of elementChildrenOf(element, caseMember)) {
          visit(caseMember, entry);
        }
      }
    } else {
      for (const entry of elementChildrenOf(element, member)) {
        visit(member, entry);
      }
    }
  }
}

function stripMountPointSubtrees(
  rootElement: Element,
  schema: CompiledYangSchema,
): void {
  const visit = (node: CompiledSchemaNode, element: Element): void => {
    if (node.mountPoint) {
      // xmldom has no replaceChildren(): remove children one by one.
      while (element.firstChild) {
        element.removeChild(element.firstChild);
      }
      return;
    }
    for (const child of node.children) {
      if (child.kind === "choice" || child.kind === "case") {
        visitChoiceMembers(child, element, visit);
        continue;
      }
      for (const entry of elementChildrenOf(element, child)) {
        visit(child, entry);
      }
    }
  };
  for (const root of schema.roots) {
    if (root.kind === "choice" || root.kind === "case") {
      continue;
    }
    // The document element is the root itself (single-root datastores), or a
    // transport wrapper carrying root-shaped children (RFC 7950 §5.3).
    const sameAsRoot =
      rootElement.localName === root.name &&
      rootElement.namespaceURI === root.namespace;
    if (sameAsRoot) {
      visit(root, rootElement);
    } else {
      for (const entry of elementChildrenOf(rootElement, root)) {
        visit(root, entry);
      }
    }
  }
}

/** Path of the copied element within the copied parent tree, for replay. */
function copiedElementPath(
  element: Element,
): { name: string; namespace: string; index: number }[] {
  const path: { name: string; namespace: string; index: number }[] = [];
  let node: Element | null = element;
  while (node && node.parentNode && node.parentNode.nodeType === 1) {
    const parent = node.parentNode as Element;
    const siblings = Array.from(parent.children).filter(
      (child) =>
        child.localName === node!.localName &&
        child.namespaceURI === node!.namespaceURI,
    );
    path.unshift({
      name: node.localName,
      namespace: node.namespaceURI ?? "",
      index: siblings.indexOf(node),
    });
    node = parent;
  }
  if (node) {
    path.unshift({
      name: node.localName,
      namespace: node.namespaceURI ?? "",
      index: 0,
    });
  }
  return path;
}

/** Replay a copiedElementPath against a document to locate the copied element. */
function locateCopy(
  document: Document,
  path: { name: string; namespace: string; index: number }[],
): Element | null {
  let current: Element | null = document.documentElement;
  for (let index = 1; index < path.length; index++) {
    const segment = path[index]!;
    const siblings: Element[] = Array.from(
      current ? current.children : [],
    ).filter(
      (child) =>
        child.localName === segment.name &&
        child.namespaceURI === segment.namespace,
    );
    current = siblings[segment.index] ?? null;
    if (!current) {
      return null;
    }
  }
  return current;
}

function copyNamespaceDeclarations(source: Element, copy: Element): void {
  const attributes = source.attributes;
  for (let index = 0; attributes && index < attributes.length; index++) {
    const attribute = attributes[index]!;
    if (attribute.name === "xmlns" || attribute.name.startsWith("xmlns:")) {
      copy.setAttributeNS(
        "http://www.w3.org/2000/xmlns/",
        attribute.name,
        attribute.value,
      );
    }
  }
}

/**
 * RFC 7950 §9.13.2: every QName in an instance-identifier value must have its
 * prefix declared in the XML namespace scope of the instance-identifier's own
 * element. Re-declare the scope in effect at the mount-point element on the
 * copied jail root, so prefixed instance-identifiers parse inside the jail.
 * Nearest declaration wins, like the XML namespace scope.
 */
function redeclareScopeAt(scopeElement: Element, copy: Element): void {
  const bindings = new Map<string, string>();
  let current: Node | null = scopeElement;
  while (current && current.nodeType === 1) {
    const attributes = (current as Element).attributes;
    for (let index = 0; attributes && index < attributes.length; index++) {
      const attribute = attributes[index]!;
      if (attribute.name === "xmlns") {
        bindings.set("", attribute.value);
      } else if (attribute.name.startsWith("xmlns:")) {
        bindings.set(attribute.name.slice(6), attribute.value);
      }
    }
    current = current.parentNode;
  }
  for (const [prefix, uri] of bindings) {
    copy.setAttributeNS(
      "http://www.w3.org/2000/xmlns/",
      prefix ? `xmlns:${prefix}` : "xmlns",
      uri,
    );
  }
}

/**
 * Add a selected node and its ancestor shells to `graft`, merging shared
 * ancestors. The selected node is copied verbatim (its full subtree is
 * visible to the mounted schema's XPath); ancestors are shells carrying only
 * the path down. The graft starts at the top level of the parent data tree,
 * excluding the parent document itself.
 */
function mergeGraftChain(
  graft: Element,
  chain: Element[],
  index: number,
): void {
  if (index >= chain.length) {
    return;
  }
  const source = chain[index]!;
  if (index === chain.length - 1) {
    graft.appendChild(graft.ownerDocument.importNode(source, true));
    return;
  }
  const shell = Array.from(graft.children).find(
    (child) =>
      child.localName === source.localName &&
      child.namespaceURI === source.namespaceURI,
  );
  if (shell) {
    mergeGraftChain(shell, chain, index + 1);
    return;
  }
  const created = graft.ownerDocument.createElementNS(
    source.namespaceURI ?? "",
    source.localName,
  );
  copyNamespaceDeclarations(source, created);
  graft.appendChild(created);
  mergeGraftChain(created, chain, index + 1);
}

/** True when an element is one of the enclosing schema's data roots. */
function dataRootPredicate(
  dataRoots: readonly CompiledSchemaNode[],
): (element: Element) => boolean {
  return (element: Element): boolean =>
    dataRoots.some(
      (root) =>
        element.localName === root.name &&
        element.namespaceURI === root.namespace,
    );
}

/** Build the synthetic graft document (copy + optional transport wrapper). */
function buildGraftDocument(
  parentDocument: Document,
  outerGraft: Element | null,
  enclosingSchema: CompiledYangSchema,
): Document | null {
  const copy = parentDocument.documentElement
    ? parentDocument.importNode(parentDocument.documentElement, true)
    : null;
  if (!copy) {
    return null;
  }
  const tree = parentDocument.implementation.createDocument(null, "", null);
  if (outerGraft && outerGraft.children.length > 0) {
    // A Document hosts a single element child: grafted nodes ride as top-level
    // siblings of the jail root under a synthetic transport wrapper (the same
    // pattern as the mounted accessible tree in validate-instance.ts), so
    // relative paths from the jail reach both.
    const wrapper = tree.createElementNS(
      "urn:ietf:params:xml:ns:netconf:base:1.0",
      "data",
    );
    wrapper.appendChild(tree.importNode(copy, true));
    for (const child of Array.from(outerGraft.children)) {
      wrapper.appendChild(tree.importNode(child, true));
    }
    tree.appendChild(wrapper);
  } else {
    tree.appendChild(tree.importNode(copy, true));
  }
  stripMountPointSubtrees(tree.documentElement!, enclosingSchema);
  return tree;
}

/** Evaluate every parent-reference expression; collect the selected elements. */
function evaluateParentReferences(
  jailCopy: Element,
  expressions: readonly string[],
  namespaces: Readonly<Record<string, string>>,
  library: Record<string, never>,
  indeterminate: () => void,
): Element[] {
  const selected: Element[] = [];
  const seen = new Set<Element>();
  for (const expression of expressions) {
    if (!expression.trim()) {
      continue;
    }
    let compiled: ReturnType<typeof parse>;
    try {
      compiled = parse(expression);
    } catch {
      indeterminate();
      continue;
    }
    try {
      const nodeSet = compiled.select({
        node: jailCopy,
        namespaces,
        functions: {
          // RFC 7950 §10.1: current() returns the original context node even
          // inside predicates or arguments.
          current: () => jailCopy,
          ...library,
        },
        position: 1,
        size: 1,
      });
      for (const node of nodeSet) {
        if (node.nodeType !== 1) {
          continue;
        }
        const element = node as Element;
        if (seen.has(element)) {
          continue;
        }
        seen.add(element);
        selected.push(element);
      }
    } catch {
      indeterminate();
    }
  }
  return selected;
}

/** Chain of ancestors from a selected node up to (not including) the data root. */
function chainForNode(
  node: Element,
  isDataRoot: (element: Element) => boolean,
): Element[] {
  const chain: Element[] = [];
  let current: Node | null = node;
  while (current && current.nodeType === 1 && !isDataRoot(current as Element)) {
    chain.unshift(current as Element);
    current = current.parentNode;
  }
  return chain;
}

/** Build the graft from the selected nodes; null when nothing survives. */
function buildGraftFromSelection(
  tree: Document,
  selected: readonly Element[],
  enclosingSchema: CompiledYangSchema,
): Element | null {
  const graft = tree.implementation
    .createDocument(null, "", null)
    .createElementNS("urn:graft", "graft");
  // The chain runs from the top of the parent data tree down to the node —
  // the data root, not the transport wrapper carrying it (RFC 7950 §5.3): a
  // chain that included the wrapper level would land the graft one step too
  // deep for relative paths anchored at the jail wrapper to reach it.
  const dataRoots = enclosingSchema.roots.filter(
    (root) => root.kind !== "choice" && root.kind !== "case",
  );
  const isDataRoot = dataRootPredicate(dataRoots);
  for (const node of selected) {
    const chain = chainForNode(node, isDataRoot);
    if (!chain.length) {
      continue;
    }
    mergeGraftChain(graft, chain, 0);
  }
  return graft.children.length ? graft : null;
}

/**
 * RFC 8528 §4: evaluate every parent-reference expression with the node in
 * the parent data tree where the mount point is defined as the context node,
 * and build the graft (union of the node-sets and their ancestors) for XPath
 * evaluation only. `indeterminate` is set when an expression cannot be
 * evaluated (uncompilable syntax, evaluation error, ambiguous context) — the
 * run stays conservative and never guesses.
 */
function buildParentReferenceGraft(
  parentDocument: Document,
  mountPointElement: Element,
  enclosingSchema: CompiledYangSchema,
  mountPoint: CompiledSchemaNode,
  expressions: readonly string[],
  namespaces: Readonly<Record<string, string>>,
  outerGraft: Element | null,
  indeterminate: () => void,
): Element | null {
  // The parent-reference evaluation sees the parent data tree without the
  // mounted-module nodes; for nested mounts, the enclosing graft is part of
  // the parent tree (the RFC note: a parent-reference in the mounted module
  // may refer to nodes brought in by a parent-reference of the parent schema).
  const tree = buildGraftDocument(parentDocument, outerGraft, enclosingSchema);
  if (!tree) {
    return null;
  }
  const jailCopy = locateCopy(tree, copiedElementPath(mountPointElement));
  if (!jailCopy) {
    indeterminate();
    return null;
  }
  const library = createYangFunctionLibrary({
    schema: enclosingSchema,
    module: mountPoint.module,
  });
  const selected = evaluateParentReferences(
    jailCopy,
    expressions,
    namespaces,
    library as Record<string, never>,
    indeterminate,
  );
  if (selected.length === 0) {
    return null;
  }
  return buildGraftFromSelection(tree, selected, enclosingSchema);
}

export function createSchemaMountJail(
  deps: SchemaMountJailDeps,
): SchemaMountJail {
  const { instance, schema, options, deadlineAt, channels, validate } = deps;

  // RFC 8528 §3.3: the mounted schema is resolved lazily, once per mount-point
  // node, by the host-injected provider. An async provider cannot be awaited
  // by this synchronous validator, so it is treated as unavailable.
  const isThenable = (value: unknown): value is Promise<unknown> =>
    value !== null &&
    typeof value === "object" &&
    typeof (value as { then?: unknown }).then === "function";
  const mountSchemaCache = new WeakMap<
    CompiledSchemaNode,
    MountedSchemaResult | undefined | "unavailable"
  >();
  const resolveMountSchema = (
    mountPoint: CompiledSchemaNode,
  ): MountedSchemaResult | undefined | "unavailable" => {
    if (!options.mounts) {
      return "unavailable";
    }
    const cached = mountSchemaCache.get(mountPoint);
    if (cached !== undefined) {
      return cached;
    }
    const result = options.mounts.resolveMountedSchema(mountPoint, instance);
    if (isThenable(result)) {
      mountSchemaCache.set(mountPoint, "unavailable");
      return "unavailable";
    }
    mountSchemaCache.set(mountPoint, result);
    return result;
  };
  // Instance children of a mount-point element that the parent schema does not
  // define: the mounted schema owns them (or the mount is void/unavailable).
  const unmatchedMountPointChildren = (
    element: Element,
    schemaNode: CompiledSchemaNode,
  ): Element[] => {
    const expected = new Set<string>();
    const collectExpected = (node: CompiledSchemaNode): void => {
      if (node.kind === "choice" || node.kind === "case") {
        for (const child of node.children) {
          collectExpected(child);
        }
        return;
      }
      expected.add(`${node.namespace}\0${node.name}`);
    };
    for (const child of schemaNode.children) {
      collectExpected(child);
    }
    return Array.from(element.childNodes)
      .filter((child): child is Element => isElement(child))
      .filter(
        (child) => !expected.has(`${child.namespaceURI}\0${child.localName}`),
      );
  };
  // RFC 8528 §3.3: when the config override applies, every node of the mounted
  // schema is forced read-only (config false) and invisible to the validation.
  // The forced copy also strips `mountPoint` so the recursive walk never
  // re-enters the jail through nested mount points.
  const forceConfigFalseNode = (
    node: CompiledSchemaNode,
  ): CompiledSchemaNode => {
    const forced: CompiledSchemaNode = {
      ...node,
      config: false,
      children: node.children.map(forceConfigFalseNode),
    };
    delete forced.mountPoint;
    return forced;
  };
  const forceConfigFalse = (
    schema: CompiledYangSchema,
  ): CompiledYangSchema => ({
    ...schema,
    roots: schema.roots.map(forceConfigFalseNode),
  });
  // RFC 8528 §4: the mounted schema works exactly as a top-level schema,
  // confined to the mount jail. The synthetic instance document's document
  // element is a copy of the mount-point instance element, so the mounted
  // schema's roots are interpreted with the mount point as the root node and
  // relative paths inside the mounted schema see the jail as their root.
  const syntheticJailDocument = (
    instance: Document,
    element: Element,
  ): Document => {
    const syntheticDoc = instance.implementation.createDocument(null, "", null);
    const syntheticRoot = syntheticDoc.importNode(element, true);
    redeclareScopeAt(element, syntheticRoot);
    syntheticDoc.appendChild(syntheticRoot);
    return syntheticDoc;
  };
  const mountedSchemaFor = (
    mountPoint: CompiledSchemaNode,
    resolved: MountedSchemaResult,
  ): { forceOverride: boolean; mountedSchema: CompiledYangSchema } => {
    const forceOverride =
      mountPoint.config === false || resolved.config === false;
    const mountedSchema = forceOverride
      ? forceConfigFalse(resolved.schema)
      : resolved.schema;
    return { forceOverride, mountedSchema };
  };
  const maybeBuildGraft = (
    forceOverride: boolean,
    parentReferences: readonly string[] | undefined,
    instance: Document,
    element: Element,
    schema: CompiledYangSchema,
    mountPoint: CompiledSchemaNode,
    resolved: MountedSchemaResult,
    options: InstanceValidationOptions,
    channels: SchemaMountChannels,
  ): Element | null => {
    if (forceOverride || !parentReferences || parentReferences.length === 0) {
      return null;
    }
    return buildParentReferenceGraft(
      instance,
      element,
      schema,
      mountPoint,
      parentReferences,
      resolved.parentReferenceNamespaces ?? {},
      options.parentReferenceGraft ?? null,
      () => channels.markIndeterminate(),
    );
  };
  const reportMountedIssues = (
    result: ReturnType<typeof validate>,
    mountPoint: CompiledSchemaNode,
    channels: SchemaMountChannels,
  ): void => {
    for (const resultIssue of result.issues) {
      if (resultIssue.code.startsWith("pending.")) {
        channels.pushPending({
          code: resultIssue.code,
          path: mountPoint.path,
          message: resultIssue.message,
        });
      } else if (resultIssue.code === "cancelled") {
        // The parent's own cancellation logic reports the cancelled issue.
        continue;
      } else {
        channels.pushIssue({
          code: resultIssue.code,
          path: resultIssue.path,
          message: resultIssue.message,
        });
      }
    }
  };
  const validateMountedInstance = (
    mountPoint: CompiledSchemaNode,
    element: Element,
    resolved: MountedSchemaResult,
  ): void => {
    const chain = options.mountChain ?? [];
    if (chain.includes(mountPoint)) {
      // RFC 8528 §3.4: a cycle of mount points cannot be walked indefinitely.
      // The nested mount is reported as pending (never invalid) and the
      // recursion stops here.
      channels.markIndeterminate();
      channels.pushPending({
        code: "pending.schema-mount-cycle",
        path: mountPoint.path,
        message: `mount point '${mountPoint.path}' is re-entered through a nested mount; the recursion is stopped`,
      });
      return;
    }
    // RFC 8528 §4: a shared-schema entry's parent-reference leaf-list adds the
    // union of the node-sets (and their ancestors) to the mounted accessible
    // tree — XPath only, never structural validation. Absent = no graft.
    const { forceOverride, mountedSchema } = mountedSchemaFor(
      mountPoint,
      resolved,
    );
    const syntheticDoc = syntheticJailDocument(instance, element);
    const graft = maybeBuildGraft(
      forceOverride,
      resolved.parentReferences,
      instance,
      element,
      schema,
      mountPoint,
      resolved,
      options,
      channels,
    );
    const result = validate(mountedSchema, syntheticDoc, {
      ...(options.mounts !== undefined ? { mounts: options.mounts } : {}),
      mountChain: [...chain, mountPoint],
      includeState: forceOverride ? false : (options.includeState ?? true),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
      ...(deadlineAt !== undefined ? { deadlineAt } : {}),
      ...(graft !== null ? { parentReferenceGraft: graft } : {}),
    });
    reportMountedIssues(result, mountPoint, channels);
    if (result.status === "indeterminate") {
      channels.markIndeterminate();
    }
  };
  const reportUnmatchedMountPointData = (
    mountPoint: CompiledSchemaNode,
    element: Element,
  ): void => {
    const resolved = resolveMountSchema(mountPoint);
    if (resolved === "unavailable") {
      channels.markIndeterminate();
      channels.pushPending({
        code: "pending.schema-mount-unavailable",
        path: mountPoint.path,
        message: `data under mount point '${mountPoint.path}' is not defined in the parent schema and no provider answered`,
      });
      return;
    }
    if (resolved === undefined) {
      channels.pushIssue({
        code: "schema-mount-void",
        path: mountPoint.path,
        message: `data under mount point '${mountPoint.path}' is not defined in the parent schema and the mounted schema is void`,
      });
      return;
    }
    validateMountedInstance(mountPoint, element, resolved);
  };
  return {
    resolveMountSchema,
    unmatchedMountPointChildren,
    validateMountedInstance,
    reportUnmatchedMountPointData,
  };
}
