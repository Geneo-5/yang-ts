"use client";

/** §208 — headless hooks over the form model, validation and RESTCONF resources. */
import { useCallback, useEffect, useMemo, useState } from "react";
import type { CompiledYangSchema } from "../yang/compiler.js";
import type {
  InstanceValidationOptions,
  InstanceValidationResult,
} from "../validation/validate-instance.js";
import { validateDataTree } from "../validation/validate-instance.js";
import type {
  CandidateOptions,
  CandidateResult,
} from "../validation/candidates.js";
import { evaluateCandidates } from "../validation/candidates.js";
import {
  createFormModel,
  validateFormValue,
  type FormField,
  type FormModel,
  type FormModelOptions,
  type FormValidationResult,
} from "../forms/form-model.js";
import type {
  YangPathSegment,
  RestconfQueryParameters,
} from "../restconf/paths.js";
import {
  createRestconfGetRequest,
  readRestconfData,
} from "../restconf/paths.js";
import type {
  RestconfClient,
  RestconfSendOptions,
} from "../restconf/client.js";
import { useYangSchema } from "./provider.js";

/** Form metadata of the current schema; `undefined` while loading/errored.
 *
 * @param options - `module`/`modules` filter for the form model; absent = the whole schema.
 * @returns Form metadata of the current schema; `undefined` while loading/errored.
 *
 * @public
 */
export function useFormModel(
  options: FormModelOptions = {},
): FormModel | undefined {
  const state = useYangSchema();
  const { module, modules } = options;
  return useMemo(
    () =>
      state.status === "ready"
        ? createFormModel(state.schema, {
            ...(module !== undefined ? { module } : {}),
            ...(modules ? { modules } : {}),
          })
        : undefined,
    [state, module, modules],
  );
}

/** Form-level validation of one field value; `undefined` without a field.
 *
 * @param field - The field to validate; absent → `undefined`.
 * @param value - Raw field value.
 * @param crossReference - Optional cross-field reference; absent = field-local validation only.
 * @returns Validation verdict; `undefined` without a field.
 *
 * @public
 */
export function useFieldValidation(
  field: FormField | undefined,
  value: unknown,
  crossReference?: Parameters<typeof validateFormValue>[2],
): FormValidationResult | undefined {
  return useMemo(
    () => (field ? validateFormValue(field, value, crossReference) : undefined),
    [field, value, crossReference],
  );
}

/** Tree-level validation of an instance document against the provider's schema.
 *
 * @param instance - RFC 7951 XML document to validate; absent → `undefined`.
 * @param options - `includeState`/`mounts`/`signal`/`deadlineMs` passthrough to `validateDataTree`.
 * @returns Tree-level verdict; `undefined` while loading/errored or without an instance.
 *
 * @public
 */
export function useDataValidation(
  instance: Document | undefined,
  options: InstanceValidationOptions = {},
): InstanceValidationResult | undefined {
  const state = useYangSchema();
  const { includeState, mounts, signal, deadlineMs } = options;
  return useMemo(
    () =>
      state.status === "ready" && instance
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

/** Contextual candidates for one node path (enum/bits/boolean domains).
 *
 * @param instance - RFC 7951 XML document.
 * @param path - Node path to compute candidates for; absent → `undefined`.
 * @param options - `bitsSelection`/`signal`/`deadlineMs` passthrough to `evaluateCandidates`.
 * @returns Contextual candidates; `undefined` while loading/errored or without instance/path.
 *
 * @public
 */
export function useCandidates(
  instance: Document | undefined,
  path: string | undefined,
  options: CandidateOptions = {},
): CandidateResult | undefined {
  const state = useYangSchema();
  const { bitsSelection, signal, deadlineMs } = options;
  return useMemo(
    () =>
      state.status === "ready" && instance && path !== undefined
        ? evaluateCandidates(state.schema, instance, path, {
            ...(bitsSelection ? { bitsSelection } : {}),
            ...(signal ? { signal } : {}),
            ...(deadlineMs !== undefined ? { deadlineMs } : {}),
          })
        : undefined,
    [state, instance, path, bitsSelection, signal, deadlineMs],
  );
}

/** Plain serializable RESTCONF resource state (§208): data stays raw JSON.
 * @public
 */
export interface RestconfResourceState {
  /** Load lifecycle: loading, ready or error. */
  status: "loading" | "ready" | "error";
  /** Extracted resource data (undefined while loading or on error). */
  data: unknown;
  /** Error message text (RFC 8040 §7 messages included when the body carried them). */
  error: string | undefined;
  /** HTTP status when the server answered (undefined for transport errors). */
  httpStatus: number | undefined;
  /** ETag of the ready read (undefined while loading or on error). */
  etag: string | undefined;
  /** Last-Modified of the ready read (undefined while loading or on error).
   * @public
   */
  lastModified: string | undefined;
}

/** Options for {@link useRestconfResource}.
 * @public
 */
export interface RestconfResourceOptions {
  /** Extract the module-qualified node from the GET body (readRestconfData). */
  resource?: { module: string; name: string } | undefined;
  /** Extra send options (headers, signal, timeout) per request. */
  send?: RestconfSendOptions | undefined;
  /** Extract the data from the parsed JSON body; defaults to readRestconfData or the raw body. */
  select?: ((body: unknown) => unknown) | undefined;
  /** RESTCONF root for the GET (default `/restconf`). */
  restconfRoot?: string | undefined;
  /** GET query parameters (`depth`, `content`, `with-defaults`, `fields`, …). */
  query?: RestconfQueryParameters | undefined;
}

/**
 * GET a RESTCONF data resource with loading/error state, cancellation on
 * unmount or path change, and an explicit `refetch`. Data is plain JSON —
 * structured-cloneable for workers and devtools (§208/§210).
 * @public
 */
interface RawRead {
  body: unknown;
  status: number;
  etag: string | undefined;
  lastModified: string | undefined;
}

/** GET a RESTCONF data resource with loading/error state and an explicit `refetch`.
 *
 * @param client - RESTCONF client; absent → idle state.
 * @param path - Path segments to the resource (keys / leaf-list values included).
 * @param options - `resource`/`select` extraction, `send` options, `restconfRoot` and `query` for the GET.
 * @returns Loading/error/data state plus an explicit `refetch`.
 *
 * @public
 */
export function useRestconfResource(
  client: RestconfClient | undefined,
  path: readonly YangPathSegment[],
  options: RestconfResourceOptions = {},
): RestconfResourceState & { refetch: () => void } {
  const [nonce, setNonce] = useState(0);
  // The raw answer lives in state; `data` is derived from it with useMemo so a
  // changed `select`/`resource` re-derives without refetching.
  const [raw, setRaw] = useState<RawRead | undefined>(undefined);
  const [failure, setFailure] = useState<
    { message: string; httpStatus: number | undefined } | undefined
  >(undefined);
  const pathKey = JSON.stringify(path);
  // The whole send options ride the key: a changed timeout must re-fire the request.
  const sendKey = JSON.stringify({
    headers: options.send?.headers,
    timeoutMs: options.send?.timeoutMs,
  });
  // The query rides a serialized key too: a fresh literal with identical content must
  // not rebuild the request (and re-fire the effect) on every render.
  const queryKey = JSON.stringify(options.query ?? null);
  const request = useMemo(
    () =>
      createRestconfGetRequest(
        JSON.parse(pathKey),
        options.restconfRoot,
        queryKey === "null"
          ? undefined
          : (JSON.parse(queryKey) as RestconfQueryParameters),
      ),
    [pathKey, options.restconfRoot, queryKey],
  );
  useEffect(() => {
    if (!client) {
      return;
    }
    const controller = new AbortController();
    client
      .send(request, {
        ...(options.send?.headers !== undefined
          ? { headers: options.send.headers }
          : {}),
        ...(options.send?.timeoutMs !== undefined
          ? { timeoutMs: options.send.timeoutMs }
          : {}),
        signal: controller.signal,
      })
      .then(async (response) => {
        const body = await response.json();
        if (controller.signal.aborted) {
          return;
        }
        setFailure(undefined);
        setRaw({
          body,
          status: response.status,
          etag: response.headers.get("etag") ?? undefined,
          lastModified: response.headers.get("last-modified") ?? undefined,
        });
      })
      .catch((error) => {
        if (
          controller.signal.aborted ||
          (error as Error)?.name === "AbortError"
        ) {
          return;
        }
        setRaw(undefined);
        setFailure({
          message: error instanceof Error ? error.message : String(error),
          httpStatus: (error as { status?: number }).status,
        });
      });
    return () => {
      controller.abort();
    };
    // sendKey IS the semantic dependency for the send options (headers + timeout);
    // select/resource are deliberately absent — they derive `data`, not the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [client, request, sendKey, nonce]);
  const { select, resource } = options;
  const data = useMemo(() => {
    if (raw === undefined) {
      return undefined;
    }
    return select
      ? select(raw.body)
      : resource
        ? readRestconfData(raw.body, resource.module, resource.name)
        : raw.body;
  }, [raw, select, resource]);
  const refetch = useCallback(() => setNonce((value) => value + 1), []);
  if (failure !== undefined) {
    return {
      status: "error",
      data: undefined,
      error: failure.message,
      httpStatus: failure.httpStatus,
      etag: undefined,
      lastModified: undefined,
      refetch,
    };
  }
  if (raw === undefined) {
    return {
      status: "loading",
      data: undefined,
      error: undefined,
      httpStatus: undefined,
      etag: undefined,
      lastModified: undefined,
      refetch,
    };
  }
  return {
    status: "ready",
    data,
    error: undefined,
    httpStatus: raw.status,
    etag: raw.etag,
    lastModified: raw.lastModified,
    refetch,
  };
}

/** Re-export the schema context so a single React entry covers §208/§209. */
export {
  YangProvider,
  useYangSchema,
  type YangSchemaState,
  type YangProviderProps,
} from "./provider.js";
export type { CompiledYangSchema };
