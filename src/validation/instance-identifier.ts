/**
 * RFC 7950 §9.13 instance-identifier parsing, schema validation and
 * resolution, extracted from validate-instance.ts (ROADMAP: split the
 * monolithic validateDataTree closure). Pure lexical/schema work with no
 * closure state — no injected dependencies.
 */
import {
  CompiledSchemaNode,
  CompiledYangSchema,
  documentNamespacePrefixes,
} from "../yang/compiler.js";

/** One node step of an RFC 7950 instance-identifier (section 9.13): a node
 *  name plus key/value predicates; a `.` predicate key addresses leaf-lists. */
export interface QualifiedInstanceName {
  localName: string;
  namespace: string;
}
export type IdentifierPredicate =
  | { kind: "key"; key: QualifiedInstanceName | "."; value: string }
  | { kind: "position"; position: number };
export interface IdentifierStep {
  name: QualifiedInstanceName;
  predicates: IdentifierPredicate[];
}

export type ParsedIdentifier =
  { ok: true; steps: IdentifierStep[] } | { ok: false; reason: string };

export type ParsedStep =
  { ok: true; step: IdentifierStep } | { ok: false; reason: string };

/**
 * Parse the instance-identifier lexical form: a root-anchored path of node
 * names with `[key = value]` or `[. = value]` predicates. Every QName must
 * have a prefix declared on the instance-identifier element (RFC 7950 §9.13.2).
 * Values may be quoted; unquoted values stop at path/predicate delimiters.
 */
export function parseInstanceIdentifier(
  value: string,
  context: Element,
): ParsedIdentifier {
  if (!value.startsWith("/")) {
    return { ok: false, reason: "must start with '/'" };
  }
  const segments = splitTopLevel(value);
  if (!segments) {
    return { ok: false, reason: "unbalanced brackets or quotes" };
  }
  const steps: IdentifierStep[] = [];
  for (const segment of segments.slice(1)) {
    const parsed = parseStep(segment, context);
    if (!parsed.ok) {
      return parsed;
    }
    steps.push(parsed.step);
  }
  if (!steps.length) {
    return { ok: false, reason: "path has no node steps" };
  }
  return { ok: true, steps };
}

/** Advance one character through the top-level split; undefined when brackets go negative. */
function stepSplitChar(
  state: { current: string; quote: string | null; depth: number },
  ch: string,
):
  | {
      state: { current: string; quote: string | null; depth: number };
      pushed?: string;
    }
  | undefined {
  let { current, quote, depth } = state;
  if (quote) {
    current += ch;
    if (ch === quote) {
      quote = null;
    }
    return { state: { current, quote, depth } };
  }
  if (ch === "'" || ch === '"') {
    quote = ch;
    current += ch;
    return { state: { current, quote, depth } };
  }
  if (ch === "[") {
    depth++;
    current += ch;
    return { state: { current, quote, depth } };
  }
  if (ch === "]") {
    depth--;
    if (depth < 0) {
      return undefined;
    }
    current += ch;
    return { state: { current, quote, depth } };
  }
  if (ch === "/" && depth === 0) {
    return { state: { current: "", quote, depth }, pushed: current };
  }
  current += ch;
  return { state: { current, quote, depth } };
}

/** Push one parsed predicate; undefined on success, a rejection on failure. */
function pushIdentifierPredicate(
  predicates: IdentifierPredicate[],
  predicate: ParsedPredicate & { ok: true },
  context: Element,
): { ok: false; reason: string } | undefined {
  if (predicate.kind === "position") {
    predicates.push(predicate);
    return undefined;
  }
  if (predicate.key === ".") {
    predicates.push({ kind: "key", key: ".", value: predicate.value });
    return undefined;
  }
  const key = resolveInstanceQName(predicate.key, context);
  if (!key) {
    return {
      ok: false,
      reason: `invalid or unbound predicate name '${predicate.key}'`,
    };
  }
  predicates.push({ kind: "key", key, value: predicate.value });
  return undefined;
}

/** Compatibility and duplicate-key checks for a step's predicate list. */
function validateIdentifierPredicates(
  segment: string,
  predicates: IdentifierPredicate[],
): { ok: false; reason: string } | undefined {
  const positions = predicates.filter(
    (predicate) => predicate.kind === "position",
  );
  const leafListValues = predicates.filter(
    (predicate) => predicate.kind === "key" && predicate.key === ".",
  );
  if (
    (positions.length && predicates.length !== 1) ||
    (leafListValues.length && predicates.length !== 1)
  ) {
    return { ok: false, reason: `incompatible predicates in '${segment}'` };
  }
  const keys = predicates.filter(
    (predicate): predicate is Extract<IdentifierPredicate, { kind: "key" }> =>
      predicate.kind === "key" && predicate.key !== ".",
  );
  const keyNames = keys.map((predicate) => {
    const key = predicate.key as QualifiedInstanceName;
    return `${key.namespace}\0${key.localName}`;
  });
  if (new Set(keyNames).size !== keyNames.length) {
    return { ok: false, reason: `duplicate key predicate in '${segment}'` };
  }
  return undefined;
}

/** Validate equality predicates against a list's resolved keys. */
function validateListPredicates(
  node: CompiledSchemaNode,
  predicates: IdentifierPredicate[],
  keys: QualifiedInstanceName[],
): string | undefined {
  if (keys.length === 0) {
    if (predicates.length !== 1 || predicates[0]?.kind !== "position") {
      return `list '${node.name}' without keys requires one positional predicate`;
    }
    return undefined;
  }
  const actual = predicates.filter(
    (predicate): predicate is Extract<IdentifierPredicate, { kind: "key" }> =>
      predicate.kind === "key" && predicate.key !== ".",
  );
  if (
    actual.length !== predicates.length ||
    actual.length !== keys.length ||
    keys.some(
      (key) =>
        !actual.some((predicate) =>
          sameQualifiedName(predicate.key as QualifiedInstanceName, key),
        ),
    )
  ) {
    return `list '${node.name}' requires one equality predicate for every key`;
  }
  return undefined;
}

/** Validate the single value predicate a leaf-list requires. */
function validateLeafListPredicates(
  node: CompiledSchemaNode,
  predicates: IdentifierPredicate[],
): string | undefined {
  if (
    predicates.length !== 1 ||
    predicates[0]?.kind !== "key" ||
    predicates[0].key !== "."
  ) {
    return `leaf-list '${node.name}' requires one value predicate`;
  }
  return undefined;
}

/** Configuration identifiers may not reference state data. */
function referenceConfigViolation(
  index: number,
  steps: IdentifierStep[],
  referenceNode: CompiledSchemaNode | undefined,
  node: CompiledSchemaNode,
): string | undefined {
  if (index === steps.length - 1 && referenceNode?.config && !node.config) {
    return "a configuration instance-identifier cannot reference state data";
  }
  return undefined;
}

/** Select the matching element(s) for one step. */
function selectStepElement(
  siblings: Element[],
  step: IdentifierStep,
): Element | Element[] | undefined {
  const matches = siblings.filter((element) =>
    matchesQualifiedName(element, step.name),
  );
  const positional = step.predicates.find(
    (predicate) => predicate.kind === "position",
  );
  if (positional) {
    return step.predicates.length === 1
      ? matches[positional.position - 1]
      : undefined;
  }
  return matches.filter((element) => matchPredicates(element, step.predicates));
}

/** Split on `/` outside brackets and quotes, keeping empty head before the leading slash. */
function splitTopLevel(value: string): string[] | undefined {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: string | null = null;
  for (const ch of value) {
    const next = stepSplitChar({ current, quote, depth }, ch);
    if (!next) {
      return undefined;
    }
    ({ current, quote, depth } = next.state);
    if (next.pushed !== undefined) {
      parts.push(next.pushed);
    }
  }
  if (quote || depth !== 0) {
    return undefined;
  }
  parts.push(current);
  return parts;
}

function parseStep(segment: string, context: Element): ParsedStep {
  const bracketStart = segment.indexOf("[");
  const name = bracketStart >= 0 ? segment.slice(0, bracketStart) : segment;
  const qualifiedName = resolveInstanceQName(name, context);
  if (!qualifiedName) {
    return {
      ok: false,
      reason: `invalid or unbound qualified node name '${name}'`,
    };
  }
  const predicates: IdentifierPredicate[] = [];
  let rest = segment.slice(name.length);
  while (rest.length) {
    if (!rest.startsWith("[")) {
      return { ok: false, reason: `malformed predicate in '${segment}'` };
    }
    const end = closingBracket(rest);
    if (end < 0) {
      return { ok: false, reason: "unbalanced brackets" };
    }
    const predicate = parsePredicate(rest.slice(1, end));
    if (!predicate.ok) {
      return predicate;
    }
    const rejected = pushIdentifierPredicate(predicates, predicate, context);
    if (rejected) {
      return rejected;
    }
    rest = rest.slice(end + 1);
  }
  const invalid = validateIdentifierPredicates(segment, predicates);
  if (invalid) {
    return invalid;
  }
  return { ok: true, step: { name: qualifiedName, predicates } };
}

function resolveInstanceQName(
  value: string,
  context: Element,
): QualifiedInstanceName | undefined {
  const match = value.match(/^([A-Za-z_][\w.-]*):([A-Za-z_][\w.-]*)$/);
  if (!match) {
    return undefined;
  }
  const namespace = context.lookupNamespaceURI(match[1]!);
  return namespace ? { localName: match[2]!, namespace } : undefined;
}

/** Validate each step and its predicate form against the compiled schema (§9.13). */
export function validateInstanceIdentifierSchema(
  schema: CompiledYangSchema,
  steps: IdentifierStep[],
  referenceNode?: CompiledSchemaNode,
): string | undefined {
  let candidates = schemaDataNodes(schema.roots);
  for (const [index, step] of steps.entries()) {
    const matches = candidates.filter(
      (candidate) =>
        candidate.name === step.name.localName &&
        candidate.namespace === step.name.namespace,
    );
    if (matches.length !== 1) {
      return `node '${step.name.localName}' is not a unique schema node`;
    }
    const node = matches[0]!;
    const predicates = step.predicates;
    let error: string | undefined;
    if (node.kind === "list") {
      const keys = schemaListKeys(schema, node);
      if (keys === undefined) {
        return `list '${node.name}' has an unresolvable key definition`;
      }
      error = validateListPredicates(node, predicates, keys);
    } else if (node.kind === "leaf-list") {
      error = validateLeafListPredicates(node, predicates);
    } else if (predicates.length) {
      error = `node '${node.name}' does not allow predicates`;
    }
    if (error) {
      return error;
    }
    const referenceError = referenceConfigViolation(
      index,
      steps,
      referenceNode,
      node,
    );
    if (referenceError) {
      return referenceError;
    }
    candidates = schemaDataNodes(node.children);
  }
  return undefined;
}

function schemaDataNodes(
  nodes: readonly CompiledSchemaNode[],
): CompiledSchemaNode[] {
  return nodes.flatMap((node) =>
    node.kind === "choice" || node.kind === "case"
      ? schemaDataNodes(node.children)
      : [node],
  );
}

function schemaListKeys(
  schema: CompiledYangSchema,
  list: CompiledSchemaNode,
): QualifiedInstanceName[] | undefined {
  const prefixes = documentNamespacePrefixes(schema, list.declaredIn);
  const resolved = list.keys.map((key) => {
    const colon = key.indexOf(":");
    if (colon < 0) {
      return { localName: key, namespace: list.namespace };
    }
    const namespace = prefixes[key.slice(0, colon)];
    return namespace
      ? { localName: key.slice(colon + 1), namespace }
      : undefined;
  });
  if (resolved.some((key) => key === undefined)) {
    return undefined;
  }
  const keys = resolved as QualifiedInstanceName[];
  const children = schemaDataNodes(list.children);
  return keys.every((key) =>
    children.some(
      (child) =>
        child.kind === "leaf" &&
        child.name === key.localName &&
        child.namespace === key.namespace,
    ),
  )
    ? keys
    : undefined;
}

function sameQualifiedName(
  left: QualifiedInstanceName,
  right: QualifiedInstanceName,
): boolean {
  return (
    left.localName === right.localName && left.namespace === right.namespace
  );
}

/** Index (within a string starting at `[`) of the matching `]`, honoring quotes. */
function closingBracket(text: string): number {
  let quote: string | null = null;
  for (let index = 1; index < text.length; index++) {
    const ch = text[index]!;
    if (quote) {
      if (ch === quote) {
        quote = null;
      }
      continue;
    }
    if (ch === "'" || ch === '"') {
      quote = ch;
      continue;
    }
    if (ch === "]") {
      return index;
    }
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
      : {
          ok: false,
          reason: `positional predicate is outside the safe integer range '[${text}]'`,
        };
  }
  const match = text.match(
    /^\s*([A-Za-z_][\w.-]*:[A-Za-z_][\w.-]*|\.)\s*=\s*("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*')\s*$/,
  );
  if (!match) {
    return { ok: false, reason: `malformed predicate '[${text}]'` };
  }
  const raw = match[2] ?? "";
  const quoted =
    raw.length > 1 &&
    ((raw.startsWith('"') && raw.endsWith('"')) ||
      (raw.startsWith("'") && raw.endsWith("'")));
  const value = quoted ? raw.slice(1, -1).replace(/\\(.)/g, "$1") : raw.trim();
  return { ok: true, kind: "key", key: match[1]!, value };
}

/** Resolve parsed steps against the instance document by expanded QName. */
export function resolvesInstanceIdentifier(
  instance: Document,
  steps: IdentifierStep[],
  schema: CompiledYangSchema,
): boolean {
  let current: Element | undefined;
  const documentRoot = instance.documentElement;
  const isDataRoot =
    documentRoot &&
    schemaDataNodes(schema.roots).some(
      (root) =>
        root.name === documentRoot.localName &&
        root.namespace === documentRoot.namespaceURI,
    );
  let siblings: Element[] = documentRoot
    ? isDataRoot
      ? [documentRoot]
      : Array.from(documentRoot.childNodes).filter(
          (node): node is Element => node.nodeType === 1,
        )
    : [];
  for (const step of steps) {
    const selected = selectStepElement(siblings, step);
    if (!selected || (Array.isArray(selected) && selected.length !== 1)) {
      return false;
    }
    current = Array.isArray(selected) ? selected[0] : selected;
    if (!current) {
      return false;
    }
    siblings = Array.from(current.childNodes).filter(
      (node): node is Element => node.nodeType === 1,
    );
  }
  return current !== undefined;
}

function matchesQualifiedName(
  element: Element,
  name: QualifiedInstanceName,
): boolean {
  return (
    element.localName === name.localName &&
    (element.namespaceURI ?? "") === name.namespace
  );
}

function matchPredicates(
  element: Element,
  predicates: IdentifierPredicate[],
): boolean {
  // Check each supplied equality here. Whether a list needs every key
  // predicate is a schema-aware check and remains outside this helper.
  for (const predicate of predicates) {
    if (predicate.kind === "position") {
      return false;
    }
    if (predicate.key === ".") {
      if ((element.textContent ?? "") !== predicate.value) {
        return false;
      }
      continue;
    }
    const predicateKey = predicate.key;
    const key = Array.from(element.childNodes).find(
      (child) =>
        child.nodeType === 1 &&
        matchesQualifiedName(child as Element, predicateKey),
    ) as Element | undefined;
    if (!key || (key.textContent ?? "") !== predicate.value) {
      return false;
    }
  }
  return true;
}
