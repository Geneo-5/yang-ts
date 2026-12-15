import { parse, XPathFunction, XPathResult } from "xpath";
// Runtime-verified exports absent from the package typings (node_modules/xpath/xpath.js assigns them onto exports).
import * as xpathRuntime from "xpath";
const {
  NamespaceResolver,
  FunctionResolver,
  VariableResolver,
  XString,
  XBoolean,
  XNumber,
  XNodeSet,
} = xpathRuntime as unknown as {
  NamespaceResolver: new () => {
    getNamespace: (prefix: string, node: Node) => string | null | undefined;
  };
  FunctionResolver: new () => {
    getFunction: (name: string, namespace: string | null) => unknown;
  };
  VariableResolver: new () => unknown;
  XString: new (value: string) => unknown;
  XBoolean: new (value: boolean) => unknown;
  XNumber: new (value: number) => unknown;
  XNodeSet: new () => {
    addArray: (nodes: Node[]) => void;
    toArray: () => Node[];
  };
};

/**
 * Options for XPath evaluation against a jail plus graft: node, function
 * library and the synthetic transport wrapper.
 * @public
 */
export interface YangXPathEvaluationOptions {
  /** The DOM node the expression evaluates against. */
  node: Node;
  /** Host-provided XPath functions (record or resolver). */
  functions?:
    | Record<string, XPathFunction>
    | ((
        name: string,
        namespace: string | null,
      ) => XPathFunction | null | undefined);
  /**
   * RFC 8528 §4 (option 1): the synthetic transport wrapper injected around a
   * jail plus its graft. When set, absolute paths anchor at this element and
   * upward steps traverse it — the wrapper is the XPath root, not the
   * document. Divergences vs a plain document evaluation: `/` denotes the
   * wrapper (`name(/)` returns its name); `/*` counts the wrapper's top-level
   * nodes (jail root + graft), not a single document element; parent/ancestor
   * axes stop at the wrapper.
   */
  virtualRoot?: Element;
}

/** A compiled RFC 7950 XPath expression bound to its qualification rules.
 * @public
 */
export interface CompiledYangXPath {
  /** Original (unqualified) expression. */
  readonly source: string;
  /** Qualified expression actually evaluated. */
  readonly qualifiedSource: string;
  /** Evaluate the expression; returns the XPath result. */
  evaluate(options: YangXPathEvaluationOptions): XPathResult;
  /** Evaluate as boolean. */
  evaluateBoolean(options: YangXPathEvaluationOptions): boolean;
  /** Evaluate as number. */
  evaluateNumber(options: YangXPathEvaluationOptions): number;
  /** Evaluate as string. */
  evaluateString(options: YangXPathEvaluationOptions): string;
  /** Select matching nodes. */
  select(options: YangXPathEvaluationOptions): Node[];
}

function isNameStart(character: string | undefined): boolean {
  return Boolean(character && /[A-Za-z_]/.test(character));
}
function isNamePart(character: string | undefined): boolean {
  return Boolean(character && /[A-Za-z0-9_.-]/.test(character));
}

/** Skip a quoted literal starting at `index` (which points at the opening quote); returns the index just past the closing quote. */
function skipQuotedLiteral(expression: string, index: number): number {
  const quote = expression[index]!;
  index++;
  while (index < expression.length && expression[index] !== quote) {
    index++;
  }
  return index + 1;
}

/** Index of the first non-whitespace character at or before `index`, or -1. */
function previousNonWhitespace(expression: string, index: number): number {
  let previous = index;
  while (previous >= 0 && /\s/.test(expression[previous]!)) {
    previous--;
  }
  return previous;
}

/** Index of the first non-whitespace character at or after `index`, or the length. */
function nextNonWhitespace(expression: string, index: number): number {
  let next = index;
  while (next < expression.length && /\s/.test(expression[next]!)) {
    next++;
  }
  return next;
}

/** An axis step: a `:` immediately preceded by another `:` (e.g. `::`). */
function isAxisStepToken(
  expression: string,
  previous: number,
  previousCharacter: string | undefined,
): boolean {
  return (
    previousCharacter === ":" &&
    expression.slice(0, previous + 1).endsWith("::")
  );
}

/** A logical/arithmetic operator glued to a value on its left. */
function isOperatorToken(
  token: string,
  previous: number,
  previousCharacter: string | undefined,
): boolean {
  return (
    ["and", "or", "div", "mod"].includes(token) &&
    previous >= 0 &&
    /[A-Za-z0-9_.\])'\"]/.test(previousCharacter!)
  );
}

/** Decide whether the scanned token is an unprefixed node test worth qualifying. */
function isQualifiableToken(
  expression: string,
  start: number,
  end: number,
  previous: number,
  next: number,
): boolean {
  const token = expression.slice(start, end);
  const previousCharacter = expression[previous];
  const nextCharacter = expression[next];
  const isAxisStep = isAxisStepToken(expression, previous, previousCharacter);
  const isPrefixedName =
    nextCharacter === ":" || (previousCharacter === ":" && !isAxisStep);
  const isFunctionOrAxis =
    nextCharacter === "(" || expression.slice(next, next + 2) === "::";
  const isVariableOrAttribute =
    previousCharacter === "$" || previousCharacter === "@";
  const isOperator = isOperatorToken(token, previous, previousCharacter);
  return (
    !isPrefixedName &&
    !isFunctionOrAxis &&
    !isVariableOrAttribute &&
    !isOperator
  );
}

/** Add an explicit module namespace to unprefixed XPath node tests (YANG 1.1, section 6.4.1). */
export function qualifyYangXPathNodeTests(
  expression: string,
  namespacePrefix: string,
): string {
  const replacements: Array<{ start: number; end: number }> = [];
  let index = 0;
  while (index < expression.length) {
    const character = expression[index]!;
    if (character === "'" || character === '"') {
      index = skipQuotedLiteral(expression, index);
      continue;
    }
    if (!isNameStart(character)) {
      index++;
      continue;
    }
    const start = index++;
    while (isNamePart(expression[index])) {
      index++;
    }
    const end = index;
    const previous = previousNonWhitespace(expression, start - 1);
    const next = nextNonWhitespace(expression, end);
    if (isQualifiableToken(expression, start, end, previous, next)) {
      replacements.push({ start, end });
    }
  }
  return replacements.reduceRight(
    (qualified, replacement) =>
      `${qualified.slice(0, replacement.start)}${namespacePrefix}:${qualified.slice(replacement.start)}`,
    expression,
  );
}

function unusedPrefix(expression: string): string {
  let suffix = 0;
  let prefix = "__yang_ns";
  while (new RegExp(`(?:^|[^A-Za-z0-9_.-])${prefix}\\s*:`).test(expression)) {
    prefix = `__yang_ns${++suffix}`;
  }
  return prefix;
}

// --- Manual XPathContext construction -------------------------------------
// The public parse().evaluate/select path drops `virtualRoot` (its internal
// makeContext copies only allowAnyNamespaceForNoPrefix and isHtml), so jail
// evaluations with a wrapper build the context by hand, replicating the
// library's own wiring exactly — map resolvers with DOM/built-in fallbacks,
// evaluated custom-function arguments, native-value conversion — plus the
// wrapper. Kept byte-faithful to node_modules/xpath/xpath.js.

const domNamespaceFallback = new NamespaceResolver();
const builtInFunctions = new FunctionResolver();

/** Converts native JavaScript types to their XPath library equivalent (library convertValue). */
function convertValue(value: unknown): unknown {
  if (
    value === null ||
    typeof value === "undefined" ||
    value instanceof XString ||
    value instanceof XBoolean ||
    value instanceof XNumber ||
    value instanceof XNodeSet
  ) {
    return value;
  }
  switch (typeof value) {
    case "string":
      return new XString(value);
    case "boolean":
      return new XBoolean(value);
    case "number":
      return new XNumber(value);
  }
  // assume node(s)
  const ns = new XNodeSet();
  ns.addArray(([] as Node[]).concat(value as Node | Node[]));
  return ns;
}

/** Wraps a custom function so its arguments are evaluated expressions (library makeEvaluator). */
function makeCustomEvaluator(func: XPathFunction) {
  return function (
    this: unknown,
    context: unknown,
    ...args: Array<{ evaluate: (ctx: unknown) => unknown }>
  ) {
    const evaluated = args.map((arg) => arg.evaluate(context));
    const result = func.apply(this, [
      context,
      ...evaluated,
    ] as Parameters<XPathFunction>);
    return convertValue(result);
  };
}

function buildManualContext(
  options: YangXPathEvaluationOptions,
  namespaces: Readonly<Record<string, string>>,
): Record<string, unknown> {
  const extra = options.functions;
  const context: Record<string, unknown> = {
    namespaceResolver: {
      getNamespace: (prefix: string, node: Node) =>
        namespaces[prefix] || domNamespaceFallback.getNamespace(prefix, node),
    },
    functionResolver: {
      getFunction: (name: string, namespace: string | null) => {
        // RFC 7950 section 10.1: current() returns the original context node even
        // inside predicates, where the evaluator's own contextNode has advanced.
        // An extra library may override it, exactly as the public path's spread does.
        const found =
          typeof extra === "function"
            ? (extra(name, namespace) ??
              (name === "current" ? () => options.node : undefined))
            : (extra?.[name] ??
              (name === "current" ? () => options.node : undefined));
        if (found) {
          return makeCustomEvaluator(found as XPathFunction);
        }
        return builtInFunctions.getFunction(name, namespace);
      },
    },
    variableResolver: new VariableResolver(),
    expressionContextNode: options.node,
    contextNode: options.node,
    contextPosition: 1,
    contextSize: 1,
    caseInsensitive: false,
    allowAnyNamespaceForNoPrefix: false,
  };
  if (options.virtualRoot) {
    context.virtualRoot = options.virtualRoot;
  }
  return context;
}

/** Compile RFC 7950 XPath 1.0 expressions while mapping unprefixed node tests to their YANG namespace. */
export function compileYangXPath(
  expression: string,
  moduleNamespace: string,
  importedNamespaces: Readonly<Record<string, string>> = {},
): CompiledYangXPath {
  const prefix = unusedPrefix(expression);
  const qualifiedSource = qualifyYangXPathNodeTests(expression, prefix);
  const parsed = parse(qualifiedSource);
  const namespaces = { ...importedNamespaces, [prefix]: moduleNamespace };
  const evaluationOptions = (options: YangXPathEvaluationOptions) => ({
    node: options.node,
    namespaces,
    functions: {
      // RFC 7950 section 10.1: current() returns the original context node even
      // inside predicates, where the evaluator's own contextNode has advanced.
      current: () => options.node,
      ...(options.functions ?? {}),
    },
    allowAnyNamespaceForNoPrefix: false,
  });
  const evaluate = (options: YangXPathEvaluationOptions) => {
    if (!options.virtualRoot) {
      return parsed.evaluate(evaluationOptions(options));
    }
    const context = buildManualContext(options, namespaces);
    return (
      parsed as unknown as {
        expression: { evaluate: (ctx: Record<string, unknown>) => XPathResult };
      }
    ).expression.evaluate(context);
  };
  const select = (options: YangXPathEvaluationOptions) => {
    if (!options.virtualRoot) {
      return parsed.select(evaluationOptions(options));
    }
    const context = buildManualContext(options, namespaces);
    const result = (
      parsed as unknown as {
        expression: {
          evaluate: (ctx: Record<string, unknown>) => { toArray: () => Node[] };
        };
      }
    ).expression.evaluate(context);
    return result.toArray();
  };
  return {
    source: expression,
    qualifiedSource,
    evaluate,
    evaluateBoolean: (options) => evaluate(options).booleanValue(),
    evaluateNumber: (options) => evaluate(options).numberValue(),
    evaluateString: (options) => evaluate(options).stringValue(),
    select,
  };
}
