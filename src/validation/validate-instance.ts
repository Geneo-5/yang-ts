import { CompiledSchemaNode, CompiledYangSchema } from "../yang/compiler.js";
import { childOf } from "../yang/parser.js";
import { createConstraintEvaluator } from "../xpath/evaluate-constraints.js";
import {
  createLeafrefResolver,
  leafrefPathStatementOf,
} from "../xpath/yang-functions.js";
import { buildAccessibleTree } from "../xpath/accessible-tree.js";
import { createSchemaMountJail, isElement } from "./schema-mount.js";
import {
  parseInstanceIdentifier,
  validateInstanceIdentifierSchema,
  resolvesInstanceIdentifier,
} from "./instance-identifier.js";
import { createTreeWalker, elementsOf } from "./tree-walk.js";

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
  resolveMountedSchema(
    mountPoint: CompiledSchemaNode,
    instance: Document,
  ): Promise<MountedSchemaResult | undefined> | MountedSchemaResult | undefined;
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
  const evaluatorOptions: {
    instanceIdentifierStore?: Document;
    virtualRoot?: Element;
  } = {};
  const evaluator = createConstraintEvaluator(schema, evaluatorOptions);
  // Reads evaluatorOptions lazily per call — the graft block below sets both
  // the twin store and the wrapper before the walk runs.
  const resolveLeafref = createLeafrefResolver(schema, evaluatorOptions);
  const computeDeadlineAt = (
    options: InstanceValidationOptions,
  ): number | undefined =>
    options.deadlineAt ??
    (options.deadlineMs !== undefined
      ? Date.now() + options.deadlineMs
      : undefined);
  const deadlineAt = computeDeadlineAt(options);

  /** A spent wall-clock budget behaves like an aborted signal at every check. */
  const cancelledNow = (): boolean =>
    Boolean(options.signal?.aborted) ||
    (deadlineAt !== undefined && Date.now() >= deadlineAt);
  const issues: ValidationIssue[] = [];
  // RFC 8528 §3.3: pending issues report an unavailable mount point without
  // affecting the verdict — they keep the status `indeterminate`, never
  // `invalid`.
  const pendingIssues: ValidationIssue[] = [];
  let indeterminate = false;
  let cancelled = false;

  const pushIssue = (issue: ValidationIssue): void => {
    issues.push(issue);
  };
  const pushPending = (issue: ValidationIssue): void => {
    pendingIssues.push(issue);
  };
  const issue = (
    code: ValidationIssueCode,
    schemaNode: CompiledSchemaNode,
    message: string,
  ): void => {
    pushIssue({ code, path: schemaNode.path, message });
  };
  const pendingIssue = (
    code: ValidationIssueCode,
    schemaNode: CompiledSchemaNode,
    message: string,
  ): void => {
    pushPending({ code, path: schemaNode.path, message });
  };

  // RFC 8528 jail — extracted to ./schema-mount.ts; channels route its shaped
  // issues back into this run's lists, `validate` is the recursion target.
  const { unmatchedMountPointChildren, reportUnmatchedMountPointData } =
    createSchemaMountJail({
      instance,
      schema,
      options,
      deadlineAt,
      channels: {
        pushIssue,
        pushPending,
        markIndeterminate: () => {
          indeterminate = true;
        },
      },
      validate: validateDataTree,
    });

  // Structural walk — extracted to ./tree-walk.ts; channels route its shaped
  // issues back into this run's lists.
  const treeWalker = createTreeWalker({
    schema,
    instance,
    includeState,
    evaluator,
    cancelledNow,
    channels: {
      issue,
      pendingIssue,
      markIndeterminate: () => {
        indeterminate = true;
      },
      markCancelled: () => {
        cancelled = true;
      },
    },
  });

  // require-instance lives on the `type` statement (refine copies land on the node's properties).
  const requireInstanceDisabled = (node: CompiledSchemaNode): boolean =>
    (node.type
      ? childOf(node.type, "require-instance")?.argument
      : undefined) === "false" ||
    node.properties["require-instance"]?.[0]?.argument === "false";

  function checkLeafrefs(
    element: Element,
    schemaNode: CompiledSchemaNode,
  ): void {
    if (
      schemaNode.resolvedType === "leafref" &&
      !requireInstanceDisabled(schemaNode)
    ) {
      const targets = resolveLeafref(schemaNode, element);
      if (targets === undefined) {
        // A path that cannot even be compiled (constraint referencing an
        // unresolvable QName of its declaring module) leaves the constraint
        // undecidable: indeterminate, not dangling.
        if (leafrefPathStatementOf(schemaNode)) {
          indeterminate = true;
        }
      } else if (targets.length === 0) {
        issue(
          "leafref-dangling",
          schemaNode,
          `leafref '${schemaNode.path}' does not resolve in the instance`,
        );
      }
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") {
        checkLeafrefs(element, child);
        continue;
      }
      for (const entry of elementsOf(element, child)) {
        checkLeafrefs(entry, child);
      }
    }
  }

  const validateParsedIdentifier = (
    value: string,
    schemaNode: CompiledSchemaNode,
    element: Element,
    store: Document,
    requireInstance: boolean,
  ): void => {
    const parsed = parseInstanceIdentifier(value, element);
    if (!parsed.ok) {
      issue(
        "instance-identifier-invalid",
        schemaNode,
        `instance-identifier '${schemaNode.path}' is not a valid instance-identifier: ${parsed.reason}`,
      );
      return;
    }
    const schemaError = validateInstanceIdentifierSchema(
      schema,
      parsed.steps,
      requireInstance ? schemaNode : undefined,
    );
    if (schemaError) {
      issue(
        "instance-identifier-invalid",
        schemaNode,
        `instance-identifier '${schemaNode.path}' is not valid for the schema: ${schemaError}`,
      );
      return;
    }
    if (
      requireInstance &&
      !resolvesInstanceIdentifier(store, parsed.steps, schema)
    ) {
      issue(
        "instance-identifier-dangling",
        schemaNode,
        `instance-identifier of '${schemaNode.path}' does not resolve in the instance`,
      );
    }
  };

  function checkInstanceIdentifiers(
    element: Element,
    schemaNode: CompiledSchemaNode,
    store: Document,
  ): void {
    if (
      schemaNode.resolvedType === "instance-identifier" &&
      schemaNode.kind === "leaf"
    ) {
      validateParsedIdentifier(
        element.textContent ?? "",
        schemaNode,
        element,
        store,
        !requireInstanceDisabled(schemaNode),
      );
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") {
        checkInstanceIdentifiers(element, child, store);
        continue;
      }
      for (const entry of elementsOf(element, child)) {
        checkInstanceIdentifiers(entry, child, store);
      }
    }
  }

  // Validate one shared accessible datastore (RFC 7950 §6.4.1): defaults are
  // injected, config-false state data is filtered when requested, and absolute
  // instance-identifiers can resolve siblings under a transport wrapper.
  const rawTop = instance.documentElement;
  if (!rawTop) {
    return { status: indeterminate ? "indeterminate" : "valid", issues };
  }
  if (cancelledNow()) {
    cancelled = true;
  }
  const roots = schema.roots.filter(
    (root) =>
      root.kind !== "choice" &&
      root.kind !== "case" &&
      (includeState || root.config),
  );
  const hasDataRoot = roots.some(
    (root) =>
      (rawTop.localName === root.name &&
        rawTop.namespaceURI === root.namespace) ||
      elementsOf(rawTop, root).length > 0,
  );
  // RFC 8528 §4: the graft is for XPath evaluation only. Instance-identifier
  // resolution must see the jail alone, so a twin jail-only document keeps
  // the grafted nodes invisible to it.
  const applyGraft = (
    accessible: { document: Document },
    graft: Element | undefined,
  ): {
    accessibleTop: Element;
    instanceIdentifierStore: Document | undefined;
  } => {
    let accessibleTop: Element = accessible.document.documentElement!;
    let twin: Document | undefined;
    if (graft && graft.children.length > 0) {
      // the graft is injected as top-level nodes next to the jail root under
      // a synthetic transport wrapper (the same pattern as RFC 7950 §5.3),
      // so relative paths reach the grafted nodes through the jail's parent
      // steps while structural validation still only walks the jail. Grafted
      // nodes are never structurally validated.
      twin = accessible.document.implementation.createDocument(null, "", null);
      twin.appendChild(accessible.document.importNode(accessibleTop, true));
      // RFC 8528 §4: the graft is XPath-only — the mounted must/when libraries
      // resolve instance-identifier values (and deref()) against the twin.
      evaluatorOptions.instanceIdentifierStore = twin;
      const wrapper = accessible.document.createElementNS(
        "urn:ietf:params:xml:ns:netconf:base:1.0",
        "data",
      );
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
    return { accessibleTop, instanceIdentifierStore: twin };
  };

  const presentEntries = (
    accessibleTop: Element,
    root: CompiledSchemaNode,
  ): Element[] =>
    accessibleTop.localName === root.name &&
    accessibleTop.namespaceURI === root.namespace
      ? [accessibleTop]
      : elementsOf(accessibleTop, root);

  const visitRootEntries = (accessibleTop: Element, store: Document): void => {
    for (const root of roots) {
      if (cancelled) {
        break;
      }
      for (const entry of presentEntries(accessibleTop, root)) {
        if (cancelled) {
          break;
        }
        checkLeafrefs(entry, root);
        checkInstanceIdentifiers(entry, root, store);
        treeWalker.visitElement(entry, root);
      }
    }
  };

  if (!cancelled && hasDataRoot) {
    const accessible = buildAccessibleTree(schema, instance, {
      context: includeState ? "datastore-state" : "datastore-config",
    });
    const { accessibleTop, instanceIdentifierStore } = applyGraft(
      accessible,
      options.parentReferenceGraft,
    );
    visitRootEntries(
      accessibleTop,
      instanceIdentifierStore ?? accessible.document,
    );
  }
  // RFC 8528 §3.3: data under a mount point that the parent schema does not
  // define is invisible to the accessible tree (it drops unmatched elements),
  // so it is detected on the original instance document instead. The walk
  // mirrors the schema tree, so nested mount points are covered.
  const walkChoiceMembers = (
    element: Element,
    child: CompiledSchemaNode,
  ): void => {
    for (const member of child.children) {
      if (member.kind === "case") {
        for (const caseMember of member.children) {
          for (const entry of elementsOf(element, caseMember)) {
            walkMountPoints(caseMember, entry);
          }
        }
      } else {
        for (const entry of elementsOf(element, member)) {
          walkMountPoints(member, entry);
        }
      }
    }
  };

  const walkMountPoints = (
    schemaNode: CompiledSchemaNode,
    element: Element,
  ): void => {
    if (schemaNode.mountPoint) {
      const unmatched = unmatchedMountPointChildren(element, schemaNode);
      if (unmatched.length) {
        reportUnmatchedMountPointData(schemaNode, element);
      }
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") {
        walkChoiceMembers(element, child);
        continue;
      }
      for (const entry of elementsOf(element, child)) {
        walkMountPoints(child, entry);
      }
    }
  };
  const mountEntryEntries = (
    top: Element,
    root: CompiledSchemaNode,
  ): Element[] =>
    top.localName === root.name && top.namespaceURI === root.namespace
      ? [top]
      : Array.from(top.childNodes).filter(
          (child): child is Element =>
            isElement(child) &&
            child.localName === root.name &&
            child.namespaceURI === root.namespace,
        );

  const detectUnmatchedMountData = (): void => {
    if (cancelled) {
      return;
    }
    const top = instance.documentElement;
    if (!top) {
      return;
    }
    for (const root of roots) {
      for (const entry of mountEntryEntries(top, root)) {
        walkMountPoints(root, entry);
      }
    }
  };

  detectUnmatchedMountData();
  // Cancellation replaces the verdict: a partial tree walk says nothing about
  // the whole instance, so the status is indeterminate and `cancelled` says why.
  const finalResult = (): InstanceValidationResult => {
    if (cancelled) {
      return {
        status: "indeterminate",
        issues: [
          ...issues,
          ...pendingIssues,
          {
            code: "cancelled",
            path: "/",
            message: "Validation was cancelled before completion.",
          },
        ],
      };
    }
    return {
      status: issues.length
        ? "invalid"
        : indeterminate
          ? "indeterminate"
          : "valid",
      issues: [...issues, ...pendingIssues],
    };
  };

  return finalResult();
}
