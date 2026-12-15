"use client";

/**
 * 10.4.7 — `useYangRestconfSchema(options)`: one call for the §9 pipeline —
 * root discovery (10.2.2), library-flavour detection (10.2.3), the loader,
 * features and deviations (10.2.1), compile and `findSchemaLibraryMismatches`.
 * The whole run happens in an effect; semantic option sets ride serialized
 * keys so a fresh literal cannot recompile on every render, stale runs are
 * dropped, and host factories (`fetchImpl`, `parseXml`, `schemaSource`,
 * `schemaUrlTemplate`) are identities and must be stable — the same rule as
 * `YangProvider`'s `compile` factory.
 */
import { useEffect, useState } from "react";
import { discoverRestconfRoot } from "../restconf/root-discovery.js";
import {
  createRestconfModuleLoader,
  compileInputsFromInventory,
  type YangLibraryInventory,
} from "../restconf/library-loader.js";
import {
  findSchemaLibraryMismatches,
  type SchemaRevisionMismatch,
} from "../restconf/schema-mismatch.js";
import { parseYang } from "../yang/parser.js";
import {
  resolveModuleSet,
  type ModuleSetBudget,
  type ModuleSetDiagnostic,
} from "../yang/module-set.js";
import {
  compileYangModules,
  type CompiledYangSchema,
} from "../yang/compiler.js";
import type { YangModule } from "../yang/ast.js";

/** Options for {@link useYangRestconfSchema}.
 * @public
 */
export interface UseYangRestconfSchemaOptions {
  /** Server origin, e.g. `https://host`. */
  baseUrl: string;
  /** YANG text of the root module — host-owned. */
  rootSource: string;
  /** Pin the RESTCONF root explicitly; absent = discover it (10.2.2). */
  restconfRoot?: string | undefined;
  /** YANG Library resource; default `"auto"` (10.2.3 detection). */
  libraryResource?: string | undefined;
  /** Fetch implementation; defaults to globalThis.fetch when available. */
  fetchImpl?: typeof fetch | undefined;
  /** XRD parser for discovery outside the browser. */
  parseXml?: ((text: string) => Document) | undefined;
  /** Host-owned schema source, forwarded to the loader (identity — keep stable). */
  schemaSource?:
    | ((module: {
        name: string;
        revision?: string;
        namespace?: string;
      }) => Promise<string | undefined> | string | undefined)
    | undefined;
  /** Schema source template, forwarded to the loader (identity — keep stable). */
  schemaUrlTemplate?:
    | ((module: {
        name: string;
        revision?: string;
        namespace?: string;
      }) => string)
    | undefined;
  /** Opt in to the RFC 6022 get-schema fallback (forwarded to the loader). */
  getSchema?: boolean | undefined;
  /** Resolution budget; absent = unlimited — pass explicit values for untrusted servers. */
  budget?: ModuleSetBudget | undefined;
  /** Host signal — aborting stops the run cooperatively; the hook stays in its current state. */
  signal?: AbortSignal | undefined;
}

/** Lifecycle of the discovered + compiled schema.
 * @public
 */
export type YangRestconfSchemaState =
  | { status: "loading" }
  | {
      status: "ready";
      schema: CompiledYangSchema;
      inventory: YangLibraryInventory;
      mismatches: SchemaRevisionMismatch[];
      /** Resolution diagnostics (loader/parse problems) ride along — inspect them; compile diagnostics stay on `schema.diagnostics`.
       * @public
       */
      diagnostics: readonly ModuleSetDiagnostic[];
    }
  | { status: "error"; error: string };

function parseBudget(budgetKey: string): ModuleSetBudget | undefined {
  return budgetKey === "null"
    ? undefined
    : (JSON.parse(budgetKey) as ModuleSetBudget);
}

function createRunController(signal: AbortSignal | undefined): AbortController {
  const controller = new AbortController();
  if (signal) {
    if (signal.aborted) {
      controller.abort(signal.reason);
    } else {
      signal.addEventListener("abort", () => controller.abort(signal.reason), {
        once: true,
      });
    }
  }
  return controller;
}

async function discoverRoot(
  restconfRoot: string | undefined,
  baseUrl: string,
  fetchImpl: typeof fetch | undefined,
  parseXml: ((text: string) => Document) | undefined,
): Promise<string> {
  return (
    restconfRoot ??
    (await discoverRestconfRoot({
      baseUrl,
      ...(fetchImpl !== undefined ? { fetchImpl } : {}),
      ...(parseXml !== undefined ? { parseXml } : {}),
    }))
  );
}

interface LoaderSpec {
  baseUrl: string;
  root: string;
  libraryResource: string | undefined;
  fetchImpl: typeof fetch | undefined;
  schemaSource:
    | ((module: {
        name: string;
        revision?: string;
        namespace?: string;
      }) => Promise<string | undefined> | string | undefined)
    | undefined;
  schemaUrlTemplate:
    | ((module: {
        name: string;
        revision?: string;
        namespace?: string;
      }) => string)
    | undefined;
  getSchema: boolean | undefined;
  signal: AbortSignal;
}

function createLoader(spec: LoaderSpec) {
  return createRestconfModuleLoader({
    baseUrl: spec.baseUrl,
    restconfRoot: spec.root,
    libraryResource: spec.libraryResource ?? "auto",
    ...(spec.fetchImpl !== undefined ? { fetchImpl: spec.fetchImpl } : {}),
    ...(spec.schemaSource !== undefined
      ? { schemaSource: spec.schemaSource }
      : {}),
    ...(spec.schemaUrlTemplate !== undefined
      ? { schemaUrlTemplate: spec.schemaUrlTemplate }
      : {}),
    ...(spec.getSchema !== undefined ? { getSchema: spec.getSchema } : {}),
    signal: spec.signal,
  });
}

async function loadDeviationDocs(
  loader: ReturnType<typeof createRestconfModuleLoader>,
  names: readonly string[],
  controller: AbortController,
): Promise<YangModule[] | undefined> {
  const deviationDocs: YangModule[] = [];
  for (const name of names) {
    const document = await loader.loadModule(name);
    if (controller.signal.aborted) {
      return undefined;
    }
    if (document === undefined) {
      throw new Error(
        `Deviation module '${name}' is missing from the inventory`,
      );
    }
    for (const item of Array.isArray(document) ? document : [document]) {
      deviationDocs.push(
        typeof item === "string"
          ? parseYang(item, { signal: controller.signal })
          : item,
      );
    }
  }
  return deviationDocs;
}

async function resolveSet(
  rootModule: YangModule,
  deviationDocs: YangModule[],
  loader: ReturnType<typeof createRestconfModuleLoader>,
  budget: ModuleSetBudget | undefined,
  controller: AbortController,
) {
  return resolveModuleSet([rootModule, ...deviationDocs], loader, {
    ...(budget !== undefined ? { budget } : {}),
    signal: controller.signal,
  });
}

function errorState(
  error: unknown,
  cancelled: boolean,
  controller: AbortController,
): YangRestconfSchemaState | undefined {
  if (cancelled || controller.signal.aborted) {
    return undefined;
  }
  return {
    status: "error",
    error: error instanceof Error ? error.message : String(error),
  };
}

/** Discover the server, load its YANG Library and compile the root module.
 *
 * @param options - `baseUrl`/`rootSource`/`restconfRoot`/`libraryResource`/`fetchImpl`/`parseXml`/`schemaSource`/`schemaUrlTemplate`/`getSchema`/`signal`/`budget`.
 * @returns Discovery/compile state (`loading` | `ready` | `error`).
 *
 * @public
 */
export function useYangRestconfSchema(
  options: UseYangRestconfSchemaOptions,
): YangRestconfSchemaState {
  const {
    baseUrl,
    rootSource,
    restconfRoot,
    libraryResource,
    fetchImpl,
    parseXml,
    schemaSource,
    schemaUrlTemplate,
    getSchema,
    signal,
  } = options;
  const budgetKey = JSON.stringify(options.budget ?? null);
  const [state, setState] = useState<YangRestconfSchemaState>({
    status: "loading",
  });

  useEffect(() => {
    const budget = parseBudget(budgetKey);
    const controller = createRunController(signal);
    let cancelled = false;
    const run = async (): Promise<void> => {
      try {
        const root = await discoverRoot(
          restconfRoot,
          baseUrl,
          fetchImpl,
          parseXml,
        );
        if (controller.signal.aborted) {
          return;
        }
        const loader = createLoader({
          baseUrl,
          root,
          libraryResource,
          fetchImpl,
          schemaSource,
          schemaUrlTemplate,
          getSchema,
          signal: controller.signal,
        });
        const inventory = await loader.inventory();
        if (controller.signal.aborted) {
          return;
        }
        const inputs = compileInputsFromInventory(inventory);
        const deviationDocs = await loadDeviationDocs(
          loader,
          inputs.deviationModules,
          controller,
        );
        if (deviationDocs === undefined) {
          return;
        }
        const rootModule = parseYang(rootSource, {
          signal: controller.signal,
        });
        const set = await resolveSet(
          rootModule,
          deviationDocs,
          loader,
          budget,
          controller,
        );
        if (controller.signal.aborted) {
          return;
        }
        const schema = compileYangModules(set, {
          enabledFeatures: inputs.enabledFeatures,
        });
        const mismatches = findSchemaLibraryMismatches(schema, inventory);
        if (!cancelled) {
          setState({
            status: "ready",
            schema,
            inventory,
            mismatches,
            diagnostics: set.diagnostics,
          });
        }
      } catch (error) {
        const next = errorState(error, cancelled, controller);
        if (next) {
          setState(next);
        }
      }
    };
    run();
    return () => {
      cancelled = true;
      controller.abort();
    };
    // baseUrl/rootSource/restconfRoot/libraryResource identify the run; host
    // factories ride by identity; budget rides a serialized key.
  }, [
    baseUrl,
    rootSource,
    restconfRoot,
    libraryResource,
    fetchImpl,
    parseXml,
    schemaSource,
    schemaUrlTemplate,
    getSchema,
    signal,
    budgetKey,
  ]);

  return state;
}
