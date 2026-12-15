"use client";

/** §208 — React context exposing the engine's compiled schema as plain, serializable state. */
import {
  createContext,
  createElement,
  useContext,
  useEffect,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import type { CompiledYangSchema } from "../yang/compiler.js";

/**
 * Plain serializable state: the compiled schema renders fine, errors become
 * text (never Error objects) so `JSON.stringify`/debuggers show honest values.
 * @public
 */
export type YangSchemaState =
  | { status: "loading" }
  | { status: "ready"; schema: CompiledYangSchema }
  | { status: "error"; error: string };

/** Props for {@link YangProvider}: an already-compiled schema or a compile factory.
 * @public
 */
export interface YangProviderProps {
  /**
   * An already-compiled schema: the provider exposes it from the first render
   * (server render and hydration match — §209). Takes precedence over `compile`.
   */
  schema?: CompiledYangSchema | undefined;
  /**
   * Compilation to run in an effect on mount (§209): the first render shows a
   * loading state and the result hydrates without mismatch. Re-runs when the
   * factory identity changes; results of stale runs are dropped.
   */
  compile?: (() => Promise<CompiledYangSchema>) | undefined;
  /** Subtree rendered with the exposed schema. */
  children?: ReactNode | undefined;
}

const YangSchemaContext = createContext<YangSchemaState | undefined>(undefined);

/** Exposes a compiled schema; initialization happens in an effect, never in render.
 *
 * @param props - `schema` (exposed from the first render) or `compile` (run in an effect; stale runs dropped) plus `children`.
 * @returns Context provider element.
 *
 * @public
 */
export function YangProvider(props: YangProviderProps): ReactElement {
  const { schema, compile, children } = props;
  const [state, setState] = useState<YangSchemaState>(() =>
    schema ? { status: "ready", schema } : { status: "loading" },
  );
  useEffect(() => {
    if (schema) {
      setState((previous) =>
        previous.status === "ready" && previous.schema === schema
          ? previous
          : { status: "ready", schema },
      );
      return;
    }
    if (!compile) {
      return;
    } // no source: stay loading (the caller decides)
    let cancelled = false;
    compile().then(
      (resolved) => {
        if (!cancelled) {
          setState((previous) =>
            previous.status === "ready" && previous.schema === resolved
              ? previous
              : { status: "ready", schema: resolved },
          );
        }
      },
      (error) => {
        if (!cancelled) {
          setState({
            status: "error",
            error: error instanceof Error ? error.message : String(error),
          });
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [schema, compile]);
  return createElement(
    YangSchemaContext.Provider,
    { value: state },
    children ?? null,
  );
}

/** Current schema state; using hooks outside a provider reports an explicit error state.
 *
 * @returns `{ status: "loading" }` | `{ status: "ready"; schema }` | `{ status: "error"; error }`.
 *
 * @public
 */
export function useYangSchema(): YangSchemaState {
  const value = useContext(YangSchemaContext);
  return (
    value ?? {
      status: "error",
      error: "useYangSchema requires a <YangProvider> ancestor",
    }
  );
}
