"use client";

/** §208 — headless hooks over the form model, validation and RESTCONF resources. */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CompiledYangSchema } from "../yang/compiler.js";
import type { InstanceValidationOptions, InstanceValidationResult } from "../validation/validate-instance.js";
import { validateDataTree } from "../validation/validate-instance.js";
import type { CandidateOptions, CandidateResult } from "../validation/candidates.js";
import { evaluateCandidates } from "../validation/candidates.js";
import {
  createFormModel, validateFormValue,
  type FormField, type FormModel, type FormModelOptions, type FormValidationResult,
} from "../forms/form-model.js";
import type { YangPathSegment } from "../restconf/paths.js";
import { createRestconfGetRequest, readRestconfData } from "../restconf/paths.js";
import type { RestconfClient, RestconfSendOptions } from "../restconf/client.js";
import { useYangSchema } from "./provider.js";

/** Form metadata of the current schema; `undefined` while loading/errored. */
export function useFormModel(options: FormModelOptions = {}): FormModel | undefined {
  const state = useYangSchema();
  const { module, modules } = options;
  return useMemo(
    () => state.status === "ready"
      ? createFormModel(state.schema, { ...(module !== undefined ? { module } : {}), ...(modules ? { modules } : {}) })
      : undefined,
    [state, module, modules],
  );
}

/** Form-level validation of one field value; `undefined` without a field. */
export function useFieldValidation(
  field: FormField | undefined,
  value: unknown,
  crossReference?: Parameters<typeof validateFormValue>[2],
): FormValidationResult | undefined {
  return useMemo(
    () => field ? validateFormValue(field, value, crossReference) : undefined,
    [field, value, crossReference],
  );
}

/** Tree-level validation of an instance document against the provider's schema. */
export function useDataValidation(
  instance: Document | undefined,
  options: InstanceValidationOptions = {},
): InstanceValidationResult | undefined {
  const state = useYangSchema();
  const { includeState, mounts, signal, deadlineMs } = options;
  return useMemo(
    () => state.status === "ready" && instance
      ? validateDataTree(state.schema, instance, {
          ...(includeState !== undefined ? { includeState } : {}),
          ...(mounts ? { mounts } : {}),
          ...(signal ? { signal } : {}),
          ...(deadlineMs !== undefined ? { deadlineMs } : {}),
        })
      : undefined,
    [state, instance, includeState, mounts, signal, deadlineMs],
  );
}

/** Contextual candidates for one node path (enum/bits/boolean domains). */
export function useCandidates(
  instance: Document | undefined,
  path: string | undefined,
  options: CandidateOptions = {},
): CandidateResult | undefined {
  const state = useYangSchema();
  const { bitsSelection, signal, deadlineMs } = options;
  return useMemo(
    () => state.status === "ready" && instance && path !== undefined
      ? evaluateCandidates(state.schema, instance, path, {
          ...(bitsSelection ? { bitsSelection } : {}),
          ...(signal ? { signal } : {}),
          ...(deadlineMs !== undefined ? { deadlineMs } : {}),
        })
      : undefined,
    [state, instance, path, bitsSelection, signal, deadlineMs],
  );
}

/** Plain serializable RESTCONF resource state (§208): data stays raw JSON. */
export interface RestconfResourceState {
  status: "loading" | "ready" | "error";
  data: unknown;
  /** Error message text (RFC 8040 §7 messages included when the body carried them). */
  error: string | undefined;
  /** HTTP status when the server answered (undefined for transport errors). */
  httpStatus: number | undefined;
  /** ETag of the ready read (undefined while loading or on error). */
  etag: string | undefined;
  /** Last-Modified of the ready read (undefined while loading or on error). */
  lastModified: string | undefined;
}

export interface RestconfResourceOptions {
  /** Extract the module-qualified node from the GET body (readRestconfData). */
  resource?: { module: string; name: string } | undefined;
  /** Extra send options (headers, signal, timeout) per request. */
  send?: RestconfSendOptions | undefined;
  /** Extract the data from the parsed JSON body; defaults to readRestconfData or the raw body. */
  select?: ((body: unknown) => unknown) | undefined;
}

/**
 * GET a RESTCONF data resource with loading/error state, cancellation on
 * unmount or path change, and an explicit `refetch`. Data is plain JSON —
 * structured-cloneable for workers and devtools (§208/§210).
 */
export function useRestconfResource(
  client: RestconfClient | undefined,
  path: readonly YangPathSegment[],
  options: RestconfResourceOptions = {},
): RestconfResourceState & { refetch: () => void } {
  const [nonce, setNonce] = useState(0);
  const [state, setState] = useState<RestconfResourceState>({ status: "loading", data: undefined, error: undefined, httpStatus: undefined, etag: undefined, lastModified: undefined });
  const pathKey = JSON.stringify(path);
  const sendKey = options.send ? JSON.stringify({ headers: options.send.headers }) : "";
  useEffect(() => {
    if (!client) return;
    const controller = new AbortController();
    // Keep previously loaded data visible while the next request is in flight.
    setState(previous => ({ status: "loading", data: previous.data, error: undefined, httpStatus: undefined, etag: previous.etag, lastModified: previous.lastModified }));
    client.send(createRestconfGetRequest(JSON.parse(pathKey)), {
      ...options.send,
      signal: controller.signal,
    }).then(async response => {
      const body = await response.json();
      if (controller.signal.aborted) return;
      const selected = options.select ? options.select(body) : (options.resource ? readRestconfData(body, options.resource.module, options.resource.name) : body);
      setState({
        status: "ready", data: selected, error: undefined, httpStatus: response.status,
        etag: response.headers.get("etag") ?? undefined,
        lastModified: response.headers.get("last-modified") ?? undefined,
      });
    }).catch(error => {
      if (controller.signal.aborted || (error as Error)?.name === "AbortError") return;
      setState({
        status: "error", data: undefined,
        error: error instanceof Error ? error.message : String(error),
        httpStatus: (error as { status?: number }).status,
        etag: undefined, lastModified: undefined,
      });
    });
    return () => {
      controller.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, pathKey, sendKey, nonce]);
  const refetch = useCallback(() => setNonce(value => value + 1), []);
  return { ...state, refetch };
}

/** Re-export the schema context so a single React entry covers §208/§209. */
export { YangProvider, useYangSchema, type YangSchemaState, type YangProviderProps } from "./provider.js";
export type { CompiledYangSchema };
