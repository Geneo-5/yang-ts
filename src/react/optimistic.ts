"use client";

/**
 * §211 — optimistic edit flow as plain functions + one hook:
 *
 *   edit → `validateOptimisticValues` (valid / invalid / indeterminate with
 *   reasons) → decision (`invalid` blocks; `indeterminate` submits with the
 *   reasons visible — the server is the authority) → PATCH/PUT through the
 *   RESTCONF client → outcome with the server reconciliation (`etag`, the
 *   RFC 8040 §7 error fields, transport failures as text).
 *
 * Merge semantics: a value ABSENT from the map means "untouched" — absent
 * never triggers a required error locally (only the server knows what is
 * already stored). Everything the hook exposes is plain data (serializable).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { RestconfRequestError } from "../restconf/client.js";
import type {
  RestconfClient,
  RestconfSendOptions,
} from "../restconf/client.js";
import {
  createRestconfAddRequest,
  createRestconfDeleteRequest,
  createRestconfSetRequest,
  createRestconfUpdateRequest,
  nodeToRestconfDataPath,
  parseLocationHeader,
  type RestconfDataRequest,
  type RestconfResourceData,
  type YangPathSegment,
} from "../restconf/paths.js";
import type { CompiledYangSchema } from "../yang/compiler.js";
import {
  validateFormValue,
  type FormField,
  type FormModel,
} from "../forms/form-model.js";
import {
  restconfErrorToFieldPath,
  type RestconfErrorFieldTarget,
} from "../forms/error-path.js";
import {
  formValuesToRestconfBody,
  type FormValues,
} from "../forms/restconf-body.js";

/** One problem, projected to plain data (code + message + why it stays pending).
 * @public
 */
export interface OptimisticProblem {
  /** Schema path the problem belongs to. */
  path: string;
  /** Machine-readable problem code (or `pending.<kind>` for local passes). */
  code: string;
  /** Human-readable problem message. */
  message: string;
  /** True for must/when/if-feature/pending checks the local pass cannot judge. */
  pending: boolean;
}

/** Local pass verdict: valid / invalid / indeterminate plus its problems.
 * @public
 */
export interface OptimisticLocalVerdict {
  /** Local verdict: valid, invalid or indeterminate. */
  status: "valid" | "invalid" | "indeterminate";
  /** Problems found by the local pass (empty when valid). */
  problems: readonly OptimisticProblem[];
}

/**
 * Validate the submitted values against the model's fields. Merge semantics:
 * an absent value means "untouched" and is skipped entirely. List entries
 * (arrays of records at the `[*]` path) are validated entry by entry with the
 * entry number attached to the problems.
 * @public
 */
function pushFieldProblems(
  problems: OptimisticProblem[],
  field: FormField,
  raw: unknown,
): void {
  const verdict = validateFormValue(field, raw);
  for (const error of verdict.errors) {
    problems.push({
      path: field.path,
      code: error.code,
      message: error.message,
      pending: false,
    });
  }
  for (const constraint of verdict.pending) {
    problems.push({
      path: field.path,
      code: `pending.${constraint.kind}`,
      message: constraint.errorMessage ?? constraint.expression,
      pending: true,
    });
  }
}

function collectListPaths(scoped: readonly FormField[]): Set<string> {
  const listPaths = new Set<string>();
  for (const field of scoped) {
    for (const step of field.path.slice(1).split("/")) {
      if (step.endsWith("[*]")) {
        const marker = field.path.indexOf(`/${step}`);
        listPaths.add(field.path.slice(0, marker + step.length + 1));
      }
    }
  }
  return listPaths;
}

function visitScope(
  scoped: readonly FormField[],
  scopeValues: FormValues,
  problems: OptimisticProblem[],
): void {
  for (const field of scoped) {
    const raw = scopeValues[field.path];
    if (raw === undefined) {
      continue;
    } // merge semantics: untouched
    pushFieldProblems(problems, field, raw);
  }
  // List entries: records keyed by full child field paths (the form bridge's
  // contract); their subtree fields are visited per entry.
  for (const listPath of collectListPaths(scoped)) {
    const entries = scopeValues[listPath];
    if (!Array.isArray(entries)) {
      continue;
    }
    const childFields = scoped.filter((field) =>
      field.path.startsWith(`${listPath}/`),
    );
    entries.forEach((entry, index) => {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        problems.push({
          path: listPath,
          code: "type.entry",
          message: `Entry ${index + 1} of '${listPath}' must be a record of field values.`,
          pending: false,
        });
        return;
      }
      const before = problems.length;
      visitScope(childFields, entry as FormValues, problems);
      for (let at = before; at < problems.length; at++) {
        problems[at] = {
          ...problems[at]!,
          path: `${problems[at]!.path}[#${index + 1}]`,
        };
      }
    });
  }
}

/** Validate submitted values against the model's fields (local pass).
 *
 * @param fields - Model fields to validate.
 * @param values - Submitted values.
 * @returns Local verdict: `status` (`valid` | `indeterminate` | `invalid`) plus the problems found.
 *
 * @public
 */
export function validateOptimisticValues(
  fields: readonly FormField[],
  values: FormValues,
): OptimisticLocalVerdict {
  const problems: OptimisticProblem[] = [];
  visitScope(fields, values, problems);
  const localStatus = problems.some((problem) => !problem.pending)
    ? "invalid"
    : problems.length
      ? "indeterminate"
      : "valid";
  return { status: localStatus, problems };
}

/** Outcome of one submit — plain data throughout (§211's reconcile shape).
 * @public
 */
export type OptimisticEditOutcome =
  | {
      kind: "blocked";
      reason: "invalid" | "on-indeterminate" | "empty-body";
      verdict: OptimisticLocalVerdict;
    }
  | {
      kind: "done";
      status: number;
      etag: string | undefined;
      location?: readonly YangPathSegment[];
      verdict: OptimisticLocalVerdict;
    }
  | { kind: "cancelled" }
  | {
      kind: "failed";
      verdict: OptimisticLocalVerdict;
      server: OptimisticServerFailure;
    };

/** Server-side failure projected to plain data.
 * @public
 */
export interface OptimisticServerFailure {
  /** Server error message. */
  message: string;
  /** Server error name. */
  name: string;
  /** HTTP status of the failure (undefined on transport failure). */
  httpStatus: number | undefined;
  /** RFC 8040 §7 error-type (undefined when absent). */
  errorType: string | undefined;
  /** RFC 8040 §7 error-tag (undefined when absent). */
  errorTag: string | undefined;
  /** RFC 8040 §7 error-path (undefined when absent). */
  errorPath: string | undefined;
  /** RFC 8040 §7 error-message entries. */
  errorMessages: readonly string[];
  /** 10.1.5 resolution of the server's error-path against the model — omitted when it cannot be resolved, never guessed.
   * @public
   */
  fieldErrors?: RestconfErrorFieldTarget | undefined;
}

/** Options for {@link useOptimisticEdit}.
 * @public
 */
export interface OptimisticEditOptions {
  /** RESTCONF client (undefined → submits refuse locally). */
  client: RestconfClient | undefined;
  /** The form model converts values to the RFC 7951 body (§195 contract). */
  model: FormModel;
  /** Target resource (module-qualified at the last step by the request builders). */
  /** Target resource (module-qualified at the last step by the request builders). */
  resource: { module: string; name: string };
  /** RESTCONF path segments to the resource (keys / leaf-list values included); default = the top-level resource itself. */
  path?: readonly YangPathSegment[] | undefined;
  /** PATCH (merge, 204) by default; PUT replaces (201 created / 204 replaced); POST creates (201 + Location); DELETE removes (204). */
  method?: "PATCH" | "PUT" | "POST" | "DELETE" | undefined;
  /** Compiled schema — parses the create outcome's `Location` header back into segments (omit: location stays unparsed). */
  schema?: CompiledYangSchema | undefined;
  /** The last read of the edit target — fills `If-Match` when its path IS the target (validators belong to one resource). */
  read?: OptimisticReadContext | undefined;
  /** RESTCONF root prefix (default `/restconf`). */
  restconfRoot?: string | undefined;
  /**
   * `invalid` (default) and `empty-body` always block; `indeterminate` submits
   * with its pending reasons visible so the server stays the authority.
   * @public
   */
  onIndeterminate?: "submit" | "block" | undefined;
}

/** The last read of the edit target — fills `If-Match` when its path IS the target.
 * @public
 */
export interface OptimisticReadContext {
  /** The data-resource path the host read (exactly what `useRestconfResource` was pointed at).
   * @public
   */
  path: readonly YangPathSegment[];
  /** ETag of that read (from the ready state); undefined → no header. */
  etag: string | undefined;
}

/** Per-submit overrides (If-Match etag, extra headers, a signal).
 * @public
 */
export interface OptimisticSubmitOptions {
  /** Per-submit If-Match etag override. */
  etag?: string;
  /** Extra per-submit headers. */
  headers?: Record<string, string>;
  /** Per-submit abort signal. */
  signal?: AbortSignal;
}

/** Lifecycle of the last optimistic submit.
 * @public
 */
export type OptimisticEditState = {
  /** Lifecycle of the last submit (idle/blocked/sending/done/failed). */
  status: "idle" | "blocked" | "sending" | "done" | "failed";
  /** The last submit outcome (undefined before the first submit). */
  outcome: OptimisticEditOutcome | undefined;
};

/** Extract the edit payload from the model envelope — PATCH/PUT wrap the target resource, POST only the new child. */
function deriveResourceData(
  envelope: Record<string, unknown>,
  path: readonly YangPathSegment[],
  resource: { module: string; name: string },
  method: "PATCH" | "PUT" | "POST" | "DELETE",
): RestconfResourceData {
  if (method !== "POST") {
    return envelope[
      `${resource.module}:${resource.name}`
    ] as RestconfResourceData;
  }
  const child = path[path.length - 1]!;
  const intermediates = path.slice(0, -1);
  if (intermediates.length === 0) {
    return envelope[`${child.module}:${child.name}`] as RestconfResourceData;
  }
  const top = intermediates[0]!;
  let subtree: unknown = envelope[`${top.module}:${top.name}`];
  for (const segment of [...intermediates.slice(1), child]) {
    subtree = (subtree as Record<string, unknown> | undefined)?.[segment.name];
  }
  return subtree as RestconfResourceData;
}

function isEmptyBody(data: RestconfResourceData): boolean {
  return (
    data === undefined ||
    (typeof data === "object" &&
      data !== null &&
      !Array.isArray(data) &&
      Object.keys(data).length === 0)
  );
}

function buildEditRequest(
  method: "PATCH" | "PUT" | "POST" | "DELETE",
  path: readonly YangPathSegment[],
  resource: { module: string; name: string },
  child: YangPathSegment,
  resourceData: RestconfResourceData,
  restconfRoot: string | undefined,
): RestconfDataRequest {
  if (method === "DELETE") {
    return createRestconfDeleteRequest(path, restconfRoot);
  }
  if (method === "POST") {
    return createRestconfAddRequest(
      path.slice(0, -1),
      { module: child.module, name: child.name, data: resourceData },
      restconfRoot,
    );
  }
  if (method === "PUT") {
    return createRestconfSetRequest(
      path,
      { module: resource.module, name: resource.name, data: resourceData },
      restconfRoot,
    );
  }
  return createRestconfUpdateRequest(
    path,
    { module: resource.module, name: resource.name, data: resourceData },
    restconfRoot,
  );
}

function sendingOptions(
  read: OptimisticReadContext | undefined,
  path: readonly YangPathSegment[],
  restconfRoot: string | undefined,
  submitOptions: OptimisticSubmitOptions,
): RestconfSendOptions {
  // If-Match: an explicit per-submit etag wins; otherwise the ETag of a read
  // of the SAME data-resource path fills it — an ancestor or descendant read
  // is not valid for this resource and yields no header (never guessed).
  const readUri =
    read !== undefined
      ? nodeToRestconfDataPath(read.path, restconfRoot)
      : undefined;
  const targetUri = nodeToRestconfDataPath(path, restconfRoot);
  const readEtag =
    read !== undefined && readUri === targetUri ? read.etag : undefined;
  const etag = submitOptions.etag ?? readEtag;
  return {
    ...(etag ? { headers: { "If-Match": etag } } : {}),
    ...(submitOptions.signal ? { signal: submitOptions.signal } : {}),
  };
}

function unexpectedStatusOutcome(
  method: string,
  status: number,
  expected: readonly number[],
  verdict: OptimisticLocalVerdict,
): OptimisticEditOutcome {
  return {
    kind: "failed",
    verdict,
    server: {
      message: `Unexpected success status ${status} for ${method} (expected ${expected.join(" or ")})`,
      name: "UnexpectedStatus",
      httpStatus: status,
      errorType: undefined,
      errorTag: undefined,
      errorPath: undefined,
      errorMessages: [],
    },
  };
}

function locationFailure(
  message: string,
  name: string,
  status: number,
  verdict: OptimisticLocalVerdict,
): OptimisticEditOutcome {
  return {
    kind: "failed",
    verdict,
    server: {
      message,
      name,
      httpStatus: status,
      errorType: undefined,
      errorTag: undefined,
      errorPath: undefined,
      errorMessages: [],
    },
  };
}

/** Reconcile a 2xx answer into the done/failed outcome (POST additionally re-parses Location).
 * @public
 */
function reconcileResponse(
  response: { status: number; headers: { get(name: string): string | null } },
  method: "PATCH" | "PUT" | "POST" | "DELETE",
  schema: CompiledYangSchema | undefined,
  restconfRoot: string | undefined,
  verdict: OptimisticLocalVerdict,
): OptimisticEditOutcome {
  const status = response.status;
  // RFC 8040 outcomes: POST 201, PUT 201 (created) / 204 (replaced), PATCH and
  // DELETE 204 — anything else is a protocol violation, not a success.
  const expected =
    method === "POST" ? [201] : method === "PUT" ? [201, 204] : [204];
  if (!expected.includes(status)) {
    return unexpectedStatusOutcome(method, status, expected, verdict);
  }
  const etag = response.headers.get("ETag") ?? undefined;
  let location: readonly YangPathSegment[] | undefined;
  if (method === "POST") {
    const raw = response.headers.get("Location");
    if (raw === null) {
      return locationFailure(
        "Create answered 201 without a Location header",
        "MissingLocation",
        status,
        verdict,
      );
    }
    if (schema !== undefined) {
      try {
        location = parseLocationHeader(raw, schema, restconfRoot);
      } catch {
        return locationFailure(
          "Create answered 201 with an unparseable Location header",
          "UnparseableLocation",
          status,
          verdict,
        );
      }
    }
  }
  return {
    kind: "done",
    status,
    etag,
    ...(location !== undefined ? { location } : {}),
    verdict,
  };
}

function blockedVerdictOutcome(
  verdict: OptimisticLocalVerdict,
  onIndeterminate: "submit" | "block",
): OptimisticEditOutcome | undefined {
  if (verdict.status === "invalid") {
    return { kind: "blocked", reason: "invalid", verdict };
  }
  if (verdict.status === "indeterminate" && onIndeterminate === "block") {
    return { kind: "blocked", reason: "on-indeterminate", verdict };
  }
  return undefined;
}

function missingClientOutcome(
  verdict: OptimisticLocalVerdict,
): OptimisticEditOutcome {
  return {
    kind: "failed",
    verdict,
    server: {
      message: "No RESTCONF client configured",
      name: "RestconfClientMissing",
      httpStatus: undefined,
      errorType: undefined,
      errorTag: undefined,
      errorPath: undefined,
      errorMessages: [],
    },
  };
}

function serverFailureOutcome(
  error: unknown,
  model: FormModel,
  verdict: OptimisticLocalVerdict,
): OptimisticEditOutcome {
  const errorPath = (error as RestconfRequestError).errorPath;
  const fieldErrors =
    errorPath !== undefined
      ? restconfErrorToFieldPath(model, errorPath)
      : undefined;
  const server: OptimisticServerFailure = {
    message: error instanceof Error ? error.message : String(error),
    name: (error as { name?: string }).name ?? "Error",
    httpStatus: (error as { status?: number }).status,
    errorType: (error as RestconfRequestError).errorType,
    errorTag: (error as RestconfRequestError).errorTag,
    errorPath,
    errorMessages: (error as RestconfRequestError).errorMessages ?? [],
    ...(fieldErrors !== undefined ? { fieldErrors } : {}),
  };
  return { kind: "failed", verdict, server };
}

function errorOutcome(
  error: unknown,
  model: FormModel,
  verdict: OptimisticLocalVerdict,
): { status: "idle" | "failed"; outcome: OptimisticEditOutcome } {
  if ((error as Error)?.name === "AbortError") {
    return { status: "idle", outcome: { kind: "cancelled" } };
  }
  return {
    status: "failed",
    outcome: serverFailureOutcome(error, model, verdict),
  };
}

/** Submit form values optimistically with local validation and reconciliation.
 *
 * @param options - `client`/`model`/`resource`/`path`/`method`/`schema`/`etag`/`headers`/`signal`/`onIndeterminate`.
 * @returns Lifecycle state plus `submit(values, submitOptions?)`.
 *
 * @public
 */
export function useOptimisticEdit(options: OptimisticEditOptions) {
  const [state, setState] = useState<OptimisticEditState>({
    status: "idle",
    outcome: undefined,
  });
  // The latest options live in a ref so `submit` keeps a stable identity even
  // when the caller passes a fresh literal every render; the ref is refreshed
  // after each commit, before any event handler can fire.
  const optionsRef = useRef(options);
  useEffect(() => {
    optionsRef.current = options;
  });

  const submit = useCallback(
    async (
      values: FormValues,
      submitOptions: OptimisticSubmitOptions = {},
    ): Promise<OptimisticEditOutcome> => {
      const {
        client,
        model,
        resource,
        method = "PATCH",
        restconfRoot,
        onIndeterminate = "submit",
      } = optionsRef.current;
      const verdict = validateOptimisticValues(model.fields, values);
      const blocked = blockedVerdictOutcome(verdict, onIndeterminate);
      if (blocked) {
        setState({ status: "blocked", outcome: blocked });
        return blocked;
      }
      if (!client) {
        const outcome = missingClientOutcome(verdict);
        setState({ status: "failed", outcome });
        return outcome;
      }
      // The model's own body contract produces the RFC 7951 envelope. The instance
      // is the LAST path segment; PATCH/PUT wrap the target resource, POST wraps
      // only the new child (RFC 8040 §4.4.1) under its own key.
      const envelope = formValuesToRestconfBody(model, values);
      const path = optionsRef.current.path ?? [
        { module: resource.module, name: resource.name },
      ];
      const child = path[path.length - 1]!;
      const resourceData = deriveResourceData(envelope, path, resource, method);
      // Merge semantics: an absent value means untouched, so an empty top-level
      // record carries no edit at all — sending it would only confuse the server.
      if (isEmptyBody(resourceData)) {
        // §211: never send an empty payload silently — the UI decides what to (re)target.
        const outcome: OptimisticEditOutcome = {
          kind: "blocked",
          reason: "empty-body",
          verdict,
        };
        setState({ status: "blocked", outcome });
        return outcome;
      }
      const request = buildEditRequest(
        method,
        path,
        resource,
        child,
        resourceData,
        restconfRoot,
      );
      const sending = sendingOptions(
        optionsRef.current.read,
        path,
        restconfRoot,
        submitOptions,
      );
      setState({ status: "sending", outcome: undefined });
      try {
        const response = await client.send(request, sending);
        const outcome = reconcileResponse(
          response,
          method,
          optionsRef.current.schema,
          restconfRoot,
          verdict,
        );
        setState({
          status: outcome.kind === "done" ? "done" : "failed",
          outcome,
        });
        return outcome;
      } catch (error) {
        const { status, outcome } = errorOutcome(
          error,
          optionsRef.current.model,
          verdict,
        );
        setState({ status, outcome });
        return outcome;
      }
    },
    [],
  );

  return { ...state, submit };
}
