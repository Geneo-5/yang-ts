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
import type { RestconfClient, RestconfSendOptions } from "../restconf/client.js";
import { createRestconfAddRequest, createRestconfDeleteRequest, createRestconfSetRequest, createRestconfUpdateRequest, parseLocationHeader, type RestconfDataRequest, type RestconfResourceData, type YangPathSegment } from "../restconf/paths.js";
import type { CompiledYangSchema } from "../yang/compiler.js";
import { validateFormValue, type FormField, type FormModel } from "../forms/form-model.js";
import { restconfErrorToFieldPath, type RestconfErrorFieldTarget } from "../forms/error-path.js";
import { formValuesToRestconfBody, type FormValues } from "../forms/restconf-body.js";

/** One problem, projected to plain data (code + message + why it stays pending). */
export interface OptimisticProblem {
  path: string;
  code: string;
  message: string;
  /** True for must/when/if-feature/pending checks the local pass cannot judge. */
  pending: boolean;
}

export interface OptimisticLocalVerdict {
  status: "valid" | "invalid" | "indeterminate";
  problems: readonly OptimisticProblem[];
}

/**
 * Validate the submitted values against the model's fields. Merge semantics:
 * an absent value means "untouched" and is skipped entirely. List entries
 * (arrays of records at the `[*]` path) are validated entry by entry with the
 * entry number attached to the problems.
 */
export function validateOptimisticValues(fields: readonly FormField[], values: FormValues): OptimisticLocalVerdict {
  const problems: OptimisticProblem[] = [];
  const visit = (scoped: readonly FormField[], scopeValues: FormValues): void => {
    for (const field of scoped) {
      const raw = scopeValues[field.path];
      if (raw === undefined) continue; // merge semantics: untouched
      const verdict = validateFormValue(field, raw);
      for (const error of verdict.errors) {
        problems.push({ path: field.path, code: error.code, message: error.message, pending: false });
      }
      for (const constraint of verdict.pending) {
        problems.push({ path: field.path, code: `pending.${constraint.kind}`, message: constraint.errorMessage ?? constraint.expression, pending: true });
      }
    }
    // List entries: records keyed by full child field paths (the form bridge's
    // contract); their subtree fields are visited per entry.
    const listPaths = new Set<string>();
    for (const field of scoped) {
      for (const step of field.path.slice(1).split("/")) {
        if (step.endsWith("[*]")) {
          const marker = field.path.indexOf(`/${step}`);
          listPaths.add(field.path.slice(0, marker + step.length + 1));
        }
      }
    }
    for (const listPath of listPaths) {
      const entries = scopeValues[listPath];
      if (!Array.isArray(entries)) continue;
      const childFields = scoped.filter(field => field.path.startsWith(`${listPath}/`));
      entries.forEach((entry, index) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
          problems.push({ path: listPath, code: "type.entry", message: `Entry ${index + 1} of '${listPath}' must be a record of field values.`, pending: false });
          return;
        }
        const before = problems.length;
        visit(childFields, entry as FormValues);
        for (let at = before; at < problems.length; at++) problems[at] = { ...problems[at]!, path: `${problems[at]!.path}[#${index + 1}]` };
      });
    }
  };
  visit(fields, values);
  const localStatus = problems.some(problem => !problem.pending) ? "invalid"
    : problems.length ? "indeterminate"
    : "valid";
  return { status: localStatus, problems };
}

/** Outcome of one submit — plain data throughout (§211's reconcile shape). */
export type OptimisticEditOutcome =
  | { kind: "blocked"; reason: "invalid" | "on-indeterminate" | "empty-body"; verdict: OptimisticLocalVerdict }
  | { kind: "done"; status: number; etag: string | undefined; location?: readonly YangPathSegment[]; verdict: OptimisticLocalVerdict }
  | { kind: "cancelled" }
  | { kind: "failed"; verdict: OptimisticLocalVerdict; server: OptimisticServerFailure };

export interface OptimisticServerFailure {
  message: string;
  name: string;
  httpStatus: number | undefined;
  errorType: string | undefined;
  errorTag: string | undefined;
  errorPath: string | undefined;
  errorMessages: readonly string[];
  /** 10.1.5 resolution of the server's error-path against the model — omitted when it cannot be resolved, never guessed. */
  fieldErrors?: RestconfErrorFieldTarget | undefined;
}

export interface OptimisticEditOptions {
  client: RestconfClient | undefined;
  /** The form model converts values to the RFC 7951 body (§195 contract). */
  model: FormModel;
  /** Target resource (module-qualified at the last step by the request builders). */
  resource: { module: string; name: string };
  /** RESTCONF path segments to the resource (keys / leaf-list values included); default = the top-level resource itself. */
  path?: readonly YangPathSegment[] | undefined;
  /** PATCH (merge, 204) by default; PUT replaces (201 created / 204 replaced); POST creates (201 + Location); DELETE removes (204). */
  method?: "PATCH" | "PUT" | "POST" | "DELETE" | undefined;
  /** Compiled schema — parses the create outcome's `Location` header back into segments (omit: location stays unparsed). */
  schema?: CompiledYangSchema | undefined;
  restconfRoot?: string | undefined;
  /**
   * `invalid` (default) and `empty-body` always block; `indeterminate` submits
   * with its pending reasons visible so the server stays the authority.
   */
  onIndeterminate?: "submit" | "block" | undefined;
}

/** Per-submit overrides (If-Match etag, extra headers, a signal). */
export interface OptimisticSubmitOptions {
  etag?: string;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export type OptimisticEditState = {
  status: "idle" | "blocked" | "sending" | "done" | "failed";
  outcome: OptimisticEditOutcome | undefined;
};

export function useOptimisticEdit(options: OptimisticEditOptions) {
  const [state, setState] = useState<OptimisticEditState>({ status: "idle", outcome: undefined });
  // The latest options live in a ref so `submit` keeps a stable identity even
  // when the caller passes a fresh literal every render; the ref is refreshed
  // after each commit, before any event handler can fire.
  const optionsRef = useRef(options);
  useEffect(() => { optionsRef.current = options; });

  const submit = useCallback(async (values: FormValues, submitOptions: OptimisticSubmitOptions = {}): Promise<OptimisticEditOutcome> => {
    const { client, model, resource, method = "PATCH", restconfRoot, onIndeterminate = "submit" } = optionsRef.current;
    const verdict = validateOptimisticValues(model.fields, values);
    if (verdict.status === "invalid") {
      const outcome: OptimisticEditOutcome = { kind: "blocked", reason: "invalid", verdict };
      setState({ status: "blocked", outcome });
      return outcome;
    }
    if (verdict.status === "indeterminate" && onIndeterminate === "block") {
      const outcome: OptimisticEditOutcome = { kind: "blocked", reason: "on-indeterminate", verdict };
      setState({ status: "blocked", outcome });
      return outcome;
    }
    if (!client) {
      const outcome: OptimisticEditOutcome = {
        kind: "failed", verdict,
        server: { message: "No RESTCONF client configured", name: "RestconfClientMissing", httpStatus: undefined, errorType: undefined, errorTag: undefined, errorPath: undefined, errorMessages: [] },
      };
      setState({ status: "failed", outcome });
      return outcome;
    }
    // The model's own body contract produces the RFC 7951 envelope. The instance
    // is the LAST path segment; PATCH/PUT wrap the target resource, POST wraps
    // only the new child (RFC 8040 §4.4.1) under its own key.
    const envelope = formValuesToRestconfBody(model, values);
    const path = optionsRef.current.path ?? [{ module: resource.module, name: resource.name }];
    const child = path[path.length - 1]!;
    let resourceData: RestconfResourceData;
    if (method === "POST") {
      const intermediates = path.slice(0, -1);
      let subtree: unknown;
      if (intermediates.length === 0) {
        subtree = envelope[`${child.module}:${child.name}`];
      } else {
        const top = intermediates[0]!;
        subtree = envelope[`${top.module}:${top.name}`];
        for (const segment of [...intermediates.slice(1), child]) {
          subtree = (subtree as Record<string, unknown> | undefined)?.[segment.name];
        }
      }
      resourceData = subtree as RestconfResourceData;
    } else {
      resourceData = envelope[`${resource.module}:${resource.name}`] as RestconfResourceData;
    }
    // Merge semantics: an absent value means untouched, so an empty top-level
    // record carries no edit at all — sending it would only confuse the server.
    const emptyBody = resourceData === undefined
      || (typeof resourceData === "object" && resourceData !== null && !Array.isArray(resourceData) && Object.keys(resourceData).length === 0);
    if (emptyBody) {
      // §211: never send an empty payload silently — the UI decides what to (re)target.
      const outcome: OptimisticEditOutcome = { kind: "blocked", reason: "empty-body", verdict };
      setState({ status: "blocked", outcome });
      return outcome;
    }
    const request: RestconfDataRequest = method === "DELETE"
      ? createRestconfDeleteRequest(path, restconfRoot)
      : method === "POST"
        ? createRestconfAddRequest(path.slice(0, -1), { module: child.module, name: child.name, data: resourceData }, restconfRoot)
        : method === "PUT"
          ? createRestconfSetRequest(path, { module: resource.module, name: resource.name, data: resourceData }, restconfRoot)
          : createRestconfUpdateRequest(path, { module: resource.module, name: resource.name, data: resourceData }, restconfRoot);
    const sending: RestconfSendOptions = {
      ...(submitOptions.etag ? { headers: { "If-Match": submitOptions.etag } } : {}),
      ...(submitOptions.signal ? { signal: submitOptions.signal } : {}),
    };
    setState({ status: "sending", outcome: undefined });
    try {
      const response = await client.send(request, sending);
      const status = response.status;
      // RFC 8040 outcomes: POST 201, PUT 201 (created) / 204 (replaced), PATCH and
      // DELETE 204 — anything else is a protocol violation, not a success.
      const expected = method === "POST" ? [201] : method === "PUT" ? [201, 204] : [204];
      if (!expected.includes(status)) {
        const outcome: OptimisticEditOutcome = {
          kind: "failed", verdict,
          server: { message: `Unexpected success status ${status} for ${method} (expected ${expected.join(" or ")})`, name: "UnexpectedStatus", httpStatus: status, errorType: undefined, errorTag: undefined, errorPath: undefined, errorMessages: [] },
        };
        setState({ status: "failed", outcome });
        return outcome;
      }
      const etag = response.headers.get("ETag") ?? undefined;
      let location: readonly YangPathSegment[] | undefined;
      if (method === "POST") {
        const raw = response.headers.get("Location");
        const fail = (message: string, name: string): OptimisticEditOutcome => ({
          kind: "failed", verdict,
          server: { message, name, httpStatus: status, errorType: undefined, errorTag: undefined, errorPath: undefined, errorMessages: [] },
        });
        if (raw === null) {
          const outcome = fail("Create answered 201 without a Location header", "MissingLocation");
          setState({ status: "failed", outcome });
          return outcome;
        }
        const schema = optionsRef.current.schema;
        if (schema !== undefined) {
          try {
            location = parseLocationHeader(raw, schema, restconfRoot);
          } catch {
            const outcome = fail("Create answered 201 with an unparseable Location header", "UnparseableLocation");
            setState({ status: "failed", outcome });
            return outcome;
          }
        }
      }
      const outcome: OptimisticEditOutcome = { kind: "done", status, etag, ...(location !== undefined ? { location } : {}), verdict };
      setState({ status: "done", outcome });
      return outcome;
    } catch (error) {
      if ((error as Error)?.name === "AbortError") {
        const outcome: OptimisticEditOutcome = { kind: "cancelled" };
        setState({ status: "idle", outcome });
        return outcome;
      }
      const errorPath = (error as RestconfRequestError).errorPath;
      const fieldErrors = errorPath !== undefined ? restconfErrorToFieldPath(optionsRef.current.model, errorPath) : undefined;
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
      const outcome: OptimisticEditOutcome = { kind: "failed", verdict, server };
      setState({ status: "failed", outcome });
      return outcome;
    }
  }, []);

  return { ...state, submit };
}
