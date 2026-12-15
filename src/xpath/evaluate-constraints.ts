import { YangModule, YangStatement } from "../yang/ast.js";
import { childOf, childrenOf } from "../yang/parser.js";
import {
  CompiledSchemaNode,
  CompiledYangSchema,
  documentNamespacePrefixes,
} from "../yang/compiler.js";
import {
  documentNamespace as documentNamespaceOfSchema,
  documentOf as documentOfSchema,
} from "../yang/compiler.js";
import { schemaNodeForElement } from "./accessible-tree.js";
import { compileYangXPath } from "./xpath.js";
import { XPathFunction } from "xpath";
import { createYangFunctionLibrary } from "./yang-functions.js";

/**
 * Outcome of a single `must`/`when` constraint: met, unmet, or indeterminate
 * (mount-point boundary or cancellation).
 * @public
 */
export type ConstraintStatus = "met" | "unmet" | "indeterminate";
/** Outcome of evaluating one `must`/`when` constraint against a node.
 * @public
 */
export interface ConstraintEvaluation {
  /** `must` or `when`. */
  kind: "must" | "when";
  /** The evaluated constraint expression. */
  expression: string;
  /** Verdict: met, unmet or indeterminate. */
  status: ConstraintStatus;
  /** The constraint statement that produced this evaluation. */
  source: YangStatement;
  /** RFC 8528 §4 (decision (c)): the expression steps into a mount point — pending.schema-mount-boundary. */
  pending?: { code: "pending.schema-mount-boundary"; message: string };
}

/**
 * RFC 7950 section 7.5.3: `must` context node is the data node itself;
 * section 7.21.5: `when` context node is the conditional data node itself
 * (augment whens were already attached at their target by the compiler).
 * @public
 */
export interface ConstraintEvaluator {
  /** Evaluate every must/when recorded on the element's compiled schema node. */
  /** Evaluate every must/when recorded on the element's compiled schema node. */
  evaluateNode(element: Element): ConstraintEvaluation[];
}

/**
 * Evaluate compiled `must`/`when` constraints against instance data (typically
 * a tree built with `buildAccessibleTree`). Expressions compile per declaring
 * module prefix map and evaluate with the RFC 7950 function library; failures
 * surface as `indeterminate`, never as silently satisfied constraints.
 * @param schema - The compiled schema whose must/when constraints are evaluated.
 * @param options - Optional instance-identifier store and virtual root for scope resolution.
 * @returns A `ConstraintEvaluator` whose `evaluateNode` runs every recorded constraint on an element.
 *
 * @public
 */
export function createConstraintEvaluator(
  schema: CompiledYangSchema,
  options?: { instanceIdentifierStore?: Document; virtualRoot?: Element },
): ConstraintEvaluator {
  const libraryCache = new Map<string, Record<string, XPathFunction>>();
  const moduleByName = (name: string) =>
    schema.modules.find((module) => module.argument === name);
  // RFC 8528 §4 (decision (c)): the mount-point nodes the boundary check applies to.
  const mountPoints = collectMountPoints(schema.roots);

  const libraryFor = (moduleName: string) => {
    const cached = libraryCache.get(moduleName);
    if (cached) {
      return cached;
    }
    // Identity prefixes: RFC 7950 §14 resolves `derived-from` bases through the
    // declaring module's imports and its own prefix.
    const prefixModules = identityPrefixModules(
      moduleByName(moduleName),
      moduleName,
    );
    const created = createYangFunctionLibrary({
      schema,
      module: moduleName,
      ...(Object.keys(prefixModules).length ? { prefixModules } : {}),
      ...(options?.instanceIdentifierStore
        ? { instanceIdentifierStore: options.instanceIdentifierStore }
        : {}),
      // Timing: libraries are created on the first evaluation, which always
      // follows the graft block that sets evaluatorOptions.virtualRoot — so a
      // snapshot here is current. (instanceIdentifierStore rides the same way.)
      ...(options?.virtualRoot ? { virtualRoot: options.virtualRoot } : {}),
    });
    libraryCache.set(moduleName, created);
    return created;
  };
  // A constraint's prefixes live in the document that declared it: the module,
  // or the submodule carrying the statement (RFC 7950 §6.4.1).
  const compiledFor = (
    expressionModule: string,
    expression: string,
    documentName?: string,
  ) =>
    compileModuleExpression(
      schema,
      expressionModule,
      expression,
      documentName ?? expressionModule,
    );
  const finish = (
    kind: "must" | "when",
    statement: YangStatement,
    status: ConstraintStatus,
    pending?: ConstraintEvaluation["pending"],
  ): ConstraintEvaluation => ({
    kind,
    expression: statement.argument ?? "",
    status,
    source: statement,
    ...(pending ? { pending } : {}),
  });

  return {
    evaluateNode(element: Element): ConstraintEvaluation[] {
      const schemaNode = schemaNodeForElement(schema, element);
      if (!schemaNode) {
        return [];
      }
      const moduleName = schemaNode.module;
      // RFC 7950 section 7.21.5: a `when`'s context node is the element of the
      // schema node it applies to — the node itself for its own `when`; for
      // ones inherited from a uses, an augment or an ancestor data node, the
      // element resolving to the recorded holder path. An ancestor-declared
      // `when` evaluated at the immediate parent rewrites `../` expressions
      // against the wrong level of the tree.
      const contextForWhen = (holder: string): Node | undefined => {
        let current: Node | null = element;
        while (current && current.nodeType === 1) {
          const candidate = schemaNodeForElement(schema, current as Element);
          if (candidate?.path === holder) {
            return current;
          }
          current = current.parentNode;
        }
        return undefined;
      };
      const evaluate = (
        kind: "must" | "when",
        statement: YangStatement,
        holder?: string,
      ): ConstraintEvaluation => {
        const node = resolveConstraintNode(
          kind,
          holder,
          element,
          contextForWhen,
        );
        if (!node) {
          return finish(kind, statement, "indeterminate");
        }
        // RFC 8528 §4 (decision (c)): a parent-side must/when that steps into
        // a mount point is not specified — report indeterminate with
        // pending.schema-mount-boundary instead of evaluating.
        const contextSchemaNode =
          schemaNodeForElement(schema, node) ?? schemaNode;
        const pending = boundaryVerdict(
          schema,
          mountPoints,
          contextSchemaNode,
          statement.argument ?? "",
          kind,
        );
        if (pending) {
          return finish(kind, statement, "indeterminate", pending);
        }
        // Both branches share the same compile + evaluate path; only the
        // context node differs (the when's holder element vs the element).
        const compiled = compiledFor(
          moduleName,
          statement.argument ?? "",
          schemaNode.declaredIn,
        );
        if (!compiled) {
          return finish(kind, statement, "indeterminate");
        }
        return finish(
          kind,
          statement,
          evaluateBooleanConstraint(
            compiled,
            node,
            libraryFor(moduleName),
            options?.virtualRoot,
          ),
        );
      };
      return [
        ...schemaNode.must.map((statement) => evaluate("must", statement)),
        ...schemaNode.whenConstraints.map((statement, index) =>
          evaluate("when", statement, schemaNode.whenHolders[index]),
        ),
      ];
    },
  };
}

// Compiled expressions are scoped to their schema: a module-level map keyed
// by "module:expression" would answer one schema's compiled path for another
// schema that reuses the module name, and would outlive every schema.
const moduleExpressionCache = new WeakMap<
  CompiledYangSchema,
  Map<string, ReturnType<typeof compileYangXPath> | undefined>
>();

/**
 * Compile an RFC 7950 XPath for reuse across constraint and validation passes:
 * the expression's prefixes resolve through the namespace declarations in
 * scope for `documentName` (RFC 7950 §6.4.1 — the module's own, or the named
 * submodule's plus its parent's), and unprefixed node tests resolve in the
 * document's namespace. `documentName` defaults to `moduleName` for callers
 * that know the expression is written in the module document; constraint
 * compilation passes the declaring submodule name so its prefixes resolve.
 */
export function compileModuleExpression(
  schema: CompiledYangSchema,
  moduleName: string,
  expression: string,
  documentName?: string,
) {
  const docName = documentName ?? moduleName;
  let scoped = moduleExpressionCache.get(schema);
  if (!scoped) {
    scoped = new Map();
    moduleExpressionCache.set(schema, scoped);
  }
  const key = `${docName}:${expression}`;
  if (scoped.has(key)) {
    return scoped.get(key);
  }
  let created: ReturnType<typeof compileYangXPath> | undefined;
  try {
    if (!documentOfSchema(schema, docName)) {
      throw new Error(`document ${docName} is not part of the schema`);
    }
    created = compileYangXPath(
      expression,
      documentNamespaceOfSchema(schema, docName) ?? "",
      documentNamespacePrefixes(schema, docName),
    );
  } catch {
    created = undefined;
  }
  scoped.set(key, created);
  return created;
}

/**
 * RFC 8528 §4 (decision (c)): a parent-side `must`/`when` that steps into a
 * mount point is not specified by the RFC. When the step is detectable the
 * expression is not evaluated at all — the caller reports
 * `pending.schema-mount-boundary` and the verdict stays `indeterminate`
 * (never a guessed verdict). The detection is deliberately conservative:
 * anything clearly a descendant-like path step whose node test matches a
 * mount-point node, or any descendant-like step from the mount-point context
 * node itself, matches; outward walks (`parent::`, `ancestor::`, `self::` …)
 * are not "into" the mount point and are left to evaluation.
 */
/** Resolve the evaluation context node; undefined when a when has no holder element. */
function resolveConstraintNode(
  kind: "must" | "when",
  holder: string | undefined,
  element: Element,
  contextForWhen: (holder: string) => Node | undefined,
): Element | undefined {
  if (kind !== "when") {
    return element;
  }
  const whenContext = holder ? contextForWhen(holder) : element;
  return whenContext as Element | undefined;
}

/** Boundary verdict for one constraint, or undefined when evaluation may proceed. */
function boundaryVerdict(
  schema: CompiledYangSchema,
  mountPoints: readonly MountPointNode[],
  contextSchemaNode: CompiledSchemaNode,
  expression: string,
  kind: "must" | "when",
): ConstraintEvaluation["pending"] | undefined {
  const boundary = mountPointBoundary(
    expression,
    schema,
    contextSchemaNode.declaredIn,
    contextSchemaNode,
    mountPoints,
    kind,
  );
  return boundary
    ? { code: "pending.schema-mount-boundary", message: boundary }
    : undefined;
}

/** Skip a variable/attribute name at the cursor; returns the next cursor, or undefined. */
function skipVariableName(
  stripped: string,
  cursor: number,
): number | undefined {
  const ch = stripped[cursor]!;
  if (ch !== "$" && ch !== "@") {
    return undefined;
  }
  let next = cursor + 1;
  while (next < stripped.length && /[A-Za-z0-9._-]/.test(stripped[next]!)) {
    next++;
  }
  return next;
}

/** Skip a whitespace or punctuation char at the cursor; returns the next cursor, or undefined. */
function skipPunctuation(stripped: string, cursor: number): number | undefined {
  const ch = stripped[cursor]!;
  if (/\s/.test(ch)) {
    return cursor + 1;
  }
  if ("/()[],.:=!<>".includes(ch)) {
    return cursor + 1;
  }
  return undefined;
}

/** Match an axis step, a function call, or a plain node test at the cursor. */
function matchStep(
  stripped: string,
  cursor: number,
  axisNames: ReadonlySet<string>,
): { axis: string; nodeTest?: string; advance: number } | undefined {
  const axisMatch = stripped
    .slice(cursor)
    .match(/^([A-Za-z_-][A-Za-z0-9._-]*)\s*::([A-Za-z_*][A-Za-z0-9._:-]*)/);
  if (axisMatch && axisNames.has(axisMatch[1]!)) {
    return {
      axis: axisMatch[1]!,
      nodeTest: axisMatch[2]!,
      advance: axisMatch[0].length,
    };
  }
  // function call name — the arguments are scanned in later iterations
  const functionMatch = stripped
    .slice(cursor)
    .match(/^([A-Za-z_][A-Za-z0-9._-]*)\s*\(/);
  if (functionMatch) {
    return { axis: "", advance: functionMatch[0].length };
  }
  // plain qualified or unprefixed node test (implicit child axis)
  const nameMatch = stripped
    .slice(cursor)
    .match(/^([A-Za-z_][A-Za-z0-9._:-]*)/);
  if (nameMatch) {
    return {
      axis: "child",
      nodeTest: nameMatch[1]!,
      advance: nameMatch[0].length,
    };
  }
  return undefined;
}

/** Evaluate one compiled boolean constraint; failures surface as indeterminate. */
function evaluateBooleanConstraint(
  compiled: ReturnType<typeof compileYangXPath>,
  node: Element,
  library: Record<string, XPathFunction>,
  virtualRoot: Element | undefined,
): ConstraintStatus {
  try {
    return compiled.evaluateBoolean({
      node,
      // The evaluator keys custom functions by local name only, so the
      // per-module library also answers `yang:`-prefixed calls.
      functions: library,
      ...(virtualRoot ? { virtualRoot } : {}),
    })
      ? "met"
      : "unmet";
  } catch {
    return "indeterminate";
  }
}

/** Collect the identity prefix modules for a declaring module. */
function identityPrefixModules(
  owner: YangModule | undefined,
  moduleName: string,
): Record<string, string> {
  const prefixModules: Record<string, string> = {};
  if (!owner) {
    return prefixModules;
  }
  const ownPrefix = childOf(owner, "prefix")?.argument;
  if (ownPrefix) {
    prefixModules[ownPrefix] = moduleName;
  }
  for (const importNode of childrenOf(owner, "import")) {
    const prefix = childOf(importNode, "prefix")?.argument;
    if (prefix && importNode.argument) {
      prefixModules[prefix] = importNode.argument;
    }
  }
  return prefixModules;
}

/** The boundary message for one descendant-like step, or undefined. */
function boundaryMessageForStep(
  step: StepScan,
  absolute: boolean,
  index: number,
  contextSchemaNode: CompiledSchemaNode,
  prefixes: Record<string, string>,
  documentNamespace: string | undefined,
  mountPoints: readonly MountPointNode[],
  nestedMountPoint: boolean,
  kind: "must" | "when",
  expression: string,
): string | undefined {
  if (!DESCENDANT_LIKE_AXES.has(step.axis)) {
    return undefined;
  }
  if (
    absolute &&
    index === 0 &&
    stepSelectsContextNode(
      step.nodeTest,
      contextSchemaNode,
      prefixes,
      documentNamespace,
    )
  ) {
    return undefined;
  }
  if (
    mountPoints.length &&
    matchesMountPoint(step.nodeTest, prefixes, documentNamespace, mountPoints)
  ) {
    return `${kind} '${expression}' steps into mount point '${step.nodeTest}' — not specified by RFC 8528 (decision (c)); reported as indeterminate`;
  }
  if (nestedMountPoint) {
    return `${kind} '${expression}' evaluates from mount-point node '${contextSchemaNode.path}' with a descendant step — stepping into the mount point is not specified by RFC 8528 (decision (c)); reported as indeterminate`;
  }
  return undefined;
}

const DESCENDANT_LIKE_AXES = new Set([
  "child",
  "descendant",
  "descendant-or-self",
]);
interface MountPointNode {
  namespace: string;
  name: string;
}

function collectMountPoints(
  nodes: readonly CompiledSchemaNode[],
  acc: MountPointNode[] = [],
): MountPointNode[] {
  for (const node of nodes) {
    if (node.mountPoint) {
      acc.push({ namespace: node.namespace, name: node.name });
    }
    if (node.children.length) {
      collectMountPoints(node.children, acc);
    }
  }
  return acc;
}

/** Strip string literals ('…' / "…", including doubled-quote escapes) so literal contents cannot masquerade as node tests. */
function stripStringLiterals(expression: string): string {
  let result = "";
  let cursor = 0;
  while (cursor < expression.length) {
    const ch = expression[cursor]!;
    if (ch === "'" || ch === '"') {
      const quote = ch;
      cursor++;
      while (cursor < expression.length) {
        const current = expression[cursor]!;
        if (current === quote) {
          if (expression[cursor + 1] === quote) {
            cursor += 2;
            continue;
          }
          cursor++;
          break;
        }
        cursor++;
      }
      result += quote + quote;
      continue;
    }
    result += ch;
    cursor++;
  }
  return result;
}

interface StepScan {
  axis: string;
  nodeTest: string;
}

/** Scan a literal-free expression and return every path step it contains. */
function scanSteps(stripped: string): StepScan[] {
  const axisNames = new Set([
    "child",
    "descendant",
    "descendant-or-self",
    "parent",
    "ancestor",
    "ancestor-or-self",
    "following",
    "following-sibling",
    "preceding",
    "preceding-sibling",
    "self",
    "attribute",
    "namespace",
  ]);
  const steps: StepScan[] = [];
  let cursor = 0;
  while (cursor < stripped.length) {
    const punctuation = skipPunctuation(stripped, cursor);
    if (punctuation !== undefined) {
      cursor = punctuation;
      continue;
    }
    const variable = skipVariableName(stripped, cursor);
    if (variable !== undefined) {
      cursor = variable;
      continue;
    }
    const matched = matchStep(stripped, cursor, axisNames);
    if (matched) {
      if (matched.nodeTest !== undefined) {
        steps.push({ axis: matched.axis, nodeTest: matched.nodeTest });
      }
      cursor += matched.advance;
      continue;
    }
    cursor++;
  }
  return steps;
}

function matchesMountPoint(
  nodeTest: string,
  prefixes: Record<string, string>,
  documentNamespace: string | undefined,
  mountPoints: readonly MountPointNode[],
): boolean {
  if (nodeTest === "*") {
    return true;
  } // catch-all could be anything — treat as a possible mount point
  const separator = nodeTest.indexOf(":");
  let namespace: string | undefined;
  let localName: string;
  if (separator < 0) {
    namespace = documentNamespace;
    localName = nodeTest;
  } else {
    const prefix = nodeTest.slice(0, separator);
    namespace = prefixes[prefix];
    localName = nodeTest.slice(separator + 1);
    if (!namespace) {
      return false;
    }
  }
  return mountPoints.some(
    (mp) => mp.namespace === namespace && mp.name === localName,
  );
}

/**
 * True when a step's node test resolves to the context node itself — e.g. an
 * absolute path's root segment selecting the jail root, which is the
 * mount-point node. Such a step selects the boundary, not the jail's
 * interior, and is not "into" the mount point.
 */
function stepSelectsContextNode(
  nodeTest: string,
  contextSchemaNode: CompiledSchemaNode,
  prefixes: Record<string, string>,
  documentNamespace: string | undefined,
): boolean {
  if (nodeTest === "*") {
    return false;
  }
  const separator = nodeTest.indexOf(":");
  let namespace: string | undefined;
  let localName: string;
  if (separator < 0) {
    namespace = documentNamespace;
    localName = nodeTest;
  } else {
    namespace = prefixes[nodeTest.slice(0, separator)];
    localName = nodeTest.slice(separator + 1);
    if (!namespace) {
      return false;
    }
  }
  return (
    namespace === contextSchemaNode.namespace &&
    localName === contextSchemaNode.name
  );
}

/** The boundary message, or undefined when the expression is not detectably stepping into a mount point. */
function mountPointBoundary(
  expression: string,
  schema: CompiledYangSchema,
  documentName: string,
  contextSchemaNode: CompiledSchemaNode,
  mountPoints: readonly MountPointNode[],
  kind: "must" | "when",
): string | undefined {
  if (!expression.trim()) {
    return undefined;
  }
  const stripped = stripStringLiterals(expression);
  const steps = scanSteps(stripped);
  // An absolute path's root step selects the jail root itself — the mount
  // point node — which is the context, not the jail's interior.
  const absolute = /^\s*\//.test(stripped);
  const prefixes = documentNamespacePrefixes(schema, documentName);
  const documentNamespace = documentNamespaceOfSchema(schema, documentName);
  // The context rule fires only for a strict-descendant mount point: the jail
  // root is the context itself and reading the jail's contents is legitimate
  // (RFC 8528 §4); the context being a strict-descendant mount point means the
  // expression evaluates from outside the jail and steps across the boundary.
  const nestedMountPoint =
    Boolean(contextSchemaNode.mountPoint) &&
    !schema.roots.some((root) => root === contextSchemaNode);
  for (const [index, step] of steps.entries()) {
    const message = boundaryMessageForStep(
      step,
      absolute,
      index,
      contextSchemaNode,
      prefixes,
      documentNamespace,
      mountPoints,
      nestedMountPoint,
      kind,
      expression,
    );
    if (message) {
      return message;
    }
  }
  return undefined;
}
