/**
 * §3.3/§6 — compile one mount-point instance's schema through the existing
 * loader (rule (c)). Given the flattened inventory of one instance's YANG
 * Library (2.9.3), fetches each implement module's source from its `location`
 * URL (deviations included, pulled in as roots), resolves the transitive
 * closure with a location-only loader, and hands the set to
 * `compileYangModules` with the inventory's compile inputs (features and
 * deviation modules, 10.2.1). Answers `unavailable` — never a guessed schema —
 * when a root carries no location, a root cannot be fetched or parsed, or
 * resolution reports any diagnostic. The cache answers by rule (c): a
 * shared-schema compile is keyed by base URL plus `content-id`/`module-set-id`,
 * an inline compile by base URL plus instance path plus id — same id does NOT
 * guarantee equal contents for an inline mount, so the path stays in the key.
 * Compilation diagnostics are left to the host (`schema.diagnostics`); only
 * resolution and source problems answer `unavailable`.
 */
import { parseYang } from "../yang/parser.js";
import {
  resolveModuleSet,
  type YangDocument,
  type YangModuleLoader,
} from "../yang/module-set.js";
import {
  compileYangModules,
  type CompiledYangSchema,
} from "../yang/compiler.js";
import type { YangModule } from "../yang/ast.js";
import {
  compileInputsFromInventory,
  type YangLibraryInventory,
  type YangLibraryModuleEntry,
} from "./library-loader.js";
import { nodeToRestconfDataPath, type YangPathSegment } from "./paths.js";

/** Host-owned cache of compiled schemas, keyed by rule (c).
 * @public
 */
export interface MountedSchemaCache {
  /** Look up a compiled schema by cache key. */
  get(key: string): CompiledYangSchema | undefined;
  /** Store a compiled schema under a cache key. */
  set(key: string, schema: CompiledYangSchema): void;
}

/** Map-backed `MountedSchemaCache`; the host owns its lifetime.
 * @returns A `MountedSchemaCache` backed by an in-memory Map.
 *
 * @public
 */
export function createMountedSchemaCache(): MountedSchemaCache {
  const entries = new Map<string, CompiledYangSchema>();
  return {
    get: (key) => entries.get(key),
    set: (key, schema) => {
      entries.set(key, schema);
    },
  };
}

/** Outcome of compiling a mounted library: either the compiled schema, or an honest unavailable verdict with its reason.
 * @public
 */
export type MountedSchemaCompilation =
  | { status: "compiled"; schema: CompiledYangSchema }
  | { status: "unavailable"; reason: string };

/** Options for {@link compileMountedSchema} — base URL, mount kind, honest cache id and fetch injection.
 * @public
 */
export interface CompileMountedSchemaOptions {
  /** RESTCONF root the inventory was read from; part of the cache key. */
  baseUrl: string;
  /** Mount kind from `/schema-mounts` — selects the cache-key shape. */
  kind: "inline" | "shared-schema";
  /** Cache id of rule (c): `content-id` (RFC 8525) or `module-set-id` (RFC 7895); absent = no honest cache. */
  id?: string;
  /** Data path of the mount-point instance; required for an honest inline cache key. */
  instancePath?: readonly YangPathSegment[];
  /** Host-owned cache; absent = every call compiles. */
  cache?: MountedSchemaCache;
  /** Fetch implementation; defaults to globalThis.fetch when available. */
  fetchImpl?: typeof fetch;
  /** Abort signal forwarded to every schema fetch; absent = no signal. */
  signal?: AbortSignal;
}

function firstLocation(entry: YangLibraryModuleEntry): string | undefined {
  if (entry.location === undefined) {
    return undefined;
  }
  const locations = Array.isArray(entry.location)
    ? entry.location
    : [entry.location];
  return locations.find((url) => typeof url === "string" && url.length > 0);
}

function cacheKey(options: CompileMountedSchemaOptions): string | undefined {
  if (!options.id) {
    return undefined;
  }
  if (options.kind === "shared-schema") {
    return `${options.baseUrl}|shared|${options.id}`;
  }
  if (!options.instancePath) {
    return undefined;
  }
  return `${options.baseUrl}|inline|${nodeToRestconfDataPath(options.instancePath)}|${options.id}`;
}

/** Implement entries, deduped by name — the newest revision wins. Import-only rows are never roots. */
function implementRoots(
  inventory: YangLibraryInventory,
): YangLibraryModuleEntry[] {
  const byName = new Map<string, YangLibraryModuleEntry>();
  for (const entry of inventory.modules) {
    if (entry.conformance === "import") {
      continue;
    }
    const current = byName.get(entry.name);
    if (
      !current ||
      (entry.revision ?? "").localeCompare(current.revision ?? "") > 0
    ) {
      byName.set(entry.name, entry);
    }
  }
  return [...byName.values()];
}

/** Location-only find, mirroring `createRestconfModuleLoader`'s revision rules without its schema fallback. */
function findEntry(
  inventory: YangLibraryInventory,
  kind: "module" | "submodule",
  name: string,
  revision?: string,
): YangLibraryModuleEntry | undefined {
  const rows =
    kind === "module"
      ? inventory.modules
      : [...inventory.submodules, ...inventory.modules];
  const candidates = rows.filter(
    (entry) =>
      entry.name === name &&
      (revision === undefined ||
        entry.revision === revision ||
        entry.revision === undefined),
  );
  if (candidates.length === 0) {
    return undefined;
  }
  if (revision !== undefined) {
    const pinned = candidates.find((entry) => entry.revision === revision);
    if (pinned) {
      return pinned;
    }
    if (candidates.length > 1) {
      return undefined;
    }
  }
  return [...candidates].sort((a, b) =>
    (b.revision ?? "").localeCompare(a.revision ?? ""),
  )[0];
}

function locationLoader(
  inventory: YangLibraryInventory,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): YangModuleLoader {
  const sourceText = async (
    entry: YangLibraryModuleEntry,
  ): Promise<YangDocument | undefined> => {
    const url = firstLocation(entry);
    if (!url) {
      return undefined;
    }
    const response = await fetchImpl(url, {
      headers: { accept: "application/yang" },
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
      throw new Error(`Schema request failed: ${response.status} for ${url}`);
    }
    return response.text();
  };
  return {
    async loadModule(name, revision) {
      const entry = findEntry(inventory, "module", name, revision);
      return entry ? sourceText(entry) : undefined;
    },
    async loadSubmodule(name, revision) {
      const entry = findEntry(inventory, "submodule", name, revision);
      return entry ? sourceText(entry) : undefined;
    },
  };
}

async function fetchRoot(
  entry: YangLibraryModuleEntry,
  url: string,
  fetchImpl: typeof fetch,
  signal?: AbortSignal,
): Promise<YangModule | { status: "unavailable"; reason: string }> {
  const response = await fetchImpl(url, {
    headers: { accept: "application/yang" },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) {
    return {
      status: "unavailable",
      reason: `Schema request failed: ${response.status} for ${url} (module '${entry.name}')`,
    };
  }
  const text = await response.text();
  try {
    return parseYang(text);
  } catch (error) {
    return {
      status: "unavailable",
      reason: `Could not parse module '${entry.name}': ${String(error)}`,
    };
  }
}

/**
 * Compile one mount-point instance's schema. Never throws for library or
 * resolution problems — those answer `unavailable` with the reason; transport
 * failures of the root fetch propagate (the preparation step maps them).
 */
/** Deviation modules the bundle must pull in as roots; missing ones answer unavailable.
 * @public
 */
function deviationRoots(
  inventory: YangLibraryInventory,
  deviationModules: readonly string[],
  rootNames: Set<string>,
): YangLibraryModuleEntry[] | { status: "unavailable"; reason: string } {
  const added: YangLibraryModuleEntry[] = [];
  for (const deviationName of deviationModules) {
    if (rootNames.has(deviationName)) {
      continue;
    }
    const entry = inventory.modules.find(
      (candidate) => candidate.name === deviationName,
    );
    if (!entry) {
      return {
        status: "unavailable",
        reason: `Deviation module '${deviationName}' is missing from the inventory`,
      };
    }
    added.push(entry);
  }
  return added;
}

async function parsedRootsFor(
  roots: YangLibraryModuleEntry[],
  fetchImpl: typeof fetch,
  signal: AbortSignal | undefined,
): Promise<YangModule[] | { status: "unavailable"; reason: string }> {
  const parsedRoots: YangModule[] = [];
  for (const entry of roots) {
    const url = firstLocation(entry);
    if (!url) {
      return {
        status: "unavailable",
        reason: `Module '${entry.name}' carries no location`,
      };
    }
    const result = await fetchRoot(entry, url, fetchImpl, signal);
    if ("status" in result) {
      return result;
    }
    parsedRoots.push(result);
  }
  return parsedRoots;
}

function resolutionVerdict(set: {
  diagnostics: readonly { code: string; message: string }[];
}): { status: "unavailable"; reason: string } | undefined {
  if (set.diagnostics.length === 0) {
    return undefined;
  }
  const summary = set.diagnostics
    .map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`)
    .join("; ");
  return {
    status: "unavailable",
    reason: `Module resolution failed: ${summary}`,
  };
}

function cachedSchema(
  key: string | undefined,
  options: CompileMountedSchemaOptions,
): CompiledYangSchema | undefined {
  return key ? options.cache?.get(key) : undefined;
}

function compileAndCache(
  set: Awaited<ReturnType<typeof resolveModuleSet>>,
  inputs: ReturnType<typeof compileInputsFromInventory>,
  key: string | undefined,
  options: CompileMountedSchemaOptions,
): CompiledYangSchema {
  const schema = compileYangModules(set, {
    enabledFeatures: inputs.enabledFeatures,
  });
  if (key) {
    options.cache?.set(key, schema);
  }
  return schema;
}

/** Fetch and compile a mounted YANG library — inline or shared-schema — with an honest cache keyed by rule (c).
 * @param inventory - The library inventory produced by `yangLibraryInventory`.
 * @param options - Base URL, mount kind, honest cache id and fetch injection.
 * @returns The compilation result (compiled schema or honest failure status).
 *
 * @public
 */
export async function compileMountedSchema(
  inventory: YangLibraryInventory,
  options: CompileMountedSchemaOptions,
): Promise<MountedSchemaCompilation> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  if (!fetchImpl) {
    throw new Error(
      "No fetch implementation available: pass fetchImpl in CompileMountedSchemaOptions",
    );
  }

  const key = cacheKey(options);
  const cached = cachedSchema(key, options);
  if (cached) {
    return { status: "compiled", schema: cached };
  }

  const inputs = compileInputsFromInventory(inventory);
  const roots: YangLibraryModuleEntry[] = implementRoots(inventory);
  const rootNames = new Set(roots.map((entry) => entry.name));
  const deviations = deviationRoots(
    inventory,
    inputs.deviationModules,
    rootNames,
  );
  if ("status" in deviations) {
    return deviations;
  }
  roots.push(...deviations);

  const parsedRoots = await parsedRootsFor(roots, fetchImpl, options.signal);
  if ("status" in parsedRoots) {
    return parsedRoots;
  }

  const set = await resolveModuleSet(
    parsedRoots,
    locationLoader(inventory, fetchImpl, options.signal),
  );
  const resolution = resolutionVerdict(set);
  if (resolution) {
    return resolution;
  }

  return {
    status: "compiled",
    schema: compileAndCache(set, inputs, key, options),
  };
}
