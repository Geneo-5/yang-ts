import { CompiledSchemaNode, CompiledYangSchema, documentNamespacePrefixes } from "../yang/compiler.js";
import { childOf } from "../yang/parser.js";
import { createConstraintEvaluator } from "../xpath/evaluate-constraints.js";
import { createLeafrefResolver, leafrefPathStatementOf } from "../xpath/yang-functions.js";
import { buildAccessibleTree } from "../xpath/accessible-tree.js";
import { createSchemaMountJail, isElement } from "./schema-mount.js";
import { parseInstanceIdentifier, validateInstanceIdentifierSchema, resolvesInstanceIdentifier } from "./instance-identifier.js";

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

  const pushIssue = (issue: ValidationIssue): void => { issues.push(issue); };
  const pushPending = (issue: ValidationIssue): void => { pendingIssues.push(issue); };
  const issue = (code: ValidationIssueCode, schemaNode: CompiledSchemaNode, message: string): void => {
    pushIssue({ code, path: schemaNode.path, message });
  };
  const pendingIssue = (code: ValidationIssueCode, schemaNode: CompiledSchemaNode, message: string): void => {
    pushPending({ code, path: schemaNode.path, message });
  };

  // RFC 8528 jail — extracted to ./schema-mount.ts; channels route its shaped
  // issues back into this run's lists, `validate` is the recursion target.
  const { unmatchedMountPointChildren, reportUnmatchedMountPointData } =
    createSchemaMountJail({
      instance, schema, options, deadlineAt,
      channels: { pushIssue, pushPending, markIndeterminate: () => { indeterminate = true; } },
      validate: validateDataTree,
    });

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
      if (unmatched.length) reportUnmatchedMountPointData(schemaNode, element);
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
