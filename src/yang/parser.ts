import { YangModule, YangStatement, YangSyntaxError } from "./ast.js";
import type { SourceLocation } from "./ast.js";

type Token = {
  value: string;
  offset: number;
  line: number;
  column: number;
  kind: "word" | "string" | "symbol";
};

const MAX_STATEMENT_DEPTH = 200;

/** Thrown when a cooperative budget fires mid-parse; distinct from a syntax error.
 * @public
 */
export class YangParseInterruptedError extends Error {
  /**
   * Thrown when a cooperative budget fires mid-parse.
   *
   * @param reason - Why the parse stopped (cancelled or deadline).
   * @param location - Source location where the parse stopped.
   */
  constructor(
    /** Why the parse stopped (cancelled or deadline). */
    readonly reason: "cancelled" | "deadline",
    /** Source location where the parse stopped. */
    readonly location: SourceLocation,
  ) {
    super(
      reason === "cancelled"
        ? "Parse was cancelled"
        : "Parse exceeded the deadline",
    );
    this.name = "YangParseInterruptedError";
  }
}

/**
 * Cooperative cancellation for the synchronous parser.
 * @public
 */
export interface ParseYangOptions {
  /** Host-owned cancellation (AbortController.signal in the browser). */
  signal?: AbortSignal;
  /** Wall-clock budget in milliseconds, checked at every statement boundary. */
  deadlineMs?: number;
}

interface ScanState {
  i: number;
  line: number;
  column: number;
}

function advanceIn(state: ScanState, text: string): void {
  for (const c of text) {
    if (c === "\n") {
      state.line++;
      state.column = 1;
    } else {
      state.column++;
    }
  }
  state.i += text.length;
}

function scanSingleQuoted(
  input: string,
  state: ScanState,
  start: { offset: number; line: number; column: number },
): Token {
  // Single-quoted strings preserve every character (RFC 7950 §6.1.3).
  advanceIn(state, "'");
  let value = "";
  while (state.i < input.length && input[state.i] !== "'") {
    value += input[state.i]!;
    advanceIn(state, input[state.i]!);
  }
  if (input[state.i] !== "'") {
    throw new YangSyntaxError("Unterminated string", start);
  }
  advanceIn(state, "'");
  return { ...start, value, kind: "string" };
}

function scanDoubleQuoted(
  input: string,
  state: ScanState,
  start: { offset: number; line: number; column: number },
): Token {
  // Double-quoted strings (RFC 7950 §6.1.3): trailing whitespace before
  // each line break and the indentation of continuation lines — up to and
  // including the column of the opening quote, tabs counting as 8 spaces —
  // are stripped first; backslash escapes are substituted afterwards.
  const openColumn = state.column;
  advanceIn(state, '"');
  const scan: DoubleQuotedScan = {
    raw: "",
    lineText: "", // kept content of the current line
    trailing: "", // whitespace kept since the last non-whitespace char
    sawNonWs: false, // a non-whitespace char already occurs on this line
    continuation: false, // at least one line break was consumed
    contColumn: 1, // column of the next char within its own line
  };
  while (state.i < input.length && input[state.i] !== '"') {
    const ch = input[state.i]!;
    if (ch === "\n") {
      scan.raw += scan.lineText + "\n";
      scan.lineText = "";
      scan.trailing = "";
      scan.sawNonWs = false;
      scan.continuation = true;
      scan.contColumn = 1;
      advanceIn(state, ch);
      continue;
    }
    if (ch === "\\") {
      // Escapes are validated at scan time (they are value characters, not
      // whitespace, and must not terminate the string).
      const next = input[state.i + 1];
      if (!DOUBLE_QUOTED_ESCAPES.has(next ?? "")) {
        throw new YangSyntaxError(
          `The backslash must be followed by n, t, '"' or '\\'`,
          { offset: state.i, line: state.line, column: state.column },
        );
      }
      scan.lineText += scan.trailing + ch + next;
      scan.trailing = "";
      scan.sawNonWs = true;
      advanceIn(state, ch + next);
      continue;
    }
    if (/\s/.test(ch)) {
      accumulateDoubleQuotedWhitespace(state, scan, openColumn, ch);
      continue;
    }
    scan.lineText += scan.trailing + ch;
    scan.trailing = "";
    scan.sawNonWs = true;
    scan.contColumn += 1;
    advanceIn(state, ch);
  }
  scan.raw += scan.lineText + scan.trailing; // closing-quote line keeps its trailing whitespace (only line breaks strip it)
  if (input[state.i] !== '"') {
    throw new YangSyntaxError("Unterminated string", start);
  }
  advanceIn(state, '"');
  // Escape substitution happens after trimming; concatenation is last.
  return {
    ...start,
    value: substituteDoubleQuotedEscapes(scan.raw),
    kind: "string",
  };
}

interface DoubleQuotedScan {
  raw: string;
  lineText: string;
  trailing: string;
  sawNonWs: boolean;
  continuation: boolean;
  contColumn: number;
}

function accumulateDoubleQuotedWhitespace(
  state: ScanState,
  scan: DoubleQuotedScan,
  openColumn: number,
  ch: string,
): void {
  const width = ch === "\t" ? 8 : 1;
  if (
    isStrippableContinuationWhitespace(
      ch,
      scan.sawNonWs,
      scan.continuation,
      scan.contColumn,
      openColumn,
    )
  ) {
    scan.contColumn += width;
    advanceIn(state, ch);
    return;
  }
  scan.trailing += ch;
  scan.contColumn += width;
  advanceIn(state, ch);
}

const DOUBLE_QUOTED_ESCAPES = new Set(["n", "t", '"', "\\"]);

function isStrippableContinuationWhitespace(
  ch: string,
  sawNonWs: boolean,
  continuation: boolean,
  contColumn: number,
  openColumn: number,
): boolean {
  // Leading whitespace of a continuation line up to and including the column
  // of the opening quote is stripped (tabs count as 8 spaces).
  return /\s/.test(ch) && !sawNonWs && continuation && contColumn <= openColumn;
}

function substituteDoubleQuotedEscapes(raw: string): string {
  let value = "";
  for (let j = 0; j < raw.length; j++) {
    const ch = raw[j]!;
    if (ch !== "\\") {
      value += ch;
      continue;
    }
    const next = raw[j + 1]!;
    value +=
      next === "n" ? "\n" : next === "t" ? "\t" : next === '"' ? '"' : "\\";
    j++;
  }
  return value;
}

function scanWord(
  input: string,
  state: ScanState,
): { value: string; start: { offset: number; line: number; column: number } } {
  const start = { offset: state.i, line: state.line, column: state.column };
  let value = "";
  while (
    state.i < input.length &&
    !/\s/.test(input[state.i]!) &&
    !"{};'\"".includes(input[state.i]!) &&
    !input.startsWith("//", state.i) &&
    !input.startsWith("/*", state.i)
  ) {
    value += input[state.i]!;
    advanceIn(state, input[state.i]!);
  }
  return { value, start };
}

function skipLineComment(input: string, state: ScanState): boolean {
  if (!input.startsWith("//", state.i)) {
    return false;
  }
  const end = input.indexOf("\n", state.i);
  advanceIn(state, input.slice(state.i, end < 0 ? input.length : end));
  return true;
}

function skipBlockComment(input: string, state: ScanState): boolean {
  if (!input.startsWith("/*", state.i)) {
    return false;
  }
  const end = input.indexOf("*/", state.i + 2);
  if (end < 0) {
    throw new YangSyntaxError("Unterminated comment", {
      offset: state.i,
      line: state.line,
      column: state.column,
    });
  }
  advanceIn(state, input.slice(state.i, end + 2));
  return true;
}

function pushQuotedToken(
  out: Token[],
  input: string,
  state: ScanState,
  start: { offset: number; line: number; column: number },
  c: string,
): boolean {
  if (c === "'") {
    out.push(scanSingleQuoted(input, state, start));
    return true;
  }
  if (c === '"') {
    out.push(scanDoubleQuoted(input, state, start));
    return true;
  }
  return false;
}

function pushWordToken(
  out: Token[],
  input: string,
  state: ScanState,
  start: { offset: number; line: number; column: number },
  c: string,
): void {
  const { value } = scanWord(input, state);
  if (!value) {
    throw new YangSyntaxError(`Unexpected character '${c}'`, start);
  }
  out.push({ ...start, value, kind: "word" });
}

function tokenize(
  input: string,
  check?: () => void,
): { tokens: Token[]; eof: SourceLocation } {
  const out: Token[] = [];
  const state: ScanState = { i: 0, line: 1, column: 1 };
  while (state.i < input.length) {
    // Cooperative cancellation: check every 4096 characters so a hostile or
    // pathological document cannot stall the parser in a single pass.
    if (check && state.i % 4096 === 0) {
      check();
    }
    const c = input[state.i]!;
    if (/\s/.test(c)) {
      advanceIn(state, c);
      continue;
    }
    if (skipLineComment(input, state) || skipBlockComment(input, state)) {
      continue;
    }
    const start = { offset: state.i, line: state.line, column: state.column };
    if (pushQuotedToken(out, input, state, start, c)) {
      continue;
    }
    if ("{};".includes(c)) {
      out.push({ ...start, value: c, kind: "symbol" });
      advanceIn(state, c);
      continue;
    }
    pushWordToken(out, input, state, start, c);
  }
  return {
    tokens: out,
    eof: { offset: state.i, line: state.line, column: state.column },
  };
}

function assembleArgument(argumentParts: Token[]): {
  argument: string;
  hasArgument: boolean;
} {
  let argument = "";
  let hasArgument = false;
  let lastKind: Token["kind"] | undefined;
  let concatenate = false;
  for (const part of argumentParts) {
    if (part.kind === "word" && part.value === "+") {
      concatenate = true;
      continue;
    }
    if (
      hasArgument &&
      !concatenate &&
      (part.kind === "string" || lastKind === "string")
    ) {
      throw new YangSyntaxError("Expected '+' between adjacent strings", part);
    }
    argument = !hasArgument
      ? part.value
      : concatenate
        ? argument + part.value
        : `${argument} ${part.value}`;
    hasArgument = true;
    lastKind = part.kind;
    concatenate = false;
  }
  return { argument, hasArgument };
}

/** Parses the YANG statement grammar into a source-located generic AST.
 * @remarks
 * Parses a single YANG source into a `YangModule`. Resolution and compilation happen separately (see `resolveModuleSet` and `compileYangModules`).
 *
 * @param source - The YANG source text to parse.
 * @param options - Cooperative cancellation signal and wall-clock budget.
 * @returns The parsed `YangModule`.
 *
 * @example
 * ```ts
 * const module = parseYang('module demo { namespace "urn:demo"; prefix "dm"; }');
 * ```
 *
 * @public
 */
export function parseYang(
  source: string,
  options: ParseYangOptions = {},
): YangModule {
  const startedAt = Date.now();
  const check = (): void => {
    if (options.signal?.aborted) {
      throw new YangParseInterruptedError("cancelled", {
        offset: 0,
        line: 1,
        column: 1,
      });
    }
    if (
      options.deadlineMs !== undefined &&
      Date.now() - startedAt > options.deadlineMs
    ) {
      throw new YangParseInterruptedError("deadline", {
        offset: 0,
        line: 1,
        column: 1,
      });
    }
  };
  const { tokens, eof } = tokenize(source, check);
  let index = 0;
  const peek = () => tokens[index];
  const take = () => tokens[index++];
  function expectBlockOrSemicolon(
    end: Token | undefined,
    eof: SourceLocation,
  ): asserts end is Token {
    if (
      !end ||
      end.kind !== "symbol" ||
      (end.value !== ";" && end.value !== "{")
    ) {
      throw new YangSyntaxError("Expected ';' or '{'", end ?? eof);
    }
  }

  function takeKeyToken(): Token {
    const key = take();
    if (!key || key.kind !== "word") {
      throw new YangSyntaxError("Expected statement keyword", key ?? eof);
    }
    return key;
  }

  // The block close is a `}` SYMBOL: a quoted string whose value is "}"
  // must never close a block (RFC 7950 §6.1.3) — it is diagnosed as a
  // statement keyword by the recursion instead of silently vanishing.
  function parseBlockChildren(depth: number): YangStatement[] {
    const children: YangStatement[] = [];
    while (peek() && !(peek()!.kind === "symbol" && peek()!.value === "}")) {
      children.push(statement(depth));
    }
    const close = take();
    if (!close || close.kind !== "symbol" || close.value !== "}") {
      throw new YangSyntaxError("Unterminated statement block", close ?? eof);
    }
    return children;
  }

  function statement(depth = 0): YangStatement {
    check();
    if (depth > MAX_STATEMENT_DEPTH) {
      throw new YangSyntaxError(
        "Statement nesting too deep (possible infinite recursion)",
        tokens[index] ?? eof,
      );
    }
    const key = takeKeyToken();
    // Arguments end at the next symbol; a quoted argument may legitimately
    // contain ';', '{' or '}', so symbols are recognized by kind, not value.
    const argumentParts: Token[] = [];
    while (peek() && peek()!.kind !== "symbol") {
      argumentParts.push(take()!);
    }
    // RFC 7950 §6.1.3: quoted strings follow one operand only when joined by
    // '+'; unquoted words separated by whitespace form one argument (key lists).
    const { argument, hasArgument } = assembleArgument(argumentParts);
    const end = take();
    expectBlockOrSemicolon(end, eof);
    const children: YangStatement[] = [];
    if (end.value === "{") {
      children.push(...parseBlockChildren(depth + 1));
    }
    return {
      keyword: key.value,
      ...(hasArgument ? { argument } : {}),
      children,
      location: { offset: key.offset, line: key.line, column: key.column },
    };
  }
  const root = statement();
  if (peek()) {
    throw new YangSyntaxError("Unexpected content after module", peek()!);
  }
  if (root.keyword !== "module" && root.keyword !== "submodule") {
    throw new YangSyntaxError("Expected module or submodule", root.location);
  }
  if (!root.argument) {
    throw new YangSyntaxError("Module name is required", root.location);
  }
  return root as YangModule;
}

export function childrenOf(
  node: YangStatement,
  keyword: string,
): YangStatement[] {
  return node.children.filter((child) => child.keyword === keyword);
}
export function childOf(
  node: YangStatement,
  keyword: string,
): YangStatement | undefined {
  return node.children.find((child) => child.keyword === keyword);
}
