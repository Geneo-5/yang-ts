import { parse } from "xpath";
import { CompiledSchemaNode, CompiledYangSchema, documentNamespacePrefixes } from "../yang/compiler.js";
import { childOf } from "../yang/parser.js";
import { createConstraintEvaluator } from "../xpath/evaluate-constraints.js";
import { createLeafrefResolver, createYangFunctionLibrary, leafrefPathStatementOf } from "../xpath/yang-functions.js";
import { buildAccessibleTree } from "../xpath/accessible-tree.js";

export type ValidationIssueCode =
  | "too-few-elements"
  | "too-many-elements"
  | "missing-key"
  | "duplicate-key"
  | "missing-mandatory"
  | "missing-choice"
  | "unique-violation"
  | "leafref-dangling"
  | "instance-identifier-invalid"
  | "instance-identifier-dangling"
  | "must-unmet"
  | "when-unexpected-node"
  | "schema-mount-void"
  | "pending.schema-mount-unavailable"
  | "pending.schema-mount-cycle"
  | "pending.schema-mount-boundary"
  | "cancelled";

export interface ValidationIssue {
  code: ValidationIssueCode;
  /** Schema path of the offending node. */
  path: string;
  message: string;
}

export interface InstanceValidationResult {
  status: "valid" | "invalid" | "indeterminate";
  issues: ValidationIssue[];
}

/**
 * RFC 8528 §3.3: a host-injected provider that resolves the mounted schema
 * for a mount point. Returns the compiled mounted schema, or `undefined`
 * when the mount point is void (§3.3: instances MUST NOT contain any data
 * except those defined in the parent schema). No behaviour change when
 * absent: without a provider the mount point is reported as unavailable.
 */
/**
 * RFC 8528 §3.3: the mounted schema as resolved by the host-injected provider.
 * The `config` flag is the "config" leaf of the corresponding /schema-mounts
 * list entry; when it is false (or the mount point itself is config false),
 * every node in the mounted schema is forced read-only (config false).
 */
export interface MountedSchemaResult {
  /** The compiled mounted schema. */
  schema: CompiledYangSchema;
  /** RFC 8528 §3.3: the "config" leaf of the corresponding /schema-mounts list entry. Absent = true. */
  config?: boolean;
  /**
   * RFC 8528 §4 (shared-schema case): XPath 1.0 expressions from the
   * "parent-reference" leaf-list of the /schema-mounts entry. Each expression
   * is evaluated with the node of the parent data tree where the mount point
   * is defined as the context node; the union of the resulting node-sets
   * (together with their ancestors) is added to the mounted accessible tree
   * for XPath evaluation only. Absent or empty = no graft.
   */
  parentReferences?: readonly string[];
  /**
   * RFC 8528 §4: prefix → URI map from the "namespace" list under
   * /schema-mounts, used to evaluate the parent-reference expressions.
   */
  parentReferenceNamespaces?: Readonly<Record<string, string>>;
}

export interface MountedSchemaProvider {
  /**
   * Resolve the mounted schema for a mount point. The `mountPoint` is the
   * compiled schema node carrying the `mount-point` statement; the `instance`
   * is the document being validated. Returns the mounted schema result, or
   * `undefined` when the mount point is void (§3.3).
   */
  resolveMountedSchema(mountPoint: CompiledSchemaNode, instance: Document): Promise<MountedSchemaResult | undefined> | MountedSchemaResult | undefined;
}

export interface InstanceValidationOptions {
  /** Default true: state `config false` data participates in validation. */
  includeState?: boolean;
  /** RFC 8528 §3.3: host-injected provider for mounted schemas. Absent = no mount-point resolution. */
  mounts?: MountedSchemaProvider;
  /**
   * Cooperative cancellation: checked at every element visit; an aborted
   * signal yields a `cancelled` issue and an `indeterminate` status instead of
   * a partial verdict. Interrupting a single XPath mid-expression is not
   * possible in the synchronous evaluator — combine with worker isolation.
   */
  signal?: AbortSignal;
  /**
   * Wall-clock budget in milliseconds over the whole validation (RFC 7950
   * evaluation boundary, not mid-XPath — see `signal`). Exceeding it behaves
   * exactly like an aborted signal: the run stops at the next element and the
   * verdict becomes `indeterminate` with a `cancelled` issue.
   */
  deadlineMs?: number;
  /**
   * Internal recursion plumbing for nested mounts (RFC 8528 §3.4): the mount
   * points on the current ancestor chain. Callers must not set this; it is
   * threaded by the validator so a cycle stops the recursion instead of
   * re-entering the same mount point forever.
   */
  mountChain?: readonly CompiledSchemaNode[];
  /**
   * Internal recursion plumbing for nested mounts: the absolute wall-clock
   * budget shared across the whole recursion. Callers must not set this; it
   * is computed once per top-level call and threaded into the recursive
   * calls.
   */
  deadlineAt?: number;
  /**
   * Internal recursion plumbing for parent-reference grafts (RFC 8528 §4).
   * A synthetic element wrapping the grafted top-level nodes, injected into
   * the accessible tree for XPath evaluation only. Callers must not set this;
   * it is threaded by the validator.
   */
  parentReferenceGraft?: Element;
}

function elementChildrenOf(element: Element, schemaNode: CompiledSchemaNode): Element[] {
  return Array.from(element.childNodes).filter((child): child is Element =>
    child !== null && child.nodeType === 1 && (child as Element).localName === schemaNode.name && (child as Element).namespaceURI === schemaNode.namespace);
}

/**
 * RFC 8528 §4: the accessible tree used to evaluate parent-reference
 * expressions is the parent data tree without any nodes defined in modules
 * that are mounted inside the parent schema. Walks the copied parent document
 * in parallel with the parent schema tree and strips the children of every
 * mount-point element (the mount-point element itself stays — it is the
 * context node of the evaluation).
 */
function stripMountPointSubtrees(rootElement: Element, schema: CompiledYangSchema): void {
  const visit = (node: CompiledSchemaNode, element: Element): void => {
    if (node.mountPoint) {
      // xmldom has no replaceChildren(): remove children one by one.
      while (element.firstChild) element.removeChild(element.firstChild);
      return;
    }
    for (const child of node.children) {
      if (child.kind === "choice" || child.kind === "case") {
        for (const member of child.children) {
          if (member.kind === "case") {
            for (const caseMember of member.children) {
              for (const entry of elementChildrenOf(element, caseMember)) visit(caseMember, entry);
            }
          } else {
            for (const entry of elementChildrenOf(element, member)) visit(member, entry);
          }
        }
        continue;
      }
      for (const entry of elementChildrenOf(element, child)) visit(child, entry);
    }
  };
  for (const root of schema.roots) {
    if (root.kind === "choice" || root.kind === "case") continue;
    // The document element is the root itself (single-root datastores), or a
    // transport wrapper carrying root-shaped children (RFC 7950 §5.3).
    const sameAsRoot = rootElement.localName === root.name && rootElement.namespaceURI === root.namespace;
    if (sameAsRoot) visit(root, rootElement);
    else for (const entry of elementChildrenOf(rootElement, root)) visit(root, entry);
  }
}

/** Path of the copied element within the copied parent tree, for replay. */
function copiedElementPath(element: Element): { name: string; namespace: string; index: number }[] {
  const path: { name: string; namespace: string; index: number }[] = [];
  let node: Element | null = element;
  while (node && node.parentNode && node.parentNode.nodeType === 1) {
    const parent = node.parentNode as Element;
    const siblings = Array.from(parent.children).filter(child =>
      child.localName === node!.localName && child.namespaceURI === node!.namespaceURI);
    path.unshift({ name: node.localName, namespace: node.namespaceURI ?? "", index: siblings.indexOf(node) });
    node = parent;
  }
  if (node) path.unshift({ name: node.localName, namespace: node.namespaceURI ?? "", index: 0 });
  return path;
}

/** Replay a copiedElementPath against a document to locate the copied element. */
function locateCopy(document: Document, path: { name: string; namespace: string; index: number }[]): Element | null {
  let current: Element | null = document.documentElement;
  for (let index = 1; index < path.length; index++) {
    const segment = path[index]!;
    const siblings: Element[] = Array.from(current ? current.children : []).filter(child =>
      child.localName === segment.name && child.namespaceURI === segment.namespace);
    current = siblings[segment.index] ?? null;
    if (!current) return null;
  }
  return current;
}

function copyNamespaceDeclarations(source: Element, copy: Element): void {
  const attributes = source.attributes;
  for (let index = 0; attributes && index < attributes.length; index++) {
    const attribute = attributes[index]!;
    if (attribute.name === "xmlns" || attribute.name.startsWith("xmlns:")) {
      copy.setAttributeNS("http://www.w3.org/2000/xmlns/", attribute.name, attribute.value);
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
      if (attribute.name === "xmlns") bindings.set("", attribute.value);
      else if (attribute.name.startsWith("xmlns:")) bindings.set(attribute.name.slice(6), attribute.value);
    }
    current = current.parentNode;
  }
  for (const [prefix, uri] of bindings) {
    copy.setAttributeNS("http://www.w3.org/2000/xmlns/", prefix ? `xmlns:${prefix}` : "xmlns", uri);
  }
}

/**
 * Add a selected node and its ancestor shells to `graft`, merging shared
 * ancestors. The selected node is copied verbatim (its full subtree is
 * visible to the mounted schema's XPath); ancestors are shells carrying only
 * the path down. The graft starts at the top level of the parent data tree,
 * excluding the parent document itself.
 */
function mergeGraftChain(graft: Element, chain: Element[], index: number): void {
  if (index >= chain.length) return;
  const source = chain[index]!;
  if (index === chain.length - 1) {
    graft.appendChild(graft.ownerDocument.importNode(source, true));
    return;
  }
  const shell = Array.from(graft.children).find(child =>
    child.localName === source.localName && child.namespaceURI === source.namespaceURI);
  if (shell) {
    mergeGraftChain(shell, chain, index + 1);
    return;
  }
  const created = graft.ownerDocument.createElementNS(source.namespaceURI ?? "", source.localName);
  copyNamespaceDeclarations(source, created);
  graft.appendChild(created);
  mergeGraftChain(created, chain, index + 1);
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
  const copy = parentDocument.documentElement
    ? parentDocument.importNode(parentDocument.documentElement, true)
    : null;
  if (!copy) return null;
  const tree = parentDocument.implementation.createDocument(null, "", null);
  tree.appendChild(tree.importNode(copy, true));
  if (outerGraft) {
    for (const child of Array.from(outerGraft.children)) {
      tree.appendChild(tree.importNode(child, true));
    }
  }
  stripMountPointSubtrees(tree.documentElement!, enclosingSchema);
  const jailCopy = locateCopy(tree, copiedElementPath(mountPointElement));
  if (!jailCopy) {
    indeterminate();
    return null;
  }
  const library = createYangFunctionLibrary({ schema: enclosingSchema, module: mountPoint.module });
  const selected: Element[] = [];
  const seen = new Set<Element>();
  for (const expression of expressions) {
    if (!expression.trim()) continue;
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
        if (node.nodeType !== 1) continue;
        const element = node as Element;
        if (seen.has(element)) continue;
        seen.add(element);
        selected.push(element);
      }
    } catch {
      indeterminate();
    }
  }
  if (selected.length === 0) return null;
  const graft = tree.implementation.createDocument(null, "", null).createElementNS("urn:graft", "graft");
  for (const node of selected) {
    // Ancestor chain from the top of the parent data tree down to the node.
    const chain: Element[] = [];
    let current: Node | null = node;
    while (current && current !== tree.documentElement && current.nodeType === 1) {
      chain.unshift(current as Element);
      current = current.parentNode;
    }
    if (!chain.length) continue;
    mergeGraftChain(graft, chain, 0);
  }
  return graft.children.length ? graft : null;
}

/**
 * RFC 7950 structural validation over a whole instance document: list keys,
 * unique, mandatory nodes, min/max-elements, leafref integrity and the
 * compiled `must`/`when` constraint evaluation with three-valued results.
 * Elements outside the effective schema are invisible to the pass. Nodes
 * gated by a `when` whose condition cannot be proven for absent data make the
 * result indeterminate instead of false positives.
 */
export function validateDataTree(
  schema: CompiledYangSchema,
  instance: Document,
  options: InstanceValidationOptions = {},
): InstanceValidationResult {
  const includeState = options.includeState ?? true;
  const evaluatorOptions: { instanceIdentifierStore?: Document; virtualRoot?: Element } = {};
  const evaluator = createConstraintEvaluator(schema, evaluatorOptions);
  // Reads evaluatorOptions lazily per call — the graft block below sets both
  // the twin store and the wrapper before the walk runs.
  const resolveLeafref = createLeafrefResolver(schema, evaluatorOptions);
  const deadlineAt = options.deadlineAt ?? (options.deadlineMs !== undefined ? Date.now() + options.deadlineMs : undefined);
  /** A spent wall-clock budget behaves like an aborted signal at every check. */
  const cancelledNow = (): boolean =>
    Boolean(options.signal?.aborted)
    || (deadlineAt !== undefined && Date.now() >= deadlineAt);
  const issues: ValidationIssue[] = [];
  // RFC 8528 §3.3: pending issues report an unavailable mount point without
  // affecting the verdict — they keep the status `indeterminate`, never
  // `invalid`.
  const pendingIssues: ValidationIssue[] = [];
  let indeterminate = false;
  let cancelled = false;

  const isElement = (node: Node | null): node is Element => node !== null && node.nodeType === 1;
  const issue = (code: ValidationIssueCode, schemaNode: CompiledSchemaNode, message: string): void => {
    issues.push({ code, path: schemaNode.path, message });
  };
  const pendingIssue = (code: ValidationIssueCode, schemaNode: CompiledSchemaNode, message: string): void => {
    pendingIssues.push({ code, path: schemaNode.path, message });
  };

  // RFC 8528 §3.3: the mounted schema is resolved lazily, once per mount-point
  // node, by the host-injected provider. An async provider cannot be awaited
  // by this synchronous validator, so it is treated as unavailable.
  const isThenable = (value: unknown): value is Promise<unknown> =>
    value !== null && typeof value === "object" && typeof (value as { then?: unknown }).then === "function";
  const mountSchemaCache = new WeakMap<CompiledSchemaNode, MountedSchemaResult | undefined | "unavailable">();
  const resolveMountSchema = (mountPoint: CompiledSchemaNode): MountedSchemaResult | undefined | "unavailable" => {
    if (!options.mounts) return "unavailable";
    const cached = mountSchemaCache.get(mountPoint);
    if (cached !== undefined) return cached;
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
  const unmatchedMountPointChildren = (element: Element, schemaNode: CompiledSchemaNode): Element[] => {
    const expected = new Set<string>();
    const collectExpected = (node: CompiledSchemaNode): void => {
      if (node.kind === "choice" || node.kind === "case") {
        for (const child of node.children) collectExpected(child);
        return;
      }
      expected.add(`${node.namespace}\0${node.name}`);
    };
    for (const child of schemaNode.children) collectExpected(child);
    return Array.from(element.childNodes)
      .filter((child): child is Element => isElement(child))
      .filter(child => !expected.has(`${child.namespaceURI}\0${child.localName}`));
  };
  // RFC 8528 §3.3: when the config override applies, every node of the mounted
  // schema is forced read-only (config false) and invisible to the validation.
  // The forced copy also strips `mountPoint` so the recursive walk never
  // re-enters the jail through nested mount points.
  const forceConfigFalseNode = (node: CompiledSchemaNode): CompiledSchemaNode => {
    const forced: CompiledSchemaNode = { ...node, config: false, children: node.children.map(forceConfigFalseNode) };
    delete forced.mountPoint;
    return forced;
  };
  const forceConfigFalse = (schema: CompiledYangSchema): CompiledYangSchema => ({
    ...schema,
    roots: schema.roots.map(forceConfigFalseNode),
  });
  // RFC 8528 §4: the mounted schema works exactly as a top-level schema,
  // confined to the mount jail. The synthetic instance document's document
  // element is a copy of the mount-point instance element, so the mounted
  // schema's roots are interpreted with the mount point as the root node and
  // relative paths inside the mounted schema see the jail as their root.
  const validateMountedInstance = (mountPoint: CompiledSchemaNode, element: Element, resolved: MountedSchemaResult): void => {
    const chain = options.mountChain ?? [];
    if (chain.includes(mountPoint)) {
      // RFC 8528 §3.4: a cycle of mount points cannot be walked indefinitely.
      // The nested mount is reported as pending (never invalid) and the
      // recursion stops here.
      indeterminate = true;
      pendingIssue("pending.schema-mount-cycle", mountPoint,
        `mount point '${mountPoint.path}' is re-entered through a nested mount; the recursion is stopped`);
      return;
    }
    const forceOverride = mountPoint.config === false || resolved.config === false;
    const mountedSchema = forceOverride ? forceConfigFalse(resolved.schema) : resolved.schema;
    const syntheticDoc = instance.implementation.createDocument(null, "", null);
    const syntheticRoot = syntheticDoc.importNode(element, true);
    redeclareScopeAt(element, syntheticRoot);
    syntheticDoc.appendChild(syntheticRoot);
    // RFC 8528 §4: a shared-schema entry's parent-reference leaf-list adds the
    // union of the node-sets (and their ancestors) to the mounted accessible
    // tree — XPath only, never structural validation. Absent = no graft.
    const parentReferences = resolved.parentReferences;
    let graft: Element | null = null;
    if (!forceOverride && parentReferences && parentReferences.length > 0) {
      graft = buildParentReferenceGraft(
        instance, element, schema, mountPoint, parentReferences,
        resolved.parentReferenceNamespaces ?? {}, options.parentReferenceGraft ?? null,
        () => { indeterminate = true; },
      );
    }
    const result = validateDataTree(mountedSchema, syntheticDoc, {
      ...(options.mounts !== undefined ? { mounts: options.mounts } : {}),
      mountChain: [...chain, mountPoint],
      includeState: forceOverride ? false : (options.includeState ?? true),
      ...(options.signal !== undefined ? { signal: options.signal } : {}),
      ...(deadlineAt !== undefined ? { deadlineAt } : {}),
      ...(graft !== null ? { parentReferenceGraft: graft } : {}),
    });
    for (const resultIssue of result.issues) {
      if (resultIssue.code.startsWith("pending.")) {
        pendingIssue(resultIssue.code, mountPoint, resultIssue.message);
      } else if (resultIssue.code === "cancelled") {
        // The parent's own cancellation logic reports the cancelled issue.
        continue;
      } else {
        issues.push({ code: resultIssue.code, path: resultIssue.path, message: resultIssue.message });
      }
    }
    if (result.status === "indeterminate") indeterminate = true;
  };
  const reportUnmatchedMountPointData = (mountPoint: CompiledSchemaNode, element: Element, unmatched: Element[]): void => {
    const resolved = resolveMountSchema(mountPoint);
    if (resolved === "unavailable") {
      indeterminate = true;
      pendingIssue("pending.schema-mount-unavailable", mountPoint,
        `data under mount point '${mountPoint.path}' is not defined in the parent schema and no provider answered`);
      return;
    }
    if (resolved === undefined) {
      issue("schema-mount-void", mountPoint,
        `data under mount point '${mountPoint.path}' is not defined in the parent schema and the mounted schema is void`);
      return;
    }
    validateMountedInstance(mountPoint, element, resolved);
  };
  const elementsOf = (element: Element, schemaNode: CompiledSchemaNode): Element[] =>
    Array.from(element.childNodes)
      .filter((child): child is Element =>
        isElement(child) && child.localName === schemaNode.name && child.namespaceURI === schemaNode.namespace);
  // A choice member may itself be a choice (RFC 7950 §7.9.2): its elements
  // are its nested case members', not an element of its own name.
  const choiceMemberElements = (element: Element, member: CompiledSchemaNode): Element[] =>
    member.kind === "choice" ? choiceEntries(element, member) : elementsOf(element, member);
  const choiceEntries = (element: Element, choice: CompiledSchemaNode): Element[] =>
    choice.children.flatMap(caseNode => caseNode.kind === "case" ? caseNode.children : [caseNode])
      .filter(child => child.kind !== "case")
      .flatMap(child => choiceMemberElements(element, child));

  function visitElement(element: Element, schemaNode: CompiledSchemaNode): void {
    if (cancelledNow()) { cancelled = true; return; }
    for (const evaluation of evaluator.evaluateNode(element)) {
      if (evaluation.pending) {
        // RFC 8528 §4 (decision (c)): the expression steps into a mount point —
        // indeterminate with a pending issue, never an invalid verdict.
        pendingIssue(evaluation.pending.code, schemaNode, evaluation.pending.message);
        indeterminate = true;
        continue;
      }
      if (evaluation.status === "indeterminate") { indeterminate = true; continue; }
      if (evaluation.kind === "must" && evaluation.status === "unmet") {
        issue("must-unmet", schemaNode, `must '${evaluation.expression}' is not satisfied`);
      }
      if (evaluation.kind === "when" && evaluation.status === "unmet") {
        issue("when-unexpected-node", schemaNode, `when '${evaluation.expression}' is false for a present node`);
      }
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice") {
        visitChoiceNodes(element, child, true);
        continue;
      }
      if (child.kind === "case") continue;
      visitChildNode(element, child, { enforceAbsentRequirements: true });
    }
  }

  /**
   * RFC 7950 sections 7.9/7.9.2: choice and case hold no instance data; their
   * members sit directly under the parent element, and a case member may
   * itself be a choice whose cases activate only when the enclosing case does.
   * `enforced` is set when the choice is required to have a case selected: at
   * the top level always, and for a nested choice only when its enclosing
   * case is the active one.
   */
  function visitChoiceNodes(element: Element, choice: CompiledSchemaNode, enforced: boolean): void {
    if (cancelledNow()) { cancelled = true; return; }
    for (const caseNode of choice.children) {
      const members = caseNode.kind === "case" ? caseNode.children : [caseNode];
      const active = members.some(member => choiceMemberElements(element, member).length > 0);
      for (const member of members) {
        visitChildNode(element, member, { enforceAbsentRequirements: active });
      }
    }
    if (enforced && !choiceEntries(element, choice).length && choice.properties.mandatory?.[0]?.argument === "true") {
      if (choice.whenConstraints.length) { indeterminate = true; return; }
      issue("missing-choice", choice, `choice '${choice.name}' requires one case`);
    }
  }

  function visitChildNode(element: Element, child: CompiledSchemaNode, options: { enforceAbsentRequirements: boolean }): void {
    if (child.kind === "choice") {
      // A choice reached through the children walk (nested in a case): its
      // case-exclusivity applies only where its enclosing site is active.
      visitChoiceNodes(element, child, options.enforceAbsentRequirements);
      return;
    }
    const entries = elementsOf(element, child);
    if (entries.length > 1 && child.kind !== "list" && child.kind !== "leaf-list") {
      issue("too-many-elements", child, `node '${child.path}' may appear at most once, found ${entries.length}`);
    }
    checkCardinality(entries, child);
    if (!entries.length) {
      // A when-gated node cannot be evaluated on absent data: probe it with
      // a placeholder to learn whether its condition would allow absence.
      if (child.whenConstraints.length) {
        const probe = (element.ownerDocument ?? instance).createElementNS(child.namespace, child.name);
        element.appendChild(probe);
        try {
          const statuses = evaluator.evaluateNode(probe).filter(e => e.kind === "when").map(e => e.status);
          if (statuses.every(status => status === "unmet")) return;
          if (statuses.some(status => status === "indeterminate")) { indeterminate = true; return; }
        } finally { element.removeChild(probe); }
      }
      if (options.enforceAbsentRequirements) checkAbsentRequirements(child);
      return;
    }
    if (child.kind === "list") checkList(child, entries);
    for (const entry of entries) visitElement(entry, child);
  }

  function checkCardinality(entries: Element[], child: CompiledSchemaNode): void {
    const min = child.properties["min-elements"]?.[0]?.argument;
    const max = child.properties["max-elements"]?.[0]?.argument;
    if (min !== undefined && entries.length < Number(min)) {
      issue("too-few-elements", child, `'${child.path}' needs at least ${min} entries, found ${entries.length}`);
    }
    if (max !== undefined && entries.length > Number(max)) {
      issue("too-many-elements", child, `'${child.path}' allows at most ${max} entries, found ${entries.length}`);
    }
  }

  function checkAbsentRequirements(child: CompiledSchemaNode): void {
    const mandatory = child.properties.mandatory?.[0]?.argument;
    if (mandatory === "true" && child.kind !== "list" && child.kind !== "leaf-list") {
      issue("missing-mandatory", child, `mandatory node '${child.path}' is absent`);
    }
    // RFC 7950 section 7.6.5: a container without `presence` is conceptually
    // always present, so its absence does not lift its descendants' mandatory
    // requirements. A when-gated node may be legitimately absent: leave the
    // verdict to the when probe. A choice reports missing-choice; its case
    // members' own requirements stay dormant while no case is selected.
    if (child.kind === "container" && child.properties.presence === undefined && !child.whenConstraints.length) {
      for (const descendant of child.children) {
        // State nodes are not part of the config datastore's accessible tree:
        // their requirements are unenforceable there.
        if (!includeState && !descendant.config) continue;
        if (descendant.kind === "choice") {
          if (descendant.properties.mandatory?.[0]?.argument === "true") {
            if (descendant.whenConstraints.length) indeterminate = true;
            else issue("missing-choice", descendant, `choice '${descendant.name}' requires one case`);
          }
          continue;
        }
        if (descendant.kind === "case") continue;
        checkAbsentRequirements(descendant);
      }
    }
  }

  function checkList(child: CompiledSchemaNode, entries: Element[]): void {
    const keyNames = (child.properties.key?.[0]?.argument ?? "").split(/\s+/).filter(Boolean);
    const seenKeys = new Set<string>();
    if (keyNames.length) {
      for (const entry of entries) {
        const keyElements = keyNames.map(name =>
          Array.from(entry.childNodes).find(candidate => isElement(candidate)
            && candidate.localName === name && candidate.namespaceURI === child.namespace));
        if (keyElements.some(key => key === undefined)) {
          issue("missing-key", child, `entry of list '${child.name}' requires keys ${keyNames.join(" ")}`);
        } else {
          const signature = keyElements.map(key => (key as Element).textContent ?? "").join("\u0000");
          if (seenKeys.has(signature)) issue("duplicate-key", child, `duplicate key combination in list '${child.name}'`);
          seenKeys.add(signature);
        }
      }
    }
    checkUnique(child, entries);
  }

  /**
   * RFC 7950 section 7.8.3: each argument of `unique` is a whitespace list of
   * descendant paths; the constraint is violated only when two entries have
   * identical values for ALL referenced leafs, and only entries where every
   * referenced leaf exists participate in the check.
   */
  const uniqueStepsCache = new WeakMap<CompiledSchemaNode, { argument: string; subPaths: { namespace: string | undefined; name: string }[][] }[]>();
  function checkUnique(child: CompiledSchemaNode, entries: Element[]): void {
    const statements = (child.properties.unique ?? []).filter(statement => statement.argument?.trim());
    if (!statements.length) return;
    let parsed = uniqueStepsCache.get(child);
    if (!parsed) {
      const prefixes = documentNamespacePrefixes(schema, child.declaredIn || child.module);
      parsed = statements.map(statement => ({
        argument: statement.argument!,
        subPaths: statement.argument!.trim().split(/\s+/).map(subPath => subPath.split("/").map(step => {
          const separator = step.indexOf(":");
          const prefix = separator >= 0 ? step.slice(0, separator) : undefined;
          const name = separator >= 0 ? step.slice(separator + 1) : step;
          return { namespace: prefix !== undefined ? prefixes[prefix] : child.namespace, name };
        })),
      }));
      uniqueStepsCache.set(child, parsed);
    }
    for (const statement of parsed) {
      const seen = new Set<string>();
      for (const entry of entries) {
        const values: string[] = [];
        let complete = true;
        for (const steps of statement.subPaths) {
          let current: Element | undefined = entry;
          for (const step of steps) {
            if (!current) { complete = false; break; }
            current = Array.from(current.childNodes).find(candidate => isElement(candidate)
              && candidate.localName === step.name && candidate.namespaceURI === step.namespace) as Element | undefined;
          }
          if (!current) { complete = false; break; }
          values.push(current.textContent ?? "");
        }
        if (!complete) continue;
        const signature = values.join("\u0000");
        if (seen.has(signature)) {
          issue("unique-violation", child, `unique '${statement.argument}' is violated in list '${child.name}'`);
          break;
        }
        seen.add(signature);
      }
    }
  }

  // require-instance lives on the `type` statement (refine copies land on the node's properties).
  const requireInstanceDisabled = (node: CompiledSchemaNode): boolean =>
    (node.type ? childOf(node.type, "require-instance")?.argument : undefined) === "false"
    || node.properties["require-instance"]?.[0]?.argument === "false";

  function checkLeafrefs(element: Element, schemaNode: CompiledSchemaNode): void {
    if (schemaNode.resolvedType === "leafref" && !requireInstanceDisabled(schemaNode)) {
      const targets = resolveLeafref(schemaNode, element);
      if (targets === undefined) {
        // A path that cannot even be compiled (constraint referencing an
        // unresolvable QName of its declaring module) leaves the constraint
        // undecidable: indeterminate, not dangling.
        if (leafrefPathStatementOf(schemaNode)) indeterminate = true;
      } else if (targets.length === 0) {
        issue("leafref-dangling", schemaNode, `leafref '${schemaNode.path}' does not resolve in the instance`);
      }
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") { checkLeafrefs(element, child); continue; }
      for (const entry of elementsOf(element, child)) checkLeafrefs(entry, child);
    }
  }

  function checkInstanceIdentifiers(element: Element, schemaNode: CompiledSchemaNode, store: Document): void {
    if (schemaNode.resolvedType === "instance-identifier" && schemaNode.kind === "leaf") {
      const value = element.textContent ?? "";
      const requireInstance = !requireInstanceDisabled(schemaNode);
      const parsed = parseInstanceIdentifier(value, element);
      if (!parsed.ok) {
        issue("instance-identifier-invalid", schemaNode, `instance-identifier '${schemaNode.path}' is not a valid instance-identifier: ${parsed.reason}`);
      } else {
        const schemaError = validateInstanceIdentifierSchema(schema, parsed.steps, requireInstance ? schemaNode : undefined);
        if (schemaError) {
          issue("instance-identifier-invalid", schemaNode, `instance-identifier '${schemaNode.path}' is not valid for the schema: ${schemaError}`);
        } else if (requireInstance && !resolvesInstanceIdentifier(store, parsed.steps, schema)) {
          issue("instance-identifier-dangling", schemaNode, `instance-identifier of '${schemaNode.path}' does not resolve in the instance`);
        }
      }
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") { checkInstanceIdentifiers(element, child, store); continue; }
      for (const entry of elementsOf(element, child)) checkInstanceIdentifiers(entry, child, store);
    }
  }

  // Validate one shared accessible datastore (RFC 7950 §6.4.1): defaults are
  // injected, config-false state data is filtered when requested, and absolute
  // instance-identifiers can resolve siblings under a transport wrapper.
  const rawTop = instance.documentElement;
  if (!rawTop) return { status: indeterminate ? "indeterminate" : "valid", issues };
  if (cancelledNow()) cancelled = true;
  const roots = schema.roots.filter(root => root.kind !== "choice" && root.kind !== "case" && (includeState || root.config));
  const hasDataRoot = roots.some(root => rawTop.localName === root.name && rawTop.namespaceURI === root.namespace || elementsOf(rawTop, root).length > 0);
  if (!cancelled && hasDataRoot) {
    const accessible = buildAccessibleTree(schema, instance, { context: includeState ? "datastore-state" : "datastore-config" });
    let accessibleTop: Element = accessible.document.documentElement!;
    const graft = options.parentReferenceGraft;
    // RFC 8528 §4: the graft is for XPath evaluation only. Instance-identifier
    // resolution must see the jail alone, so a twin jail-only document keeps
    // the grafted nodes invisible to it.
    let instanceIdentifierStore: Document | undefined;
    if (graft && graft.children.length > 0) {
      // the graft is injected as top-level nodes next to the jail root under
      // a synthetic transport wrapper (the same pattern as RFC 7950 §5.3),
      // so relative paths reach the grafted nodes through the jail's parent
      // steps while structural validation still only walks the jail. Grafted
      // nodes are never structurally validated.
      instanceIdentifierStore = accessible.document.implementation.createDocument(null, "", null);
      instanceIdentifierStore.appendChild(accessible.document.importNode(accessibleTop, true));
      // RFC 8528 §4: the graft is XPath-only — the mounted must/when libraries
      // resolve instance-identifier values (and deref()) against the twin.
      evaluatorOptions.instanceIdentifierStore = instanceIdentifierStore;
      const wrapper = accessible.document.createElementNS("urn:ietf:params:xml:ns:netconf:base:1.0", "data");
      accessible.document.removeChild(accessibleTop);
      wrapper.appendChild(accessibleTop);
      for (const child of Array.from(graft.children)) {
        wrapper.appendChild(accessible.document.importNode(child, true));
      }
      accessible.document.appendChild(wrapper);
      // RFC 8528 §4 (option 1): jail evaluations anchor at the wrapper — absolute
      // paths see jail + graft as top-level nodes; upward steps traverse it.
      evaluatorOptions.virtualRoot = wrapper;
      accessibleTop = wrapper;
    }
    for (const root of roots) {
      if (cancelled) break;
      const present = accessibleTop.localName === root.name && accessibleTop.namespaceURI === root.namespace
        ? [accessibleTop]
        : elementsOf(accessibleTop, root);
      for (const entry of present) {
        if (cancelled) break;
        checkLeafrefs(entry, root);
        checkInstanceIdentifiers(entry, root, instanceIdentifierStore ?? accessible.document);
        visitElement(entry, root);
      }
    }
  }
  // RFC 8528 §3.3: data under a mount point that the parent schema does not
  // define is invisible to the accessible tree (it drops unmatched elements),
  // so it is detected on the original instance document instead. The walk
  // mirrors the schema tree, so nested mount points are covered.
  const walkMountPoints = (schemaNode: CompiledSchemaNode, element: Element): void => {
    if (schemaNode.mountPoint) {
      const unmatched = unmatchedMountPointChildren(element, schemaNode);
      if (unmatched.length) reportUnmatchedMountPointData(schemaNode, element, unmatched);
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") {
        for (const member of child.children) {
          if (member.kind === "case") {
            for (const caseMember of member.children) {
              for (const entry of elementsOf(element, caseMember)) walkMountPoints(caseMember, entry);
            }
          } else {
            for (const entry of elementsOf(element, member)) walkMountPoints(member, entry);
          }
        }
        continue;
      }
      for (const entry of elementsOf(element, child)) walkMountPoints(child, entry);
    }
  };
  if (!cancelled) {
    const top = instance.documentElement;
    if (top) {
      for (const root of roots) {
        const entries = top.localName === root.name && top.namespaceURI === root.namespace
          ? [top]
          : Array.from(top.childNodes).filter((child): child is Element =>
            isElement(child) && child.localName === root.name && child.namespaceURI === root.namespace);
        for (const entry of entries) walkMountPoints(root, entry);
      }
    }
  }
  // Cancellation replaces the verdict: a partial tree walk says nothing about
  // the whole instance, so the status is indeterminate and `cancelled` says why.
  return cancelled
    ? { status: "indeterminate", issues: [...issues, ...pendingIssues, { code: "cancelled", path: "/", message: "Validation was cancelled before completion." }] }
    : { status: issues.length ? "invalid" : indeterminate ? "indeterminate" : "valid", issues: [...issues, ...pendingIssues] };
}

/** One node step of an RFC 7950 instance-identifier (section 9.13): a node
 *  name plus key/value predicates; a `.` predicate key addresses leaf-lists. */
interface QualifiedInstanceName { localName: string; namespace: string }
type IdentifierPredicate =
  | { kind: "key"; key: QualifiedInstanceName | "."; value: string }
  | { kind: "position"; position: number };
interface IdentifierStep {
  name: QualifiedInstanceName;
  predicates: IdentifierPredicate[];
}

type ParsedIdentifier =
  | { ok: true; steps: IdentifierStep[] }
  | { ok: false; reason: string };

type ParsedStep =
  | { ok: true; step: IdentifierStep }
  | { ok: false; reason: string };

/**
 * Parse the instance-identifier lexical form: a root-anchored path of node
 * names with `[key = value]` or `[. = value]` predicates. Every QName must
 * have a prefix declared on the instance-identifier element (RFC 7950 §9.13.2).
 * Values may be quoted; unquoted values stop at path/predicate delimiters.
 */
function parseInstanceIdentifier(value: string, context: Element): ParsedIdentifier {
  if (!value.startsWith("/")) return { ok: false, reason: "must start with '/'" };
  const segments = splitTopLevel(value);
  if (!segments) return { ok: false, reason: "unbalanced brackets or quotes" };
  const steps: IdentifierStep[] = [];
  for (const segment of segments.slice(1)) {
    const parsed = parseStep(segment, context);
    if (!parsed.ok) return parsed;
    steps.push(parsed.step);
  }
  if (!steps.length) return { ok: false, reason: "path has no node steps" };
  return { ok: true, steps };
}

/** Split on `/` outside brackets and quotes, keeping empty head before the leading slash. */
function splitTopLevel(value: string): string[] | undefined {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | null = null;
  for (const ch of value) {
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; current += ch; continue; }
    if (ch === "[") { depth++; current += ch; continue; }
    if (ch === "]") { depth--; if (depth < 0) return undefined; current += ch; continue; }
    if (ch === "/" && depth === 0) { parts.push(current); current = ""; continue; }
    current += ch;
  }
  if (quote || depth !== 0) return undefined;
  parts.push(current);
  return parts;
}

function parseStep(segment: string, context: Element): ParsedStep {
  const bracketStart = segment.indexOf("[");
  const name = bracketStart >= 0 ? segment.slice(0, bracketStart) : segment;
  const qualifiedName = resolveInstanceQName(name, context);
  if (!qualifiedName) return { ok: false, reason: `invalid or unbound qualified node name '${name}'` };
  const predicates: IdentifierPredicate[] = [];
  let rest = segment.slice(name.length);
  while (rest.length) {
    if (!rest.startsWith("[")) return { ok: false, reason: `malformed predicate in '${segment}'` };
    const end = closingBracket(rest);
    if (end < 0) return { ok: false, reason: "unbalanced brackets" };
    const predicate = parsePredicate(rest.slice(1, end));
    if (!predicate.ok) return predicate;
    if (predicate.kind === "position") predicates.push(predicate);
    else if (predicate.key === ".") predicates.push({ kind: "key", key: ".", value: predicate.value });
    else {
      const key = resolveInstanceQName(predicate.key, context);
      if (!key) return { ok: false, reason: `invalid or unbound predicate name '${predicate.key}'` };
      predicates.push({ kind: "key", key, value: predicate.value });
    }
    rest = rest.slice(end + 1);
  }
  const positions = predicates.filter(predicate => predicate.kind === "position");
  const leafListValues = predicates.filter(predicate => predicate.kind === "key" && predicate.key === ".");
  if ((positions.length && predicates.length !== 1) || (leafListValues.length && predicates.length !== 1)) {
    return { ok: false, reason: `incompatible predicates in '${segment}'` };
  }
  const keys = predicates.filter((predicate): predicate is Extract<IdentifierPredicate, { kind: "key" }> =>
    predicate.kind === "key" && predicate.key !== ".");
  const keyNames = keys.map(predicate => {
    const key = predicate.key as QualifiedInstanceName;
    return `${key.namespace}\0${key.localName}`;
  });
  if (new Set(keyNames).size !== keyNames.length) return { ok: false, reason: `duplicate key predicate in '${segment}'` };
  return { ok: true, step: { name: qualifiedName, predicates } };
}

function resolveInstanceQName(value: string, context: Element): QualifiedInstanceName | undefined {
  const match = value.match(/^([A-Za-z_][\w.-]*):([A-Za-z_][\w.-]*)$/);
  if (!match) return undefined;
  const namespace = context.lookupNamespaceURI(match[1]!);
  return namespace ? { localName: match[2]!, namespace } : undefined;
}

/** Validate each step and its predicate form against the compiled schema (§9.13). */
function validateInstanceIdentifierSchema(
  schema: CompiledYangSchema,
  steps: IdentifierStep[],
  referenceNode?: CompiledSchemaNode,
): string | undefined {
  let candidates = schemaDataNodes(schema.roots);
  for (const [index, step] of steps.entries()) {
    const matches = candidates.filter(candidate =>
      candidate.name === step.name.localName && candidate.namespace === step.name.namespace);
    if (matches.length !== 1) return `node '${step.name.localName}' is not a unique schema node`;
    const node = matches[0]!;
    const predicates = step.predicates;
    if (node.kind === "list") {
      const keys = schemaListKeys(schema, node);
      if (keys === undefined) return `list '${node.name}' has an unresolvable key definition`;
      if (keys.length === 0) {
        if (predicates.length !== 1 || predicates[0]?.kind !== "position") {
          return `list '${node.name}' without keys requires one positional predicate`;
        }
      } else {
        const actual = predicates.filter((predicate): predicate is Extract<IdentifierPredicate, { kind: "key" }> =>
          predicate.kind === "key" && predicate.key !== ".");
        if (actual.length !== predicates.length || actual.length !== keys.length ||
            keys.some(key => !actual.some(predicate => sameQualifiedName(predicate.key as QualifiedInstanceName, key)))) {
          return `list '${node.name}' requires one equality predicate for every key`;
        }
      }
    } else if (node.kind === "leaf-list") {
      if (predicates.length !== 1 || predicates[0]?.kind !== "key" || predicates[0].key !== ".") {
        return `leaf-list '${node.name}' requires one value predicate`;
      }
    } else if (predicates.length) {
      return `node '${node.name}' does not allow predicates`;
    }
    if (index === steps.length - 1 && referenceNode?.config && !node.config) {
      return "a configuration instance-identifier cannot reference state data";
    }
    candidates = schemaDataNodes(node.children);
  }
  return undefined;
}

function schemaDataNodes(nodes: readonly CompiledSchemaNode[]): CompiledSchemaNode[] {
  return nodes.flatMap(node => node.kind === "choice" || node.kind === "case"
    ? schemaDataNodes(node.children)
    : [node]);
}

function schemaListKeys(schema: CompiledYangSchema, list: CompiledSchemaNode): QualifiedInstanceName[] | undefined {
  const prefixes = documentNamespacePrefixes(schema, list.declaredIn);
  const resolved = list.keys.map(key => {
    const colon = key.indexOf(":");
    if (colon < 0) return { localName: key, namespace: list.namespace };
    const namespace = prefixes[key.slice(0, colon)];
    return namespace ? { localName: key.slice(colon + 1), namespace } : undefined;
  });
  if (resolved.some(key => key === undefined)) return undefined;
  const keys = resolved as QualifiedInstanceName[];
  const children = schemaDataNodes(list.children);
  return keys.every(key => children.some(child => child.kind === "leaf" &&
    child.name === key.localName && child.namespace === key.namespace)) ? keys : undefined;
}

function sameQualifiedName(left: QualifiedInstanceName, right: QualifiedInstanceName): boolean {
  return left.localName === right.localName && left.namespace === right.namespace;
}

/** Index (within a string starting at `[`) of the matching `]`, honoring quotes. */
function closingBracket(text: string): number {
  let quote: string | null = null;
  for (let index = 1; index < text.length; index++) {
    const ch = text[index]!;
    if (quote) {
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === "'" || ch === '"') { quote = ch; continue; }
    if (ch === "]") return index;
  }
  return -1;
}

type ParsedPredicate =
  | { ok: true; kind: "key"; key: string | "."; value: string }
  | { ok: true; kind: "position"; position: number }
  | { ok: false; reason: string };

function parsePredicate(text: string): ParsedPredicate {
  const positional = text.match(/^\s*([1-9][0-9]*)\s*$/);
  if (positional) {
    const position = Number(positional[1]);
    return Number.isSafeInteger(position)
      ? { ok: true, kind: "position", position }
      : { ok: false, reason: `positional predicate is outside the safe integer range '[${text}]'` };
  }
  const match = text.match(
    /^\s*([A-Za-z_][\w.-]*:[A-Za-z_][\w.-]*|\.)\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*$/,
  );
  if (!match) return { ok: false, reason: `malformed predicate '[${text}]'` };
  const raw = match[2] ?? "";
  const quoted = raw.length > 1 && ((raw.startsWith('"') && raw.endsWith('"')) || (raw.startsWith("'") && raw.endsWith("'")));
  const value = quoted ? raw.slice(1, -1).replace(/\\(.)/g, "$1") : raw.trim();
  return { ok: true, kind: "key", key: match[1]!, value };
}

/** Resolve parsed steps against the instance document by expanded QName. */
function resolvesInstanceIdentifier(instance: Document, steps: IdentifierStep[], schema: CompiledYangSchema): boolean {
  let current: Element | undefined;
  const documentRoot = instance.documentElement;
  const isDataRoot = documentRoot && schemaDataNodes(schema.roots).some(root =>
    root.name === documentRoot.localName && root.namespace === documentRoot.namespaceURI);
  let siblings: Element[] = documentRoot
    ? isDataRoot
      ? [documentRoot]
      : Array.from(documentRoot.childNodes).filter((node): node is Element => node.nodeType === 1)
    : [];
  for (const step of steps) {
    const matches = siblings.filter(element => matchesQualifiedName(element, step.name));
    const positional = step.predicates.find(predicate => predicate.kind === "position");
    const selected = positional
      ? (step.predicates.length === 1 ? matches[positional.position - 1] : undefined)
      : matches.filter(element => matchPredicates(element, step.predicates));
    if (!selected || (Array.isArray(selected) ? selected.length !== 1 : false)) return false;
    current = Array.isArray(selected) ? selected[0] : selected;
    if (!current) return false;
    siblings = Array.from(current.childNodes).filter((node): node is Element => node.nodeType === 1);
  }
  return current !== undefined;
}

function matchesQualifiedName(element: Element, name: QualifiedInstanceName): boolean {
  return element.localName === name.localName && (element.namespaceURI ?? "") === name.namespace;
}

function matchPredicates(element: Element, predicates: IdentifierPredicate[]): boolean {
  // Check each supplied equality here. Whether a list needs every key
  // predicate is a schema-aware check and remains outside this helper.
  for (const predicate of predicates) {
    if (predicate.kind === "position") return false;
    if (predicate.key === ".") {
      if ((element.textContent ?? "") !== predicate.value) return false;
      continue;
    }
    const predicateKey = predicate.key;
    const key = Array.from(element.childNodes).find(child => child.nodeType === 1 &&
      matchesQualifiedName(child as Element, predicateKey)) as Element | undefined;
    if (!key || (key.textContent ?? "") !== predicate.value) return false;
  }
  return true;
}
