/**
 * Source position of a YANG construct, in characters and in 1-based line/column.
 * @public
 */
export interface SourceLocation {
  offset: number;
  line: number;
  column: number;
}
/** One parsed YANG construct: a keyword, an optional argument and its child statements.
 * @public
 */
export interface YangStatement {
  keyword: string;
  argument?: string;
  children: YangStatement[];
  location: SourceLocation;
}
/** A parsed `module` or `submodule` statement — the top-level unit of a YANG library.
 * @public
 */
export interface YangModule extends YangStatement {
  keyword: "module" | "submodule";
  argument: string;
}

/** Thrown by the parser when the input cannot be tokenized or parsed as YANG. Carries the offending source location.
 * @public
 */
export class YangSyntaxError extends Error {
  constructor(
    message: string,
    readonly location: SourceLocation,
  ) {
    super(`${message} (${location.line}:${location.column})`);
    this.name = "YangSyntaxError";
  }
}
