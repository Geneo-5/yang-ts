/**
 * Source position of a YANG construct, in characters and in 1-based line/column.
 * @public
 */
export interface SourceLocation {
  /** Byte offset of the statement in the source text. */
  offset: number;
  /** 1-based line number. */
  line: number;
  /** 1-based column number. */
  column: number;
}
/** One parsed YANG construct: a keyword, an optional argument and its child statements.
 * @public
 */
export interface YangStatement {
  /** Statement keyword (e.g. `leaf`, `container`, `module`). */
  keyword: string;
  /** Statement argument (e.g. the node name), when the statement carries one. */
  argument?: string;
  /** Child statements in declaration order. */
  children: YangStatement[];
  /** Source location of the statement. */
  location: SourceLocation;
}
/** A parsed `module` or `submodule` statement — the top-level unit of a YANG library.
 * @public
 */
export interface YangModule extends YangStatement {
  /** Always `module` or `submodule`. */
  keyword: "module" | "submodule";
  /** Module or submodule name. */
  argument: string;
}

/** Thrown by the parser when the input cannot be tokenized or parsed as YANG. Carries the offending source location.
 * @public
 */
export class YangSyntaxError extends Error {
  /**
   * Thrown when the input cannot be tokenized or parsed.
   *
   * @param message - Human-readable syntax failure detail.
   * @param location - Source location of the offending statement.
   */
  constructor(
    message: string,
    /** Source location of the offending statement. */
    readonly location: SourceLocation,
  ) {
    super(`${message} (${location.line}:${location.column})`);
    this.name = "YangSyntaxError";
  }
}
