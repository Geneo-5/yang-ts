"use client";

/**
 * 10.4.5 — mutation hook for RPCs and actions (10.1.1): one `invoke` per
 * call, loading/error/output state and cancellation. RPCs target the
 * `/operations` subtree; actions target their data resource with list keys.
 * Structural problems (wrong parent path, input on a no-input operation)
 * reject — programmer errors, mirroring `useOptimisticEdit`. Send failures
 * surface as plain-data outcomes; an abort surfaces as "cancelled" and
 * returns the hook to idle.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  RestconfRequestError,
  type RestconfClient,
  type RestconfSendOptions,
} from "../restconf/client.js";
import {
  createRestconfActionRequest,
  createRestconfRpcRequest,
  readRestconfRpcOutput,
  type YangPathSegment,
} from "../restconf/paths.js";
import type { FormRpcOperation } from "../forms/form-model.js";

export interface RestconfOperationOptions {
  /** Parent path for ACTIONS (keys included) — required for actions, ignored for RPCs. */
  path?: readonly YangPathSegment[] | undefined;
  restconfRoot?: string | undefined;
  /** Static headers forwarded to every invocation. */
  headers?: Readonly<Record<string, string>> | undefined;
  /** Per-invocation request timeout in milliseconds. */
  timeoutMs?: number | undefined;
  /** Host signal — aborting it cancels the in-flight invocation. */
  signal?: AbortSignal | undefined;
}

export type RestconfOperationOutcome =
  | {
      kind: "done";
      status: number;
      output: Record<string, unknown> | undefined;
    }
  | { kind: "cancelled" }
  | {
      kind: "failed";
      message: string;
      name: string;
      httpStatus: number | undefined;
      errorType: string | undefined;
      errorTag: string | undefined;
      errorMessages: readonly string[];
    };

export interface RestconfOperationState {
  status: "idle" | "sending" | "done" | "error";
  /** Read output of the last done invocation (plain data); undefined otherwise. */
  output: Record<string, unknown> | undefined;
  outcome: RestconfOperationOutcome | undefined;
}

function missingOutcome(
  name: string,
  message: string,
): RestconfOperationOutcome {
  return {
    kind: "failed",
    message,
    name,
    httpStatus: undefined,
    errorType: undefined,
    errorTag: undefined,
    errorMessages: [],
  };
}

export function useRestconfOperation(
  client: RestconfClient | undefined,
  operation: FormRpcOperation | undefined,
  options: RestconfOperationOptions = {},
): RestconfOperationState & {
  invoke: (
    input?: Record<string, unknown>,
  ) => Promise<RestconfOperationOutcome>;
  cancel: () => void;
} {
  const [state, setState] = useState<RestconfOperationState>({
    status: "idle",
    output: undefined,
    outcome: undefined,
  });
  // The latest arguments live in a ref so `invoke` keeps a stable identity even
  // when the caller passes fresh literals every render; the ref is refreshed
  // after each commit, before any event handler can fire.
  const argsRef = useRef({ client, operation, options });
  useEffect(() => {
    argsRef.current = { client, operation, options };
  });
  const controllerRef = useRef<AbortController | undefined>(undefined);

  const cancel = useCallback(() => {
    controllerRef.current?.abort();
  }, []);

  const invoke = useCallback(
    async (
      input?: Record<string, unknown>,
    ): Promise<RestconfOperationOutcome> => {
      const {
        client: currentClient,
        operation: currentOperation,
        options: currentOptions,
      } = argsRef.current;
      if (currentOperation === undefined) {
        const outcome = missingOutcome(
          "OperationMissing",
          "No operation configured",
        );
        setState({ status: "error", output: undefined, outcome });
        return outcome;
      }
      if (currentClient === undefined) {
        const outcome = missingOutcome(
          "RestconfClientMissing",
          "No RESTCONF client configured",
        );
        setState({ status: "error", output: undefined, outcome });
        return outcome;
      }
      // Structural build stays OUTSIDE the try: a wrong parent path or an input
      // on a no-input operation is a programmer error and rejects, mirroring
      // useOptimisticEdit — state is left untouched.
      const request =
        currentOperation.kind === "action"
          ? createRestconfActionRequest(
              currentOperation,
              currentOptions.path ?? [],
              input,
              currentOptions.restconfRoot,
            )
          : createRestconfRpcRequest(
              currentOperation,
              input,
              currentOptions.restconfRoot,
            );
      const controller = new AbortController();
      controllerRef.current = controller;
      const hostSignal = currentOptions.signal;
      if (hostSignal) {
        if (hostSignal.aborted) {
          controller.abort(hostSignal.reason);
        } else {
          hostSignal.addEventListener(
            "abort",
            () => controller.abort(hostSignal.reason),
            { once: true },
          );
        }
      }
      setState({ status: "sending", output: undefined, outcome: undefined });
      const extras: RestconfSendOptions = {
        ...(currentOptions.headers !== undefined
          ? { headers: currentOptions.headers }
          : {}),
        ...(currentOptions.timeoutMs !== undefined
          ? { timeoutMs: currentOptions.timeoutMs }
          : {}),
        signal: controller.signal,
      };
      try {
        const response = await currentClient.send(request, extras);
        const body = await response.json();
        const output = readRestconfRpcOutput(currentOperation, body);
        const outcome: RestconfOperationOutcome = {
          kind: "done",
          status: response.status,
          output,
        };
        setState({ status: "done", output, outcome });
        return outcome;
      } catch (error) {
        if ((error as Error)?.name === "AbortError") {
          const outcome: RestconfOperationOutcome = { kind: "cancelled" };
          setState({ status: "idle", output: undefined, outcome });
          return outcome;
        }
        const typed = error as RestconfRequestError;
        const outcome: RestconfOperationOutcome = {
          kind: "failed",
          message: error instanceof Error ? error.message : String(error),
          name: (error as { name?: string }).name ?? "Error",
          httpStatus: (error as { status?: number }).status,
          errorType: typed.errorType,
          errorTag: typed.errorTag,
          errorMessages: typed.errorMessages ?? [],
        };
        setState({ status: "error", output: undefined, outcome });
        return outcome;
      } finally {
        if (controllerRef.current === controller) {
          controllerRef.current = undefined;
        }
      }
    },
    [],
  );

  return { ...state, invoke, cancel };
}
