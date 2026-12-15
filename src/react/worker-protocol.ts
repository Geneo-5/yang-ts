/** §210 — messages between the UI thread and the YANG worker. Plain data only: every field survives `postMessage` structured cloning. */
import type { CompilerDiagnostic } from "../yang/compiler.js";

/** Compile raw module/submodule sources into one compiled schema.
 * @public
 */
export interface YangCompileRequest {
  /** Always `compile`. */
  kind: "compile";
  /** Request identifier (echoed in the reply). */
  id: number;
  /** Complete source texts; the worker parses each and resolves the closure (no loader: pass everything inline). */
  sources: readonly string[];
  /** Compiler options minus anything non-cloneable (budget kept; loaders cannot cross the boundary). */
  enabledFeatures?: readonly string[];
  /** Resource budget for untrusted modules (expansion stops with one `budget-exceeded` diagnostic). */
  maxSchemaNodes?: number;
}

/**
 * Validate an RFC 7951 JSON body: the task turns it into a document (adapter) and validates it.
 * @public
 */
export interface YangValidateJsonRequest {
  /** Always `validate-json`. */
  kind: "validate-json";
  /** Request identifier (echoed in the reply). */
  id: number;
  /** The compiled schema is plain data and clones natively through postMessage. */
  schema: unknown;
  /** The RFC 7951 JSON body (one top-level data node). */
  json: unknown;
  /** validateDataTree options (plain subset: includeState, deadlineMs). */
  includeState?: boolean;
  /** Validation deadline in milliseconds. */
  deadlineMs?: number;
}

/** Schema-carrying request payload (validate / candidates / form-model).
 * @public
 */
export interface YangWorkerSchemaPayload {
  /** Request identifier (echoed in the reply). */
  id: number;
  /** `validate`, `candidates` or `form-model`. */
  kind: "validate" | "candidates" | "form-model";
  /** The compiled schema is plain data and clones natively through postMessage. */
  schema: unknown;
  /** Instance XML text — parsed inside the task handler with the host's parser. */
  /** Instance XML text — parsed inside the task handler with the host's parser. */
  instance?: string;
  /** Candidate path (schema-node path, e.g. `/interfaces/interface/speed`). */
  /** Candidate path (schema-node path, e.g. `/interfaces/interface/speed`). */
  path?: string;
  /** validateDataTree options (plain subset: includeState, deadlineMs).
   * @public
   */
  includeState?: boolean;
  /** Validation deadline in milliseconds. */
  deadlineMs?: number;
}

/** Every message the engine worker understands.
 * @public
 */
export type YangWorkerRequest =
  | YangCompileRequest
  | YangWorkerSchemaPayload
  | YangValidateJsonRequest
  | { kind: "cancel"; id: number };

/**
 * Successful reply for request `id`.
 * @public
 */
export interface YangWorkerResultReply {
  /** Request identifier the reply answers. */
  id: number;
  /** Always `result`. */
  type: "result";
  /** Task result (plain data). */
  value: unknown;
}
/**
 * Failed reply: name/message only (Error objects do not clone usefully).
 * @public
 */
export interface YangWorkerErrorReply {
  /** Request identifier the reply answers. */
  id: number;
  /** Always `error`. */
  type: "error";
  /** Error name (Error objects do not clone usefully). */
  name: string;
  /** Failure detail safe to surface to the host (no stack, no internals). */
  message: string;
}
/** The task was cancelled before completion (or after a `cancel`).
 * @public
 */
export interface YangWorkerCancelledReply {
  /** Request identifier the reply answers. */
  id: number;
  /** Always `cancelled`. */
  type: "cancelled";
}
/** Reply to a {@link YangWorkerRequest}: result, error or cancelled.
 * @public
 */
export type YangWorkerReply =
  YangWorkerResultReply | YangWorkerErrorReply | YangWorkerCancelledReply;

/** Compile diagnostics surface as a result, never an error: they are data.
 * @public
 */
export interface YangCompileResult {
  /** Compiled schema (plain data). */
  schema: unknown;
  /** Compiler findings (budget trips included). */
  diagnostics: readonly CompilerDiagnostic[];
}

/** Names the engine worker understands — check with `isYangWorkerRequest` in custom hosts.
 * @public
 */
export const YANG_WORKER_REQUEST_KINDS = [
  "compile",
  "validate",
  "candidates",
  "form-model",
  "validate-json",
  "cancel",
] as const;
