import { YangStatement } from "../yang/ast.js";
import { childOf, childrenOf } from "../yang/parser.js";
import { CompiledSchemaNode, CompiledYangSchema } from "../yang/compiler.js";
import {
  createConstraintEvaluator,
  ConstraintEvaluation,
} from "../xpath/evaluate-constraints.js";
import {
  buildAccessibleTree,
  schemaNodeChainByPath,
  flattenDataChildren,
} from "../xpath/accessible-tree.js";

/**
 * Verdict of one candidate value: allowed, blocked, or indeterminate (unevaluable).
 * @public
 */
export type CandidateStatus = "allowed" | "blocked" | "indeterminate";
/**
 * The finite domain a candidate list comes from: enum, bits, boolean, or none (free-form).
 * @public
 */
export type CandidateDomain = "enum" | "bits" | "boolean" | "none";

/**
 * One machine-readable reason a candidate is not cleanly allowed (must/when unmet, or constraint unevaluable).
 * @public
 */
export interface CandidateReason {
  /** Machine-readable reason code (must-unmet / when-unmet / constraint-indeterminate). */
  code: "must-unmet" | "when-unmet" | "constraint-indeterminate";
  /** Human-readable reason message. */
  message: string;
  /** The must/when statement that produced this reason. */
  source: YangStatement;
}

/** The verdict for a single candidate value, with every reason attached.
 *
 * @public
 */
export interface CandidateEvaluation {
  /** The candidate value itself. */
  value: string;
  /** allowed / blocked / indeterminate. */
  status: CandidateStatus;
  /** Machine-readable reasons attached to a verdict that is not cleanly allowed. */
  reasons: CandidateReason[];
}

/**
 * The outcome for one schema node: its bare path, domain and evaluated
 * candidates.
 * @public
 */
export interface CandidateResult {
  /** Bare schema path of the evaluated node. */
  path: string;
  /** Finite domain kind (enum / bits / boolean / none). */
  domain: CandidateDomain;
  /** Per-candidate evaluations in domain order. */
  candidates: CandidateEvaluation[];
}

/**
 * Options for `evaluateCandidates`: bits base selection, cooperative
 * cancellation and a wall-clock budget.
 * @public
 */
export interface CandidateOptions {
  /**
   * Base selection for `bits` domains: each candidate bit is toggled into this
   * selection before the constraints are evaluated against the resulting value.
   */
  bitsSelection?: readonly string[];
  /**
   * Cooperative cancellation: an aborted signal leaves every candidate
   * `indeterminate` with a `constraint-indeterminate` reason instead of
   * evaluating constraints on a stopped consumer's behalf.
   */
  signal?: AbortSignal;
  /** Wall-clock budget over the whole evaluation; exceeded, every remaining candidate turns indeterminate. */
  deadlineMs?: number;
}

export interface FiniteDomain {
  /** Finite domain kind (enum / bits / boolean / none). */
  domain: CandidateDomain;
  /** Candidate values, in declaration order. */
  values: string[];
  /** RFC 7950 §9.7.4 bit positions (explicit or implied) for `bits` domains. */
  positions?: ReadonlyMap<string, number>;
}

/**
 * Candidate values of a finite domain (enumeration, bits, boolean): the base
 * type's declarations filtered by restrictions along the typedef chain.
 * Restriction legality is checked by the compiler, so a restriction here only
 * ever narrows the base set.
 */
/** Base-type declarations filtered by restrictions along the typedef chain. */
function restrictedValues(
  layers: readonly YangStatement[],
  baseTypeName: string,
  keyword: "enum" | "bit",
): string[] {
  let baseIndex = -1;
  for (let index = layers.length - 1; index >= 0; index--) {
    if (layers[index]?.argument === baseTypeName) {
      baseIndex = index;
      break;
    }
  }
  if (baseIndex < 0) {
    return [];
  }
  let values = childrenOf(layers[baseIndex]!, keyword).map(
    (option) => option.argument ?? "",
  );
  for (let index = baseIndex - 1; index >= 0; index--) {
    const restricted = childrenOf(layers[index]!, keyword).map(
      (option) => option.argument ?? "",
    );
    if (restricted.length) {
      const allowed = new Set(restricted);
      values = values.filter((value) => allowed.has(value));
    }
  }
  return values;
}

/** RFC 7950 §9.7.4 bit positions (explicit or implied) for a `bits` layer. */
function bitsPositions(layers: readonly YangStatement[]): Map<string, number> {
  // RFC 7950 §9.7.4: a bit without an explicit `position` is one greater
  // than its predecessor (0 for the first); canonical form joins selections
  // ordered by position.
  let baseIndex = -1;
  for (let index = layers.length - 1; index >= 0; index--) {
    if (layers[index]!.argument === "bits") {
      baseIndex = index;
      break;
    }
  }
  const positions = new Map<string, number>();
  let next = 0;
  for (const bit of childrenOf(layers[baseIndex]!, "bit")) {
    const declared = childOf(bit, "position")?.argument;
    if (declared !== undefined && /^\d+$/.test(declared)) {
      next = Number(declared);
    }
    positions.set(bit.argument ?? "", next);
    next++;
  }
  return positions;
}

export function finiteDomainOf(node: CompiledSchemaNode): FiniteDomain {
  const layers: YangStatement[] = [
    ...(node.type ? [node.type] : []),
    ...node.typedefChain
      .map((typedef) => childOf(typedef, "type"))
      .filter((t): t is YangStatement => t !== undefined),
  ];
  if (!layers.length) {
    return { domain: "none", values: [] };
  }
  // RFC 7950 §9.6.4/§9.7.4: values whose `if-feature` is disabled left the
  // effective schema at compile time; they are not candidate/option values.
  const disabledValues = new Set(node.featureDisabledValues ?? []);
  const enums = restrictedValues(layers, "enumeration", "enum").filter(
    (value) => !disabledValues.has(value),
  );
  if (enums.length) {
    return { domain: "enum", values: enums };
  }
  const bits = restrictedValues(layers, "bits", "bit").filter(
    (value) => !disabledValues.has(value),
  );
  if (bits.length) {
    return { domain: "bits", values: bits, positions: bitsPositions(layers) };
  }
  if (layers[layers.length - 1]!.argument === "boolean") {
    return { domain: "boolean", values: ["true", "false"] };
  }
  return { domain: "none", values: [] };
}

/** One parsed path segment: the (predicate-stripped) name plus key predicates for list entries. */
interface PathSegment {
  name: string;
  predicates: ReadonlyArray<{ key: string; value: string }>;
}

/**
 * Split a schema path into segments: key predicates such as `[name='core']`
 * are parsed off the segment name and kept for entry targeting; choice/case
 * segments stay in place so positional alignment with the schema chain is kept.
 */
function parsePathSegments(path: string): PathSegment[] {
  return path
    .split("/")
    .filter(Boolean)
    .map((part) => {
      const predicates: Array<{ key: string; value: string }> = [];
      const name = part.replace(/\[([^\[\]]+)\]/g, (_match, inner: string) => {
        const predicate = /^([\w.:-]+)\s*=\s*(?:'([^']*)'|"([^"]*)")\s*$/.exec(
          inner.trim(),
        );
        if (predicate) {
          predicates.push({
            key: predicate[1]!,
            value: predicate[2] ?? predicate[3] ?? "",
          });
        }
        return "";
      });
      return { name, predicates };
    });
}

/** Does `entry` satisfy every key predicate of a list segment? Key leaves hang directly under the entry. */
function entryMatches(
  entry: Element,
  listNode: CompiledSchemaNode,
  predicates: ReadonlyArray<{ key: string; value: string }>,
): boolean {
  return predicates.every(({ key, value }) => {
    const namespace =
      listNode.children.find((child) => child.name === key)?.namespace ??
      listNode.namespace;
    return Array.from(entry.childNodes).some(
      (child) =>
        child.nodeType === 1 &&
        (child as Element).localName === key &&
        (child as Element).namespaceURI === namespace &&
        (child as Element).textContent === value,
    );
  });
}

/**
 * Locate the instance element for the schema node chain, walking from the
 * root through path segments that are present, checking each segment against
 * ITS OWN schema namespace (augmented segments carry another module's
 * namespace). Key predicates select a specific list entry; without them the
 * first matching entry is used. When the element itself is absent (typically
 * a leaf gated by a `when`), returns the parent that would hold it so
 * candidates can be probed with a placeholder. `ancestors` mirrors
 * `dataNodes` positionally up to the deepest located segment.
 */
/** Direct children of `current` that are elements named/namespaced like `schemaNode`. */
function matchingChildren(
  current: Element,
  schemaNode: CompiledSchemaNode,
): Element[] {
  return Array.from(current.childNodes).filter(
    (child): child is Element =>
      child.nodeType === 1 &&
      (child as Element).localName === schemaNode.name &&
      (child as Element).namespaceURI === schemaNode.namespace,
  );
}

/** Pick the matching entry: the one satisfying every key predicate, or the first. */
function chooseEntry(
  matches: Element[],
  schemaNode: CompiledSchemaNode,
  predicates: ReadonlyArray<{ key: string; value: string }>,
): Element | undefined {
  return predicates.length
    ? matches.find((entry) => entryMatches(entry, schemaNode, predicates))
    : matches[0];
}

/** Verdict on the document element against the first data node: matched, predicate-miss, or a transport wrapper. */
function topSegmentVerdict(
  top: Element,
  dataNodes: readonly CompiledSchemaNode[],
  segments: readonly PathSegment[],
): "matched" | "predicate-miss" | "wrapper" {
  if (
    top.localName !== dataNodes[0]!.name ||
    top.namespaceURI !== dataNodes[0]!.namespace
  ) {
    return "wrapper";
  }
  if (!entryMatches(top, dataNodes[0]!, segments[0]?.predicates ?? [])) {
    return "predicate-miss";
  }
  return "matched";
}

/** Walk the remaining segments from `current`; returns the located element/parent. */
function walkSegments(
  current: Element,
  index: number,
  dataNodes: readonly CompiledSchemaNode[],
  segments: readonly PathSegment[],
  ancestors: Element[],
): { element?: Element; parent?: Element; ancestors: Element[] } {
  for (; index < dataNodes.length; index++) {
    const schemaNode = dataNodes[index]!;
    const matches = matchingChildren(current, schemaNode);
    if (!matches.length) {
      // A missing middle segment means the target context does not exist.
      return index === dataNodes.length - 1
        ? { parent: current, ancestors }
        : { ancestors };
    }
    const predicates = segments[index]?.predicates ?? [];
    const chosen = chooseEntry(matches, schemaNode, predicates);
    if (!chosen) {
      return { ancestors };
    }
    ancestors.push(chosen);
    current = chosen;
  }
  return { element: current, ancestors };
}

function locateElement(
  instance: Document,
  dataNodes: readonly CompiledSchemaNode[],
  segments: readonly PathSegment[],
): { element?: Element; parent?: Element; ancestors: Element[] } {
  const top = instance.documentElement;
  if (!top || !dataNodes.length) {
    return { ancestors: [] };
  }
  const ancestors: Element[] = [];
  const verdict = topSegmentVerdict(top, dataNodes, segments);
  if (verdict === "predicate-miss") {
    return { ancestors: [] };
  }
  let current: Element;
  let index: number;
  if (verdict === "matched") {
    current = top;
    index = 1;
    ancestors.push(top);
  } else {
    // The document element is a wrapper (e.g. `<data>`): every segment is a descendant.
    current = top;
    index = 0;
  }
  return walkSegments(current, index, dataNodes, segments, ancestors);
}

function classify(evaluation: {
  kind: "must" | "when";
  expression: string;
  status: string;
  source: YangStatement;
}): {
  status: "blocked" | "indeterminate";
  reason: CandidateReason;
} {
  if (evaluation.status === "indeterminate") {
    return {
      status: "indeterminate",
      reason: {
        code: "constraint-indeterminate",
        message: `${evaluation.kind} '${evaluation.expression}' could not be evaluated for this value`,
        source: evaluation.source,
      },
    };
  }
  return {
    status: "blocked",
    reason: {
      code: evaluation.kind === "must" ? "must-unmet" : "when-unmet",
      message: `${evaluation.kind} '${evaluation.expression}' is not satisfied by this value`,
      source: evaluation.source,
    },
  };
}

/**
 * Evaluate every finite-domain candidate (enum, bits, boolean) of a schema
 * node against a concrete instance document: the candidate value replaces the
 * element's content, the compiled `must`/`when` constraints are re-evaluated,
 * and unmet constraints block the candidate. An unevaluable `must` — one that
 * depends on data outside the document or uses an unsupported function —
 * leaves the candidate indeterminate instead of filtering it statically.
 * Constraints of ancestors and present siblings that reference the node see
 * the candidate value too. Absent (typically when-gated) leaves are probed
 * with a temporary placeholder; every candidate carries per-constraint
 * reasons with the declaring statement as source. All probing happens on a
 * private clone — the caller's document is never touched (and key
 * predicates, choice/case segments and foreign namespaces locate the node).
 */
/** Cancellation reason attached to every candidate once the budget/signal is spent. */
function cancelReason(node: CompiledSchemaNode): CandidateReason {
  return {
    code: "constraint-indeterminate",
    message: "Candidate evaluation was cancelled",
    source: node.source,
  };
}

/** RFC 6991: the canonical bits lexical form joins the selection ordered by bit position (matching canonicalFormOf), not alphabetically. */
function testedValue(
  domain: FiniteDomain,
  bitsSelection: readonly string[],
  value: string,
): string {
  if (domain.domain !== "bits") {
    return value;
  }
  return Array.from(new Set([...bitsSelection, value]))
    .sort(
      (left, right) =>
        (domain.positions?.get(left) ?? Number.MAX_SAFE_INTEGER) -
        (domain.positions?.get(right) ?? Number.MAX_SAFE_INTEGER),
    )
    .join(" ");
}

/** Evaluation boundary deadline (RFC 7950 §6.4.1): a single XPath cannot be interrupted mid-expression; the boundary check keeps total probing cheap. */
function makeSpentCheck(options: CandidateOptions): () => boolean {
  const deadline =
    options.deadlineMs === undefined
      ? undefined
      : { startedAt: Date.now(), limit: options.deadlineMs };
  return (): boolean =>
    Boolean(options.signal?.aborted) ||
    (deadline !== undefined &&
      Date.now() - deadline.startedAt >= deadline.limit);
}

/** Context element for probing: the located element, or a temporary placeholder appended to the located parent. */
function setupCandidateContext(
  working: Document,
  located: { element?: Element; parent?: Element; ancestors: Element[] },
  node: CompiledSchemaNode,
): { placeholder: Element | undefined; context: Element } {
  let placeholder: Element | undefined;
  let context = located.element;
  if (!context && located.parent) {
    placeholder = working.createElementNS(node.namespace, node.name);
    located.parent.appendChild(placeholder);
    context = placeholder;
  }
  return { placeholder, context: context as Element };
}

/** Constraints that also depend on the node: every located ancestor (its own element in the chain) plus, at the parent level, present siblings other than the node itself. */
function dependentElements(
  located: { element?: Element; parent?: Element; ancestors: Element[] },
  dataNodes: readonly CompiledSchemaNode[],
  node: CompiledSchemaNode,
): Element[] {
  const dependents: Element[] = [];
  const ownIndex = located.element ? dataNodes.length - 1 : -1;
  located.ancestors.forEach((element, index) => {
    if (index !== ownIndex) {
      dependents.push(element);
    }
  });
  const parentNode =
    dataNodes[
      located.element ? dataNodes.length - 2 : located.ancestors.length - 1
    ];
  const parentElement = located.element?.parentElement ?? located.parent;
  if (parentNode && parentElement) {
    for (const sibling of flattenDataChildren(parentNode.children)) {
      if (sibling === node) {
        continue;
      }
      const siblingElement = Array.from(parentElement.childNodes).find(
        (child) =>
          child.nodeType === 1 &&
          (child as Element).localName === sibling.name &&
          (child as Element).namespaceURI === sibling.namespace,
      ) as Element | undefined;
      if (siblingElement) {
        dependents.push(siblingElement);
      }
    }
  }
  return dependents;
}

/** Evaluate one finite-domain candidate against the working tree. */
function evaluateOneCandidate(
  value: string,
  domain: FiniteDomain,
  bitsSelection: readonly string[],
  context: Element,
  evaluator: ReturnType<typeof createConstraintEvaluator>,
  dependents: readonly Element[],
  node: CompiledSchemaNode,
  spent: () => boolean,
): CandidateEvaluation {
  if (spent()) {
    return {
      value,
      status: "indeterminate" as const,
      reasons: [cancelReason(node)],
    };
  }
  context.textContent = testedValue(domain, bitsSelection, value);
  let status: CandidateStatus = "allowed";
  const reasons: CandidateReason[] = [];
  const record = (evaluation: ConstraintEvaluation): void => {
    if (evaluation.status === "met") {
      return;
    }
    const { status: classification, reason } = classify(evaluation);
    // An unevaluable constraint is a stronger signal than a false one: the
    // candidate must not be filtered out statically, only flagged.
    status =
      classification === "indeterminate"
        ? "indeterminate"
        : status === "indeterminate"
          ? "indeterminate"
          : "blocked";
    reasons.push(reason);
  };
  for (const evaluation of evaluator.evaluateNode(context)) {
    record(evaluation);
  }
  for (const element of dependents) {
    for (const evaluation of evaluator.evaluateNode(element)) {
      record(evaluation);
    }
  }
  return { value, status, reasons };
}

/** Evaluate every candidate value of a node against must/when constraints — allowed, blocked or indeterminate, never silently passed.
 * @remarks
 * Evaluates which choice/case candidates apply at `path` in `instance`.
 *
 * @param schema - The compiled schema whose nodes carry the constraints.
 * @param instance - The XML `Document` providing the instance context.
 * @param path - The schema path of the node whose candidates are evaluated.
 * @param options - Candidate evaluation options.
 * @returns The candidate verdict: allowed, blocked or indeterminate values with reasons.
 *
 * @example
 * ```ts
 * const result = evaluateCandidates(schema, xmlDocument, '/top/gate');
 * ```
 *
 * @public
 */
export function evaluateCandidates(
  schema: CompiledYangSchema,
  instance: Document,
  path: string,
  options: CandidateOptions = {},
): CandidateResult {
  const chain = schemaNodeChainByPath(schema, path);
  const node = chain?.[chain.length - 1];
  if (!node) {
    return { path, domain: "none", candidates: [] };
  }
  const domain = finiteDomainOf(node);
  if (domain.domain === "none") {
    return { path, domain: domain.domain, candidates: [] };
  }

  const dataNodes = chain.filter(
    (node) => node.kind !== "choice" && node.kind !== "case",
  );
  const segments = parsePathSegments(path);

  // Evaluate on the accessible tree buildAccessibleTree produces a fresh
  // document from the instance (defaults materialized, caller's document
  // untouched): no candidate value, no placeholder ever reaches the caller's
  // document, not even via an exceptional constraint.
  const working = buildAccessibleTree(schema, instance, {
    context: "datastore-config",
  }).document;
  const evaluator = createConstraintEvaluator(schema);
  const located = locateElement(working, dataNodes, segments);
  if (!located.element && !located.parent) {
    // No context in the document at all: candidates cannot be classified.
    return {
      path,
      domain: domain.domain,
      candidates: domain.values.map((value) => ({
        value,
        status: "indeterminate" as const,
        reasons: [] as CandidateReason[],
      })),
    };
  }

  const { placeholder, context } = setupCandidateContext(
    working,
    located,
    node,
  );
  // Constraints that also depend on the node: every located ancestor (its own
  // element in the chain) plus, at the parent level, present siblings other
  // than the node itself. The node's own constraints are added separately in
  // the candidate loop.
  const dependents = dependentElements(located, dataNodes, node);
  const bitsSelection = options.bitsSelection ?? [];
  const spent = makeSpentCheck(options);

  const candidates = domain.values.map((value) =>
    evaluateOneCandidate(
      value,
      domain,
      bitsSelection,
      context,
      evaluator,
      dependents,
      node,
      spent,
    ),
  );

  if (placeholder) {
    placeholder.parentElement?.removeChild(placeholder);
  }
  return { path, domain: domain.domain, candidates };
}
