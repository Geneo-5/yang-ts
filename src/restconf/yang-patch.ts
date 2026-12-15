/**
 * 10.1.7 — YANG Patch (RFC 8072): atomic multi-node edits as a single
 * application/yang-patch+json PATCH, plus a reader for the
 * yang-patch-status reply. Plain PATCH stays the default; this is opt-in.
 *
 * Wire shapes follow Appendix A of RFC 8072:
 * - request:  PATCH <target>, Content-Type application/yang-patch+json,
 *   Accept application/yang-patch-status+json, body
 *   { "ietf-yang-patch:yang-patch": { "patch-id", "comment"?, "edit": [...] } }
 * - reply:    { "ietf-yang-patch:yang-patch-status": { "patch-id", "ok": [null] |
 *   "edit-status": { "edit": [...] } | "global-errors": { "error": [...] } } }
 *
 * Target forms: a datastore target (default, empty targetPath) takes an
 * absolute path expression whose first node is a top-level data node and
 * which MUST NOT be exactly "/"; a configuration target takes "/" (the target
 * resource itself) or "/<child>…" with a leading slash and a child-first path.
 */
import { nodeToRestconfDataPath, type YangPathSegment } from "./paths.js";

/** RFC 8072 §3 patch operations.
 * @public
 */
export type YangPatchOperation =
  "create" | "delete" | "insert" | "merge" | "move" | "replace" | "remove";
/** Anchor point for insert|move edits (RFC 8072 §3).
 * @public
 */
export type YangPatchWhere = "before" | "after" | "first" | "last";

/** One RFC 8072 §3 edit.
 * @public
 */
export interface YangPatchEdit {
  /** Unique within the patch (RFC 8072 §3). */
  editId: string;
  /** RFC 8072 §3 edit operation. */
  operation: YangPatchOperation;
  /** Absolute (datastore) or child-relative (configuration) target path expression. */
  /** Absolute (datastore) or child-relative (configuration) target path expression. */
  target: string;
  /** Required for insert|move with where before|after; refused otherwise. */
  point?: string;
  /** Only for insert|move; defaults to last on the wire when omitted. */
  /** Only for insert|move; defaults to last on the wire when omitted. */
  where?: YangPatchWhere;
  /** Required for create|merge|replace|insert; refused for delete|move|remove.
   * @public
   */
  value?: Record<string, unknown>;
}

/** Options for {@link createRestconfYangPatchRequest}.
 * @public
 */
export interface YangPatchOptions {
  /** Audit identifier echoed back in the status (RFC 8072 §3); required. */
  patchId: string;
  /** Optional audit comment echoed back in the status. */
  comment?: string;
  /** Configuration-resource path; empty (default) targets the datastore root.
   * @public
   */
  targetPath?: readonly YangPathSegment[];
  /** RESTCONF root prefix (default `/restconf`). */
  restconfRoot?: string;
}

/** A fully-formed yang-patch request ready to hand to the RESTCONF client.
 * @public
 */
export interface YangPatchRequest {
  /** Always `PATCH`. */
  method: "PATCH";
  /** RESTCONF yang-patch path (module-qualified). */
  path: string;
  /** Content-Type and Accept headers (yang-patch+json / yang-patch-status+json). */
  headers: {
    "Content-Type": "application/yang-patch+json";
    Accept: "application/yang-patch-status+json";
  };
  /** Fully-formed RFC 8072 patch body. */
  body: Record<string, unknown>;
}

const OPERATIONS: readonly YangPatchOperation[] = [
  "create",
  "delete",
  "insert",
  "merge",
  "move",
  "replace",
  "remove",
];
const WHERES: readonly YangPatchWhere[] = ["before", "after", "first", "last"];
const VALUE_OPS: readonly YangPatchOperation[] = [
  "create",
  "merge",
  "replace",
  "insert",
];
const POINT_OPS: readonly YangPatchOperation[] = ["insert", "move"];

function requireTarget(target: string, configuration: boolean): void {
  if (typeof target !== "string" || target.trim() === "") {
    throw new Error("YANG Patch edit target is required");
  }
  if (!target.startsWith("/")) {
    throw new Error(`YANG Patch target '${target}' must start with '/'`);
  }
  if (!configuration && target === "/") {
    throw new Error("YANG Patch datastore target must not be exactly '/'");
  }
}

function renderEdit(edit: YangPatchEdit): Record<string, unknown> {
  const rendered: Record<string, unknown> = {
    "edit-id": edit.editId,
    operation: edit.operation,
    target: edit.target,
  };
  if (edit.point !== undefined) {
    rendered.point = edit.point;
  }
  if (edit.where !== undefined) {
    rendered.where = edit.where;
  }
  if (edit.value !== undefined) {
    rendered.value = edit.value;
  }
  return rendered;
}

function validateEditIdentity(edit: YangPatchEdit, seen: Set<string>): void {
  if (typeof edit?.editId !== "string" || edit.editId.trim() === "") {
    throw new Error("YANG Patch edit requires a non-empty edit-id");
  }
  if (seen.has(edit.editId)) {
    throw new Error(`YANG Patch edit-id '${edit.editId}' is duplicated`);
  }
  seen.add(edit.editId);
  if (!OPERATIONS.includes(edit.operation)) {
    throw new Error(
      `YANG Patch operation '${edit.operation}' is not one of: ${OPERATIONS.join(", ")}`,
    );
  }
}

function validateEditPoint(edit: YangPatchEdit, configuration: boolean): void {
  requireTarget(edit.target, configuration);
  if (
    edit.point !== undefined &&
    (typeof edit.point !== "string" || !edit.point.startsWith("/"))
  ) {
    throw new Error(
      `YANG Patch point '${edit.point}' must be an absolute path expression starting with '/'`,
    );
  }
  const needsPoint =
    POINT_OPS.includes(edit.operation) &&
    (edit.where === "before" || edit.where === "after");
  if (needsPoint && edit.point === undefined) {
    throw new Error(
      `YANG Patch ${edit.operation} with where '${edit.where}' requires a point`,
    );
  }
  if (!needsPoint && edit.point !== undefined) {
    throw new Error(
      `YANG Patch point is only valid for insert|move with where before|after`,
    );
  }
}

function validateEditWhereAndValue(edit: YangPatchEdit): void {
  if (edit.where !== undefined) {
    if (!WHERES.includes(edit.where)) {
      throw new Error(
        `YANG Patch where '${edit.where}' is not one of: ${WHERES.join(", ")}`,
      );
    }
    if (!POINT_OPS.includes(edit.operation)) {
      throw new Error(`YANG Patch where is only valid for insert|move`);
    }
  }
  if (VALUE_OPS.includes(edit.operation) && edit.value === undefined) {
    throw new Error(`YANG Patch ${edit.operation} requires a value`);
  }
  if (!VALUE_OPS.includes(edit.operation) && edit.value !== undefined) {
    throw new Error(`YANG Patch ${edit.operation} does not accept a value`);
  }
}

function validatePatchOptions(
  edits: readonly YangPatchEdit[],
  options: YangPatchOptions,
): void {
  if (!Array.isArray(edits) || edits.length === 0) {
    throw new Error("YANG Patch requires at least one edit");
  }
  if (typeof options?.patchId !== "string" || options.patchId.trim() === "") {
    throw new Error("YANG Patch requires a non-empty patchId");
  }
  if (options.comment !== undefined && typeof options.comment !== "string") {
    throw new Error("YANG Patch comment must be a string");
  }
}

/** Build an RFC 8072 yang-patch request from validated edits.
 * @param edits - The validated yang-patch edits to carry.
 * @param options - Target path, patch id and comment.
 * @returns The prepared yang-patch request.
 *
 * @public
 */
export function createRestconfYangPatchRequest(
  edits: readonly YangPatchEdit[],
  options: YangPatchOptions,
): YangPatchRequest {
  validatePatchOptions(edits, options);

  const configuration = (options.targetPath?.length ?? 0) > 0;
  const seen = new Set<string>();
  for (const edit of edits) {
    validateEditIdentity(edit, seen);
    validateEditPoint(edit, configuration);
    validateEditWhereAndValue(edit);
  }

  // Key order follows the RFC examples: patch-id, comment, edit.
  const wrapper: Record<string, unknown> = { "patch-id": options.patchId };
  if (options.comment !== undefined) {
    wrapper.comment = options.comment;
  }
  wrapper.edit = edits.map(renderEdit);

  return {
    method: "PATCH",
    path: nodeToRestconfDataPath(
      options.targetPath ?? [],
      options.restconfRoot,
    ),
    headers: {
      "Content-Type": "application/yang-patch+json",
      Accept: "application/yang-patch-status+json",
    },
    body: { "ietf-yang-patch:yang-patch": wrapper },
  };
}
function textOf(value: unknown): string | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (Array.isArray(value)) {
    return textOf(value[0]);
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return String(value);
  }
  return undefined;
}

function errorOf(raw: unknown): YangPatchStatusError | undefined {
  if (
    raw === undefined ||
    raw === null ||
    typeof raw !== "object" ||
    Array.isArray(raw)
  ) {
    return undefined;
  }
  const record = raw as Record<string, unknown>;
  const error: YangPatchStatusError = {};
  const type = textOf(record["error-type"]);
  const tag = textOf(record["error-tag"]);
  const path = textOf(record["error-path"]);
  const message = textOf(record["error-message"]);
  if (type !== undefined) {
    error.errorType = type;
  }
  if (tag !== undefined) {
    error.errorTag = tag;
  }
  if (path !== undefined) {
    error.errorPath = path;
  }
  if (message !== undefined) {
    error.errorMessage = message;
  }
  return error;
}

function errorsOf(raw: unknown): readonly YangPatchStatusError[] {
  if (
    raw === undefined ||
    raw === null ||
    typeof raw !== "object" ||
    Array.isArray(raw)
  ) {
    return [];
  }
  const list = (raw as Record<string, unknown>).error;
  if (!Array.isArray(list)) {
    return [];
  }
  return list
    .map(errorOf)
    .filter((error): error is YangPatchStatusError => error !== undefined);
}

/** One error reported by a yang-patch-status reply.
 * @public
 */
export interface YangPatchStatusError {
  /** RFC 8040 §7 error-type (optional). */
  errorType?: string;
  /** RFC 8040 §7 error-tag (optional). */
  errorTag?: string;
  /** RFC 8040 §7 error-path (optional). */
  errorPath?: string;
  /** RFC 8040 §7 error-message (optional). */
  errorMessage?: string;
}

/** Per-edit outcome from a yang-patch-status reply.
 * @public
 */
export interface YangPatchStatusEdit {
  /** Edit identifier from the patch (echoed back). */
  editId: string;
  /** True when the edit succeeded. */
  ok: boolean;
  /** Per-edit errors (empty when ok). */
  errors: readonly YangPatchStatusError[];
}

/** Parsed RFC 8072 yang-patch-status reply.
 * @public
 */
export interface YangPatchStatus {
  /** Audit identifier echoed back (undefined when the reply omits it). */
  patchId: string | undefined;
  /** True when every edit succeeded and no global errors remain. */
  ok: boolean;
  /** Reply-level errors (outside any edit). */
  globalErrors: readonly YangPatchStatusError[];
  /** Per-edit outcomes in reply order. */
  edits: readonly YangPatchStatusEdit[];
}

/** Read a yang-patch-status reply; undefined when the wrapper is absent. */
/** Parse one edit-status entry; malformed entries and entries without an edit-id are skipped. */
function editStatusEntry(entry: unknown): YangPatchStatusEdit | undefined {
  if (
    entry === undefined ||
    entry === null ||
    typeof entry !== "object" ||
    Array.isArray(entry)
  ) {
    return undefined;
  }
  const item = entry as Record<string, unknown>;
  const editId = textOf(item["edit-id"]);
  if (editId === undefined) {
    return undefined;
  }
  return {
    editId,
    ok: item.ok !== undefined,
    errors: errorsOf(item.errors),
  };
}

/** Extract the edit-status list into typed edit entries; malformed entries are skipped. */
function editStatusesOf(
  record: Record<string, unknown>,
): YangPatchStatusEdit[] {
  const editStatus = record["edit-status"];
  if (
    editStatus === undefined ||
    editStatus === null ||
    typeof editStatus !== "object" ||
    Array.isArray(editStatus)
  ) {
    return [];
  }
  const list = (editStatus as Record<string, unknown>).edit;
  if (!Array.isArray(list)) {
    return [];
  }
  const edits: YangPatchStatusEdit[] = [];
  for (const entry of list) {
    const parsed = editStatusEntry(entry);
    if (parsed !== undefined) {
      edits.push(parsed);
    }
  }
  return edits;
}

/** Prefer the server's global-errors; fall back to the legacy errors key. */
function globalErrorsOf(
  record: Record<string, unknown>,
): readonly YangPatchStatusError[] {
  const global = errorsOf(record["global-errors"]);
  return global.length > 0 ? global : errorsOf(record.errors);
}

/** Unwrap the yang-patch-status envelope; undefined when either shape is absent.
 * @public
 */
function statusWrapper(body: unknown): Record<string, unknown> | undefined {
  if (
    body === undefined ||
    body === null ||
    typeof body !== "object" ||
    Array.isArray(body)
  ) {
    return undefined;
  }
  const wrapper = (body as Record<string, unknown>)[
    "ietf-yang-patch:yang-patch-status"
  ];
  if (
    wrapper === undefined ||
    wrapper === null ||
    typeof wrapper !== "object" ||
    Array.isArray(wrapper)
  ) {
    return undefined;
  }
  return wrapper as Record<string, unknown>;
}

/** Read a yang-patch-status reply; undefined when the wrapper is absent.
 * @param body - The parsed yang-patch-status response body.
 * @returns The patch status, or `undefined` when the wrapper is absent.
 *
 * @public
 */
export function readYangPatchStatus(
  body: unknown,
): YangPatchStatus | undefined {
  const record = statusWrapper(body);
  if (record === undefined) {
    return undefined;
  }

  const globalErrors = globalErrorsOf(record);
  const edits = editStatusesOf(record);

  const wrapperOk = record.ok !== undefined;
  return {
    patchId: textOf(record["patch-id"]),
    ok:
      wrapperOk && globalErrors.length === 0 && edits.every((edit) => edit.ok),
    globalErrors,
    edits,
  };
}
