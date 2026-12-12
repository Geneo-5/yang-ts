/**
 * Structural tree walk — the choice/case-walking and cardinality/mandatory
 * cluster extracted from `validateDataTree` (ROADMAP audit backlog: one
 * extraction per change). Owns the element selectors (`elementsOf` /
 * `choiceMemberElements` / `choiceEntries`), the mutually recursive
 * `visitElement` / `visitChoiceNodes` / `visitChildNode` family, and the
 * cardinality / mandatory / unique jails; every dependency arrives through
 * `TreeWalkDeps` — no module-level state, no back-reference to the validator
 * except the injected channels.
 */
import {
  documentNamespacePrefixes,
  type CompiledSchemaNode,
  type CompiledYangSchema,
} from "../yang/compiler.js";
import type { ConstraintEvaluator } from "../xpath/evaluate-constraints.js";
import { isElement } from "./schema-mount.js";
import type { ValidationIssueCode } from "./validate-instance.js";

/** Direct children of `element` carrying the schema node's name and namespace. */
export function elementsOf(
  element: Element,
  schemaNode: CompiledSchemaNode,
): Element[] {
  return Array.from(element.childNodes).filter(
    (child): child is Element =>
      isElement(child) &&
      child.localName === schemaNode.name &&
      child.namespaceURI === schemaNode.namespace,
  );
}

export interface TreeWalkChannels {
  issue: (
    code: ValidationIssueCode,
    schemaNode: CompiledSchemaNode,
    message: string,
  ) => void;
  pendingIssue: (
    code: ValidationIssueCode,
    schemaNode: CompiledSchemaNode,
    message: string,
  ) => void;
  markIndeterminate: () => void;
  markCancelled: () => void;
}

export interface TreeWalkDeps {
  schema: CompiledYangSchema;
  instance: Document;
  includeState: boolean;
  evaluator: ConstraintEvaluator;
  cancelledNow: () => boolean;
  channels: TreeWalkChannels;
}

export interface TreeWalker {
  visitElement: (element: Element, schemaNode: CompiledSchemaNode) => void;
}

export function createTreeWalker(deps: TreeWalkDeps): TreeWalker {
  const { schema, instance, includeState, evaluator, cancelledNow, channels } =
    deps;
  const { issue, pendingIssue, markIndeterminate, markCancelled } = channels;

  // A choice member may itself be a choice (RFC 7950 §7.9.2): its elements
  // are its nested case members', not an element of its own name.
  const choiceMemberElements = (
    element: Element,
    member: CompiledSchemaNode,
  ): Element[] =>
    member.kind === "choice"
      ? choiceEntries(element, member)
      : elementsOf(element, member);
  const choiceEntries = (
    element: Element,
    choice: CompiledSchemaNode,
  ): Element[] =>
    choice.children
      .flatMap((caseNode) =>
        caseNode.kind === "case" ? caseNode.children : [caseNode],
      )
      .filter((child) => child.kind !== "case")
      .flatMap((child) => choiceMemberElements(element, child));

  function reportEvaluations(
    element: Element,
    schemaNode: CompiledSchemaNode,
  ): void {
    for (const evaluation of evaluator.evaluateNode(element)) {
      if (evaluation.pending) {
        // RFC 8528 §4 (decision (c)): the expression steps into a mount point —
        // indeterminate with a pending issue, never an invalid verdict.
        pendingIssue(
          evaluation.pending.code,
          schemaNode,
          evaluation.pending.message,
        );
        markIndeterminate();
        continue;
      }
      if (evaluation.status === "indeterminate") {
        markIndeterminate();
        continue;
      }
      if (evaluation.kind === "must" && evaluation.status === "unmet") {
        issue(
          "must-unmet",
          schemaNode,
          `must '${evaluation.expression}' is not satisfied`,
        );
      }
      if (evaluation.kind === "when" && evaluation.status === "unmet") {
        issue(
          "when-unexpected-node",
          schemaNode,
          `when '${evaluation.expression}' is false for a present node`,
        );
      }
    }
  }

  function visitChildren(
    element: Element,
    schemaNode: CompiledSchemaNode,
  ): void {
    for (const child of schemaNode.children) {
      if (child.kind === "choice") {
        visitChoiceNodes(element, child, true);
        continue;
      }
      if (child.kind === "case") {
        continue;
      }
      visitChildNode(element, child, { enforceAbsentRequirements: true });
    }
  }

  function visitElement(
    element: Element,
    schemaNode: CompiledSchemaNode,
  ): void {
    if (cancelledNow()) {
      markCancelled();
      return;
    }
    reportEvaluations(element, schemaNode);
    visitChildren(element, schemaNode);
  }

  /**
   * RFC 7950 sections 7.9/7.9.2: choice and case hold no instance data; their
   * members sit directly under the parent element, and a case member may
   * itself be a choice whose cases activate only when the enclosing case does.
   * `enforced` is set when the choice is required to have a case selected: at
   * the top level always, and for a nested choice only when its enclosing
   * case is the active one.
   */
  function visitChoiceNodes(
    element: Element,
    choice: CompiledSchemaNode,
    enforced: boolean,
  ): void {
    if (cancelledNow()) {
      markCancelled();
      return;
    }
    for (const caseNode of choice.children) {
      const members = caseNode.kind === "case" ? caseNode.children : [caseNode];
      const active = members.some(
        (member) => choiceMemberElements(element, member).length > 0,
      );
      for (const member of members) {
        visitChildNode(element, member, { enforceAbsentRequirements: active });
      }
    }
    missingChoiceVerdict(element, choice, enforced);
  }

  function missingChoiceVerdict(
    element: Element,
    choice: CompiledSchemaNode,
    enforced: boolean,
  ): void {
    if (!enforced) {
      return;
    }
    if (choiceEntries(element, choice).length) {
      return;
    }
    if (choice.properties.mandatory?.[0]?.argument !== "true") {
      return;
    }
    if (choice.whenConstraints.length) {
      markIndeterminate();
      return;
    }
    issue(
      "missing-choice",
      choice,
      `choice '${choice.name}' requires one case`,
    );
  }

  function visitChildNode(
    element: Element,
    child: CompiledSchemaNode,
    options: { enforceAbsentRequirements: boolean },
  ): void {
    if (child.kind === "choice") {
      // A choice reached through the children walk (nested in a case): its
      // case-exclusivity applies only where its enclosing site is active.
      visitChoiceNodes(element, child, options.enforceAbsentRequirements);
      return;
    }
    const entries = elementsOf(element, child);
    tooManyVerdict(entries, child);
    checkCardinality(entries, child);
    if (!entries.length) {
      // A when-gated node cannot be evaluated on absent data: probe it with
      // a placeholder to learn whether its condition would allow absence.
      if (absentProbeAllows(element, child)) {
        return;
      }
      if (options.enforceAbsentRequirements) {
        checkAbsentRequirements(child);
      }
      return;
    }
    if (child.kind === "list") {
      checkList(child, entries);
    }
    for (const entry of entries) {
      visitElement(entry, child);
    }
  }

  function tooManyVerdict(entries: Element[], child: CompiledSchemaNode): void {
    if (
      entries.length > 1 &&
      child.kind !== "list" &&
      child.kind !== "leaf-list"
    ) {
      issue(
        "too-many-elements",
        child,
        `node '${child.path}' may appear at most once, found ${entries.length}`,
      );
    }
  }

  /** True when the when probe says the absent node may stay absent. */
  function absentProbeAllows(
    element: Element,
    child: CompiledSchemaNode,
  ): boolean {
    if (!child.whenConstraints.length) {
      return false;
    }
    const probe = (element.ownerDocument ?? instance).createElementNS(
      child.namespace,
      child.name,
    );
    element.appendChild(probe);
    try {
      const statuses = evaluator
        .evaluateNode(probe)
        .filter((e) => e.kind === "when")
        .map((e) => e.status);
      if (statuses.every((status) => status === "unmet")) {
        return true;
      }
      if (statuses.some((status) => status === "indeterminate")) {
        markIndeterminate();
        return true;
      }
    } finally {
      element.removeChild(probe);
    }
    return false;
  }

  function checkCardinality(
    entries: Element[],
    child: CompiledSchemaNode,
  ): void {
    const min = child.properties["min-elements"]?.[0]?.argument;
    const max = child.properties["max-elements"]?.[0]?.argument;
    if (min !== undefined && entries.length < Number(min)) {
      issue(
        "too-few-elements",
        child,
        `'${child.path}' needs at least ${min} entries, found ${entries.length}`,
      );
    }
    if (max !== undefined && entries.length > Number(max)) {
      issue(
        "too-many-elements",
        child,
        `'${child.path}' allows at most ${max} entries, found ${entries.length}`,
      );
    }
  }

  function mandatoryVerdict(child: CompiledSchemaNode): void {
    const mandatory = child.properties.mandatory?.[0]?.argument;
    if (
      mandatory === "true" &&
      child.kind !== "list" &&
      child.kind !== "leaf-list"
    ) {
      issue(
        "missing-mandatory",
        child,
        `mandatory node '${child.path}' is absent`,
      );
    }
  }

  function descendantVerdict(descendant: CompiledSchemaNode): void {
    // State nodes are not part of the config datastore's accessible tree:
    // their requirements are unenforceable there.
    if (!includeState && !descendant.config) {
      return;
    }
    if (descendant.kind === "choice") {
      if (descendant.properties.mandatory?.[0]?.argument === "true") {
        if (descendant.whenConstraints.length) {
          markIndeterminate();
        } else {
          issue(
            "missing-choice",
            descendant,
            `choice '${descendant.name}' requires one case`,
          );
        }
      }
      return;
    }
    if (descendant.kind === "case") {
      return;
    }
    checkAbsentRequirements(descendant);
  }

  function containerVerdict(child: CompiledSchemaNode): void {
    // RFC 7950 section 7.6.5: a container without `presence` is conceptually
    // always present, so its absence does not lift its descendants' mandatory
    // requirements. A when-gated node may be legitimately absent: leave the
    // verdict to the when probe. A choice reports missing-choice; its case
    // members' own requirements stay dormant while no case is selected.
    if (child.kind !== "container") {
      return;
    }
    if (child.properties.presence !== undefined) {
      return;
    }
    if (child.whenConstraints.length) {
      return;
    }
    for (const descendant of child.children) {
      descendantVerdict(descendant);
    }
  }

  function checkAbsentRequirements(child: CompiledSchemaNode): void {
    mandatoryVerdict(child);
    containerVerdict(child);
  }

  function checkList(child: CompiledSchemaNode, entries: Element[]): void {
    const keyNames = (child.properties.key?.[0]?.argument ?? "")
      .split(/\s+/)
      .filter(Boolean);
    const seenKeys = new Set<string>();
    if (keyNames.length) {
      for (const entry of entries) {
        const keyElements = keyNames.map((name) =>
          Array.from(entry.childNodes).find(
            (candidate) =>
              isElement(candidate) &&
              candidate.localName === name &&
              candidate.namespaceURI === child.namespace,
          ),
        );
        if (keyElements.some((key) => key === undefined)) {
          issue(
            "missing-key",
            child,
            `entry of list '${child.name}' requires keys ${keyNames.join(" ")}`,
          );
        } else {
          const signature = keyElements
            .map((key) => (key as Element).textContent ?? "")
            .join("\u0000");
          if (seenKeys.has(signature)) {
            issue(
              "duplicate-key",
              child,
              `duplicate key combination in list '${child.name}'`,
            );
          }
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
  const uniqueStepsCache = new WeakMap<
    CompiledSchemaNode,
    {
      argument: string;
      subPaths: { namespace: string | undefined; name: string }[][];
    }[]
  >();
  type UniqueSubPath = { namespace: string | undefined; name: string }[];

  function parseUniqueSteps(
    child: CompiledSchemaNode,
    statements: { argument?: string }[],
    prefixes: Record<string, string>,
  ): { argument: string; subPaths: UniqueSubPath[] }[] {
    return statements.map((statement) => ({
      argument: statement.argument!,
      subPaths: statement
        .argument!.trim()
        .split(/\s+/)
        .map((subPath) =>
          subPath.split("/").map((step) => {
            const separator = step.indexOf(":");
            const prefix =
              separator >= 0 ? step.slice(0, separator) : undefined;
            const name = separator >= 0 ? step.slice(separator + 1) : step;
            return {
              namespace:
                prefix !== undefined ? prefixes[prefix] : child.namespace,
              name,
            };
          }),
        ),
    }));
  }

  /** undefined when any referenced leaf is missing — entry skipped. */
  function signatureFor(
    entry: Element,
    subPaths: UniqueSubPath[],
  ): string | undefined {
    const values: string[] = [];
    for (const steps of subPaths) {
      let current: Element | undefined = entry;
      for (const step of steps) {
        if (!current) {
          return undefined;
        }
        current = Array.from(current.childNodes).find(
          (candidate) =>
            isElement(candidate) &&
            candidate.localName === step.name &&
            candidate.namespaceURI === step.namespace,
        ) as Element | undefined;
      }
      if (!current) {
        return undefined;
      }
      values.push(current.textContent ?? "");
    }
    return values.join("\u0000");
  }

  function checkUnique(child: CompiledSchemaNode, entries: Element[]): void {
    const statements = (child.properties.unique ?? []).filter((statement) =>
      statement.argument?.trim(),
    );
    if (!statements.length) {
      return;
    }
    let parsed = uniqueStepsCache.get(child);
    if (!parsed) {
      const prefixes = documentNamespacePrefixes(
        schema,
        child.declaredIn || child.module,
      );
      parsed = parseUniqueSteps(child, statements, prefixes);
      uniqueStepsCache.set(child, parsed);
    }
    for (const statement of parsed) {
      const seen = new Set<string>();
      for (const entry of entries) {
        const signature = signatureFor(entry, statement.subPaths);
        if (signature === undefined) {
          continue;
        }
        if (seen.has(signature)) {
          issue(
            "unique-violation",
            child,
            `unique '${statement.argument}' is violated in list '${child.name}'`,
          );
          break;
        }
        seen.add(signature);
      }
    }
  }

  return { visitElement };
}
