import { CompiledSchemaNode, CompiledYangSchema } from "../yang/compiler.js";
import { createConstraintEvaluator } from "../xpath/evaluate-constraints.js";
import { createLeafrefResolver } from "../xpath/yang-functions.js";
import { buildAccessibleTree } from "../xpath/accessible-tree.js";
import { createSchemaMountJail } from "./schema-mount.js";
import { createTreeWalker, elementsOf } from "./tree-walk.js";
import { createIdentifierChecks } from "./identifier-checks.js";
import { applyGraft } from "./graft.js";
import { createMountWalk } from "./mount-walk.js";
import { createFinalResult } from "./final-result.js";

/** Machine-readable reason for a validation issue.
 * @public
 */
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

/** One validation finding.
 * @public
 */
export interface ValidationIssue {
  /** Machine-readable issue code. */
  code: ValidationIssueCode;
  /** Schema path of the offending node.
   * @public
   */
  path: string;
  /** Human-readable issue message. */
  message: string;
}

/** Outcome of validating an instance tree against a compiled schema.
 * @public
 */
export interface InstanceValidationResult {
  /** Verdict: valid, invalid or indeterminate. */
  status: "valid" | "invalid" | "indeterminate";
  /** Findings (empty when valid). */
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
 * @public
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
   * @public
   */
  parentReferenceNamespaces?: Readonly<Record<string, string>>;
}

/** Host-injected provider that resolves the mounted schema for a mount point (RFC 8528 §3.3).
 * @public
 */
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

/**
 * Options for `validateDataTree`: state participation, a host-injected
 * mount provider, cooperative cancellation and a wall-clock budget.
 * @public
 */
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
 * @remarks
 * Validates an XML `Document` against a compiled schema. Never throws for invalid data — inspect `result.status` and `result.issues` instead.
 *
 * @param schema - The compiled schema to validate against.
 * @param instance - The XML `Document` to validate.
 * @param options - Validation options (e.g. whether state nodes are included).
 * @returns The validation verdict: status plus issues.
 *
 * @example
 * ```ts
 * const result = validateDataTree(schema, xmlDocument);
 * ```
 *
 * @public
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

  // Identifier checks — extracted to ./identifier-checks.ts; channels route
  // its shaped issues back into this run's lists.
  const { checkLeafrefs, checkInstanceIdentifiers } = createIdentifierChecks({
    schema,
    resolveLeafref,
    channels: {
      issue,
      markIndeterminate: () => {
        indeterminate = true;
      },
    },
  });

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
    // RFC 8528 §4: the graft is for XPath evaluation only. Instance-identifier
    // resolution must see the jail alone, so a twin jail-only document keeps
    // the grafted nodes invisible to it.
    const { accessibleTop, instanceIdentifierStore } = applyGraft(
      accessible,
      options.parentReferenceGraft,
      evaluatorOptions,
    );
    visitRootEntries(
      accessibleTop,
      instanceIdentifierStore ?? accessible.document,
    );
  }
  // Mount-point walk — extracted to ./mount-walk.ts; channels route its
  // shaped reports back into the schema-mount jail's lists.
  const { detectUnmatchedMountData } = createMountWalk({
    roots,
    instance,
    unmatchedMountPointChildren,
    reportUnmatchedMountPointData,
    isCancelled: () => cancelled,
  });

  detectUnmatchedMountData();
  // Cancellation replaces the verdict — extracted to ./final-result.ts.
  const finalResult = createFinalResult({
    issues,
    pendingIssues,
    isCancelled: () => cancelled,
    isIndeterminate: () => indeterminate,
  });

  return finalResult();
}
