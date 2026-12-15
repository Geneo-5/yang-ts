"use client";

/**
 * 10.4.8 — `useValidatedGetBody(options)`: turns a GET body into a document
 * (RFC 7951 → XML via `yangJsonToDocument` inside the task) and validates it
 * through `createYangRunner` — worker when one is available, identical
 * main-thread fallback otherwise — without blocking the UI. One validation
 * per semantic option set: the body rides a serialized key so a fresh literal
 * with identical content cannot re-run the task on every render; the schema
 * rides by identity (it is large — keep it stable, module or `useMemo`).
 * An invalid verdict is DATA, never an error: it rides in `result` with the
 * status `done`. Cancellation — host signal, `cancel()`, or unmount — settles
 * the task and surfaces `cancelled`; stale results never reach the screen.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import type { CompiledYangSchema } from "../yang/compiler.js";
import type { InstanceValidationResult } from "../validation/validate-instance.js";
import {
  createYangRunner,
  type YangRunnerTask,
  type YangWorkerTransport,
} from "./runner.js";
import { YangTaskCancelledError } from "./worker-core.js";

/** Options for {@link useValidatedGetBody}.
 * @public
 */
export interface UseValidatedGetBodyOptions {
  /** Compiled schema to validate against (identity — keep stable). */
  schema: CompiledYangSchema;
  /** RFC 7951 JSON body (one top-level data node); absent → the hook stays idle. */
  body?: unknown | undefined;
  /** Worker to delegate to; absent → tasks run on the main thread (fallback). */
  worker?: YangWorkerTransport | undefined;
  /** Parser for the almost-empty placeholder document; defaults to the browser `DOMParser`. Required off-browser. */
  parseXml?: ((text: string) => Document) | undefined;
  /** validateDataTree option: state `config false` data participates. Default true. */
  includeState?: boolean | undefined;
  /** Wall-clock budget in milliseconds over the whole validation. */
  deadlineMs?: number | undefined;
  /** Host signal — aborting cancels the task and surfaces `cancelled`. */
  signal?: AbortSignal | undefined;
}

/** Lifecycle of the validation task plus its verdict.
 * @public
 */
export interface ValidatedGetBodyState {
  /** idle (no body) → running → done (verdict rides in `result`) | error | cancelled. */
  status: "idle" | "running" | "done" | "error" | "cancelled";
  /** The validation verdict; undefined while idle/running/cancelled and on error. */
  result: InstanceValidationResult | undefined;
  /** Failure as text (missing parser, adapter locator, runner error); undefined while healthy.
   * @public
   */
  error: string | undefined;
}

/** Validate an RFC 7951 body against a compiled schema (main thread or worker).
 *
 * @param options - `schema`/`body`/`worker`/`parseXml`/`includeState`/`mounts`/`signal`/`deadlineMs`.
 * @returns Validation state plus a `cancel()`.
 *
 * @public
 */
export function useValidatedGetBody(
  options: UseValidatedGetBodyOptions,
): ValidatedGetBodyState & { cancel: () => void } {
  const [state, setState] = useState<ValidatedGetBodyState>({
    status: "idle",
    result: undefined,
    error: undefined,
  });
  const taskRef = useRef<YangRunnerTask<InstanceValidationResult> | undefined>(
    undefined,
  );
  // The body rides a serialized key: a fresh literal with identical content
  // must not re-run the task. Absent body → "null" → the hook stays idle.
  const bodyKey = JSON.stringify(options.body ?? null);
  const hasBody = bodyKey !== "null";

  useEffect(() => {
    if (!hasBody) {
      return;
    }
    let cancelled = false;
    const Parser = (globalThis as { DOMParser?: typeof DOMParser }).DOMParser;
    const parseXml =
      options.parseXml ??
      (Parser
        ? (text: string): Document =>
            new Parser().parseFromString(text, "application/xml")
        : undefined);
    if (!parseXml) {
      setState({
        status: "error",
        result: undefined,
        error:
          "no DOM parser available: pass `parseXml` or run where `DOMParser` exists",
      });
      return;
    }
    const body = JSON.parse(bodyKey) as unknown;
    const runner = createYangRunner({
      ...(options.worker !== undefined ? { worker: options.worker } : {}),
      parseXml,
    });
    const task = runner.validateJson(options.schema, body, {
      ...(options.includeState !== undefined
        ? { includeState: options.includeState }
        : {}),
      ...(options.deadlineMs !== undefined
        ? { deadlineMs: options.deadlineMs }
        : {}),
    });
    taskRef.current = task;
    setState({ status: "running", result: undefined, error: undefined });
    const signal = options.signal;
    const onAbort = (): void => {
      task.cancel();
    };
    if (signal) {
      if (signal.aborted) {
        task.cancel();
      } else {
        signal.addEventListener("abort", onAbort, { once: true });
      }
    }
    task.then(
      (result) => {
        if (cancelled) {
          return;
        }
        if (taskRef.current === task) {
          taskRef.current = undefined;
        }
        setState({ status: "done", result, error: undefined });
      },
      (error: unknown) => {
        if (cancelled) {
          return;
        }
        if (taskRef.current === task) {
          taskRef.current = undefined;
        }
        if (error instanceof YangTaskCancelledError) {
          setState({
            status: "cancelled",
            result: undefined,
            error: undefined,
          });
          return;
        }
        setState({
          status: "error",
          result: undefined,
          error: error instanceof Error ? error.message : String(error),
        });
      },
    );
    return () => {
      cancelled = true;
      if (signal) {
        signal.removeEventListener("abort", onAbort);
      }
      task.cancel();
      if (taskRef.current === task) {
        taskRef.current = undefined;
      }
    };
    // schema/worker/parseXml/signal identify the task; the body rides the
    // serialized key; includeState/deadlineMs are primitives.
  }, [
    hasBody,
    bodyKey,
    options.schema,
    options.worker,
    options.parseXml,
    options.includeState,
    options.deadlineMs,
    options.signal,
  ]);

  const cancel = useCallback(() => {
    taskRef.current?.cancel();
  }, []);

  if (!hasBody) {
    return { status: "idle", result: undefined, error: undefined, cancel };
  }
  return { ...state, cancel };
}
