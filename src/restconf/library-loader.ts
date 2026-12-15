import { YangDocument, YangModuleLoader } from "../yang/module-set.js";

/** One module row of an ietf-yang-library payload (RFC 7895 / RFC 8525).
 * @public
 */
export interface YangLibraryModuleEntry {
  /** Module identifier as published by the library (matched against imports). */
  name: string;
  /** Module revision (absent = unspecified). */
  revision?: string;
  /** Module namespace (absent = unspecified). */
  namespace?: string;
  /** RFC 7895 conformance-type; `import` modules still load for compilation. */
  /** RFC 7895 conformance-type; `import` modules still load for compilation. */
  conformance?: "implement" | "import";
  /** URL for fetching the module's YANG source, if the server advertises one. */
  /** URL for fetching the module's YANG source, if the server advertises one. */
  location?: string | readonly string[];
  /** RFC 7895 `schema` leaf: URL for the XML-format schema resource. */
  /** RFC 7895 `schema` leaf: URL for the XML-format schema resource. */
  schema?: string;
  /** Feature names the server supports for this module (RFC 7895/8525 leaf-list); unqualified — the declaring module is the entry's. */
  /** Feature names the server supports for this module (unqualified — the declaring module is the entry's). */
  features?: readonly string[];
  /** Deviation module names referenced by this entry (RFC 8525 leafrefs / RFC 7895 `{ name, revision? }` rows). */
  /** Deviation module names referenced by this entry. */
  deviations?: readonly string[];
}

const jsonHeaders = { accept: "application/yang-data+json" };

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : undefined;
}

function firstRecord(
  object: Record<string, unknown>,
  keys: readonly string[],
): Record<string, unknown> | undefined {
  for (const key of keys) {
    const record = asRecord(object[key]);
    if (record) {
      return record;
    }
  }
  return undefined;
}

function revisionFor(object: Record<string, unknown>): string | undefined {
  return typeof object["revision"] === "string" && object["revision"]
    ? object["revision"]
    : undefined;
}

function namespaceFor(object: Record<string, unknown>): string | undefined {
  return typeof object["namespace"] === "string"
    ? object["namespace"]
    : undefined;
}

function entryFor(
  name: string,
  revision: string | undefined,
  namespace: string | undefined,
  conformance: "import" | "implement" | undefined,
  location: string | readonly string[] | undefined,
  schema: string | undefined,
  features: string[] | undefined,
  deviations: string[] | undefined,
): YangLibraryModuleEntry {
  return {
    name,
    ...(revision ? { revision } : {}),
    ...(namespace ? { namespace } : {}),
    ...(conformance ? { conformance } : {}),
    ...(location ? { location } : {}),
    ...(schema ? { schema } : {}),
    ...(features ? { features } : {}),
    ...(deviations ? { deviations } : {}),
  };
}

function conformanceFor(
  object: Record<string, unknown>,
): "import" | "implement" | undefined {
  return object["conformance-type"] === "import"
    ? ("import" as const)
    : object["conformance-type"] === "implement"
      ? ("implement" as const)
      : undefined;
}

function locationFor(
  rawLocation: unknown,
): string | readonly string[] | undefined {
  if (rawLocation === undefined) {
    return undefined;
  }
  if (typeof rawLocation === "string") {
    return rawLocation;
  }
  if (Array.isArray(rawLocation)) {
    return rawLocation.filter(
      (item): item is string => typeof item === "string",
    );
  }
  return undefined;
}

function schemaFor(object: Record<string, unknown>): string | undefined {
  return typeof object["schema"] === "string" && object["schema"]
    ? object["schema"]
    : undefined;
}

function normalizeEntry(row: unknown): YangLibraryModuleEntry | undefined {
  const object = asRecord(row);
  if (!object) {
    return undefined;
  }
  const name = typeof object["name"] === "string" ? object["name"] : undefined;
  if (!name) {
    return undefined;
  }
  const features = readStringList(object["feature"]);
  const deviations = readDeviationRefs(object["deviation"]);
  return entryFor(
    name,
    revisionFor(object),
    namespaceFor(object),
    conformanceFor(object),
    locationFor(object["location"]),
    schemaFor(object),
    features,
    deviations,
  );
}

function readStringList(raw: unknown): string[] | undefined {
  const list = Array.isArray(raw) ? raw : raw !== undefined ? [raw] : [];
  const values = list.filter(
    (item): item is string => typeof item === "string" && item.length > 0,
  );
  return values.length ? values : undefined;
}

/** RFC 8525 carries deviations as module-name leafrefs; RFC 7895 as `{ name, revision? }` rows. */
function readDeviationRefs(raw: unknown): string[] | undefined {
  const list = Array.isArray(raw) ? raw : raw !== undefined ? [raw] : [];
  const names: string[] = [];
  for (const item of list) {
    if (typeof item === "string" && item) {
      names.push(item);
      continue;
    }
    const record = asRecord(item);
    const name =
      record && typeof record["name"] === "string" ? record["name"] : undefined;
    if (name) {
      names.push(name);
    }
  }
  return names.length ? names : undefined;
}

function rowsToEntries(rows: unknown): YangLibraryModuleEntry[] {
  const list = Array.isArray(rows) ? rows : rows !== undefined ? [rows] : [];
  return list
    .map(normalizeEntry)
    .filter((entry): entry is YangLibraryModuleEntry => entry !== undefined);
}

/** Modules and submodules of an ietf-yang-library payload (RFC 7895 / RFC 8525).
 * @public
 */
export interface YangLibraryInventory {
  /** Implement/import module entries from the payload. */
  modules: YangLibraryModuleEntry[];
  /** RFC 8525 nested `submodule` lists; empty for RFC 7895 payloads. */
  submodules: YangLibraryModuleEntry[];
}

/**
 * Modules and submodules of an ietf-yang-library payload. Accepts the RFC 7895
 * `modules-state` shape and the RFC 8525 `yang-library`/`module-set` shape,
 * with or without the `ietf-yang-library` prefix, or an already-unwrapped
 * module list.
 *
 * RFC 7895 section 5.2 and RFC 8525 (2019-01-04) nest the `submodule` list
 * inside each `module` — and RFC 8525 also inside each `import-only-module`
 * — row, and RFC 8525 lists import-only modules under their own
 * `import-only-module` list; both are flattened into the inventory.
 * @param payload - The RESTCONF yang-library response body (any supported shape).
 * @returns The flattened library inventory (modules, features, deviations).
 *
 * @public
 */
export function yangLibraryInventory(payload: unknown): YangLibraryInventory {
  const object = asRecord(payload);
  if (!object) {
    throw new Error("YANG Library payload is not a JSON object");
  }
  const modulesState = firstRecord(object, [
    "ietf-yang-library:modules-state",
    "modules-state",
  ]);
  if (modulesState) {
    return inventoryOfModuleRows(modulesState["module"]);
  }
  const yangLibrary = firstRecord(object, [
    "ietf-yang-library:yang-library",
    "yang-library",
  ]);
  if (yangLibrary) {
    const sets = yangLibrary["module-set"];
    const setList = Array.isArray(sets)
      ? sets
      : sets !== undefined
        ? [sets]
        : [];
    return setList.reduce<YangLibraryInventory>(
      (inventory, set) => {
        const record = asRecord(set);
        if (!record) {
          return inventory;
        }
        // RFC 8525: an import-only module can only be imported, so missing
        // conformance-type rows default to `import`.
        const importOnly = rowsToEntries(record["import-only-module"]).map(
          (entry) =>
            entry.conformance
              ? entry
              : { ...entry, conformance: "import" as const },
        );
        return {
          modules: [
            ...inventory.modules,
            ...rowsToEntries(record["module"]),
            ...importOnly,
          ],
          submodules: [
            ...inventory.submodules,
            ...submodulesOfRows(record["module"]),
            ...submodulesOfRows(record["import-only-module"]),
          ],
        };
      },
      { modules: [], submodules: [] },
    );
  }
  if (object["module"]) {
    const inventory = inventoryOfModuleRows(object["module"]);
    return {
      modules: inventory.modules,
      submodules: [
        ...inventory.submodules,
        ...rowsToEntries(object["submodule"]),
      ],
    };
  }
  throw new Error(
    "YANG Library payload has no module list (expected modules-state or yang-library module-set)",
  );
}

/** Flatten the `submodule` lists nested in each module/import-only-module row. */
function submodulesOfRows(rows: unknown): YangLibraryModuleEntry[] {
  const list = Array.isArray(rows) ? rows : rows !== undefined ? [rows] : [];
  return list.flatMap((row) => {
    const record = asRecord(row);
    return record ? rowsToEntries(record["submodule"]) : [];
  });
}

/** Module rows whose nested `submodule` lists become inventory submodules.
 * @public
 */
function inventoryOfModuleRows(rows: unknown): YangLibraryInventory {
  return { modules: rowsToEntries(rows), submodules: submodulesOfRows(rows) };
}

/** Compiler inputs derived from a YANG Library inventory.
 * @public
 */
export interface InventoryCompileInputs {
  /** Flat `module:feature` set for `compileYangModules` — implement entries only (import-only carries none). */
  enabledFeatures: ReadonlySet<string>;
  /** Deviation module names referenced by implement entries, deduped in first-seen order (self-references kept — the compiler judges them). */
  deviationModules: readonly string[];
}

/**
 * Turn a device inventory into the compiler's inputs: the `enabledFeatures`
 * set (one `module:feature` key per listed feature of each implement entry —
 * unqualified feature names are attributed to the entry's module, so a
 * feature defined in an included submodule is keyed by the parent module)
 * and the deviation module names to load alongside the implement modules.
 * Loading itself is the host's job: the names are answered, never fetched.
 * @param inventory - The library inventory to derive compiler inputs from.
 * @returns The enabled-features set and deviation module names.
 *
 * @public
 */
export function compileInputsFromInventory(
  inventory: YangLibraryInventory,
): InventoryCompileInputs {
  const enabledFeatures = new Set<string>();
  const deviationModules: string[] = [];
  const seen = new Set<string>();
  for (const entry of inventory.modules) {
    if (entry.conformance === "import") {
      continue;
    }
    for (const feature of entry.features ?? []) {
      enabledFeatures.add(`${entry.name}:${feature}`);
    }
    for (const deviation of entry.deviations ?? []) {
      if (seen.has(deviation)) {
        continue;
      }
      seen.add(deviation);
      deviationModules.push(deviation);
    }
  }
  return { enabledFeatures, deviationModules };
}

/**
 * Module rows of an ietf-yang-library payload. Accepts the RFC 7895
 * `modules-state` shape and the RFC 8525 `yang-library`/`module-set` shape,
 * with or without the `ietf-yang-library` prefix, or an already-unwrapped
 * module list.
 * @public
 */
export function yangLibraryEntries(payload: unknown): YangLibraryModuleEntry[] {
  return yangLibraryInventory(payload).modules;
}

/** Options for {@link createRestconfModuleLoader}.
 * @public
 */
export interface RestconfLoaderOptions {
  /**
   * Server origin, e.g. `https://host`. A value that already ends with the
   * RESTCONF root keeps working until the next major (one-time deprecation
   * note): it is treated as origin + root.
   */
  baseUrl: string;
  /** RESTCONF root appended to the origin; default `/restconf`. */
  restconfRoot?: string;
  /** Fetch implementation; defaults to globalThis.fetch when available. */
  fetchImpl?: typeof fetch;
  /**
   * Datastore resource path of the YANG Library payload; defaults to
   * `ietf-yang-library:modules-state`, requested under the RFC 8040 `/data/`
   * subtree. A pre-qualified path (`data/…`, `operations/…`) or an absolute
   * URL is used unchanged. Pass `ietf-yang-library:yang-library` for servers
   * exposing the RFC 8525 datastore only. Pass `'auto'` to detect the flavour
   * first: read `{root}/yang-library-version` (RFC 8040 §3.3.3) and choose
   * `yang-library` (revision \>= 2019-01-04, RFC 8525) or `modules-state`
   * (anything older, RFC 7895); a 404 falls back to `modules-state`, other
   * detection failures throw.
   */
  libraryResource?: string;
  /**
   * Host-owned schema source, consulted after the server-advertised
   * `location`/`schema` and before the `yang?module=` probe. Return the YANG
   * text, or `undefined` to fall through. A throw surfaces as a module-set
   * diagnostic, never a crash. The host owns authentication and caching.
   */
  schemaSource?: (module: {
    name: string;
    revision?: string;
    namespace?: string;
  }) => Promise<string | undefined> | string | undefined;
  /** Schema source template used when an entry carries no `location` URL. */
  schemaUrlTemplate?: (module: {
    name: string;
    revision?: string;
    namespace?: string;
  }) => string;
  /**
   * Opt in to the RFC 6022 `get-schema` fallback (after `schemaUrlTemplate`,
   * before the `yang?module=` probe): POST
   * `{root}/operations/ietf-netconf-monitoring:get-schema` with `identifier`,
   * `version` and `format: "yang"` and read the schema text from the anyxml
   * `data` output. Requires the library to list `ietf-netconf-monitoring` as
   * implemented (conformance other than `import`); detection comes from the
   * library, never from a flag alone. A 404/405/501 or an unreadable output
   * makes the source unavailable — the module is not loaded and the diagnostic
   * names get-schema — never an exception.
   */
  getSchema?: boolean;
  /** Supply the library payload directly, e.g. pre-fetched or embedded. */
  libraryPayload?: unknown;
  /** Abort signal forwarded to every schema/library request. */
  signal?: AbortSignal;
}

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

function normalizeRoot(root: string): string {
  const trimmed = root.replace(/^\/+|\/+$/g, "");
  return trimmed ? `/${trimmed}` : "/";
}

/**
 * One meaning for `baseUrl`: the server origin. A value ending with the
 * default root is the deprecated root-as-base form — frozen exactly as it was
 * (library and schema fallback alike) with a one-time note. An explicit
 * `restconfRoot` is never stripped.
 */
function resolveBase(options: RestconfLoaderOptions): {
  origin: string;
  root: string;
  deprecated: boolean;
} {
  const root = normalizeRoot(options.restconfRoot ?? "/restconf");
  const raw = options.baseUrl.replace(/\/+$/, "");
  if (options.restconfRoot !== undefined) {
    return { origin: raw, root, deprecated: false };
  }
  if (root !== "/" && raw.endsWith(root)) {
    console.warn(
      `createRestconfModuleLoader: baseUrl ending with the RESTCONF root ('${root}') is deprecated — pass the server origin as baseUrl and restconfRoot explicitly (removed in the next major)`,
    );
    return {
      origin: raw.slice(0, raw.length - root.length),
      root,
      deprecated: true,
    };
  }
  return { origin: raw, root, deprecated: false };
}

/** RFC 8040 §3.1: RESTCONF data resources live under the `/data` subtree. */
function dataResource(resource: string): string {
  if (
    /^[\w+.-]+:\/\//.test(resource) ||
    /^(data|operations)\/+/.test(resource)
  ) {
    return resource;
  }
  return `data/${resource}`;
}

/** Revision at which ietf-yang-library switched from RFC 7895 to RFC 8525. */
export const RFC8525_LIBRARY_REVISION = "2019-01-04";

function leafText(
  payload: unknown,
  keys: readonly string[],
): string | undefined {
  const object = asRecord(payload);
  if (!object) {
    return undefined;
  }
  for (const key of keys) {
    const raw = object[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value) {
      return value;
    }
  }
  return undefined;
}

/**
 * Pick the YANG Library flavour by reading `{root}/yang-library-version`
 * (RFC 8040 §3.3.3). A 404 answers `modules-state` (pre-NMDA servers); any
 * other failure — network, non-OK, missing leaf — throws, because guessing
 * the deprecated shape against an NMDA server would load the wrong payload.
 */
async function detectLibraryFlavour(
  libraryBase: string,
  fetchImpl: typeof fetch,
  signal: AbortSignal | undefined,
): Promise<
  "ietf-yang-library:yang-library" | "ietf-yang-library:modules-state"
> {
  const url = joinUrl(libraryBase, "yang-library-version");
  let response: Response;
  try {
    response = await fetchImpl(url, {
      headers: jsonHeaders,
      ...(signal ? { signal } : {}),
    });
  } catch (error) {
    throw new Error(
      `YANG Library flavour detection failed for ${url}: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
  if (response.status === 404) {
    return "ietf-yang-library:modules-state";
  }
  if (!response.ok) {
    throw new Error(
      `YANG Library flavour detection failed: ${response.status} for ${url}`,
    );
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error(
      `YANG Library flavour detection failed: unreadable yang-library-version body for ${url}`,
    );
  }
  const version = leafText(payload, [
    "ietf-restconf:yang-library-version",
    "yang-library-version",
  ]);
  if (!version) {
    throw new Error(
      `YANG Library flavour detection failed: yang-library-version leaf missing in ${url}`,
    );
  }
  return version >= RFC8525_LIBRARY_REVISION
    ? "ietf-yang-library:yang-library"
    : "ietf-yang-library:modules-state";
}

/**
 * A YangModuleLoader that discovers the module set from an ietf-yang-library
 * RESTCONF resource and fetches YANG schema sources from each entry's
 * `location` URL or a supplied template. It is a pure adapter: it hands
 * document text to `resolveModuleSet` and never touches the compiler core.
 * The returned object also exposes `inventory()` — the same cached promise
 * `loadModule` uses — so hosts that need features, deviations or revision
 * mismatches (10.2.1, 10.2.2) share one request instead of fetching the
 * library a second time.
 * @param options - Base URL, mount kind, fetch injection and schema template.
 * @returns A `YangModuleLoader` plus an `inventory()` accessor sharing one cached request.
 *
 * @public
 */
export function createRestconfModuleLoader(
  options: RestconfLoaderOptions,
): YangModuleLoader & { inventory: () => Promise<YangLibraryInventory> } {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  if (!fetchImpl) {
    throw new Error(
      "No fetch implementation available: pass fetchImpl in RestconfLoaderOptions",
    );
  }

  const { origin, root, deprecated } = resolveBase(options);
  // Deprecated form freezes the pre-10.1.2 URLs exactly; the new form puts the
  // library under the root and the schema fallback at the server root.
  const libraryBase = deprecated
    ? options.baseUrl.replace(/\/+$/, "")
    : `${origin}${root === "/" ? "" : root}`;
  let entriesPromise: Promise<YangLibraryInventory> | undefined;
  const inventory = (): Promise<YangLibraryInventory> => {
    entriesPromise ??= (async () => {
      if (options.libraryPayload !== undefined) {
        return yangLibraryInventory(options.libraryPayload);
      }
      const resource =
        options.libraryResource === "auto"
          ? await detectLibraryFlavour(libraryBase, fetchImpl, options.signal)
          : (options.libraryResource ?? "ietf-yang-library:modules-state");
      const url = /^[\w+.-]+:\/\//.test(resource)
        ? resource
        : joinUrl(libraryBase, dataResource(resource));
      const response = await fetchImpl(url, {
        headers: jsonHeaders,
        ...(options.signal ? { signal: options.signal } : {}),
      });
      if (!response.ok) {
        throw new Error(
          `YANG Library request failed: ${response.status} for ${url}`,
        );
      }
      return yangLibraryInventory(await response.json());
    })();
    return entriesPromise;
  };

  const getSchemaEnabled = async (): Promise<boolean> => {
    if (!options.getSchema) {
      return false;
    }
    const pool = await inventory();
    return pool.modules.some(
      (entry) =>
        entry.name === "ietf-netconf-monitoring" &&
        entry.conformance !== "import",
    );
  };

  const inputFor = (module: YangLibraryModuleEntry): Record<string, string> => {
    const input: Record<string, string> = {
      identifier: module.name,
      format: "yang",
    };
    if (module.revision) {
      input.version = module.revision;
    }
    return input;
  };
  const postGetSchemaRequest = async (
    url: string,
    input: Record<string, string>,
    module: YangLibraryModuleEntry,
  ): Promise<Response> => {
    try {
      return await fetchImpl(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/yang-data+json",
          Accept: "application/yang-data+json",
        },
        body: JSON.stringify({ "ietf-netconf-monitoring:input": input }),
        ...(options.signal ? { signal: options.signal } : {}),
      });
    } catch (error) {
      throw new Error(
        `get-schema unavailable for '${module.name}': ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  };
  const readGetSchemaOutput = async (
    payload: unknown,
    module: YangLibraryModuleEntry,
    url: string,
  ): Promise<YangDocument> => {
    const output = asRecord(
      asRecord(payload)?.["ietf-netconf-monitoring:output"],
    );
    const data = output?.["data"];
    if (typeof data !== "string" || !data) {
      throw new Error(
        `get-schema unavailable for '${module.name}': output carries no schema text for ${url}`,
      );
    }
    return data;
  };
  const callGetSchema = async (
    module: YangLibraryModuleEntry,
  ): Promise<YangDocument> => {
    const path = `${root === "/" ? "" : root}/operations/ietf-netconf-monitoring:get-schema`;
    const url = joinUrl(
      deprecated ? options.baseUrl.replace(/\/+$/, "") : origin,
      path,
    );
    const input = inputFor(module);
    const response = await postGetSchemaRequest(url, input, module);
    if (!response.ok) {
      throw new Error(
        `get-schema unavailable for '${module.name}': ${response.status} for ${url}`,
      );
    }
    let payload: unknown;
    try {
      payload = await response.json();
    } catch {
      throw new Error(
        `get-schema unavailable for '${module.name}': unreadable response for ${url}`,
      );
    }
    return readGetSchemaOutput(payload, module, url);
  };

  const fetchSource = async (url: string): Promise<YangDocument> => {
    const response = await fetchImpl(url, {
      headers: { accept: "application/yang" },
      ...(options.signal ? { signal: options.signal } : {}),
    });
    if (!response.ok) {
      throw new Error(`Schema request failed: ${response.status} for ${url}`);
    }
    return response.text();
  };

  const locationsFor = (module: YangLibraryModuleEntry): readonly string[] => {
    const loc = module.location;
    if (loc === undefined) {
      return [];
    }
    if (typeof loc === "string") {
      return [loc];
    }
    return [...loc];
  };
  const callbackSource = async (
    module: YangLibraryModuleEntry,
  ): Promise<YangDocument | undefined> => {
    return options.schemaSource?.({
      name: module.name,
      ...(module.revision ? { revision: module.revision } : {}),
      ...(module.namespace ? { namespace: module.namespace } : {}),
    });
  };
  const templateSource = async (
    module: YangLibraryModuleEntry,
  ): Promise<YangDocument | undefined> => {
    const template = options.schemaUrlTemplate?.({
      name: module.name,
      ...(module.revision ? { revision: module.revision } : {}),
      ...(module.namespace ? { namespace: module.namespace } : {}),
    });
    return template ? fetchSource(template) : undefined;
  };
  const yangFallbackSource = (
    module: YangLibraryModuleEntry,
  ): Promise<YangDocument> => {
    return fetchSource(
      joinUrl(
        deprecated ? options.baseUrl.replace(/\/+$/, "") : origin,
        `yang?module=${encodeURIComponent(module.name)}${module.revision ? `&revision=${encodeURIComponent(module.revision)}` : ""}`,
      ),
    );
  };
  const sourceText = async (
    module: YangLibraryModuleEntry,
  ): Promise<YangDocument | undefined> => {
    const locations = locationsFor(module);
    const advertised = locations[0] ?? module.schema;
    if (advertised) {
      return fetchSource(advertised);
    }
    const callbackText = await callbackSource(module);
    if (callbackText !== undefined) {
      return callbackText;
    }
    const templateText = await templateSource(module);
    if (templateText !== undefined) {
      return templateText;
    }
    if (await getSchemaEnabled()) {
      return callGetSchema(module);
    }
    return yangFallbackSource(module);
  };

  const find = async (
    kind: "module" | "submodule",
    name: string,
    revision?: string,
  ): Promise<YangLibraryModuleEntry | undefined> => {
    // Submodules live in the RFC 8525 nested `submodule` lists; RFC 7895
    // payloads list none, so those rows fall back to the flat module rows.
    const pool = await inventory();
    const rows =
      kind === "module" ? pool.modules : [...pool.submodules, ...pool.modules];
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
    // Newest revision wins when the caller left the revision to the server.
    return candidates.sort((a, b) =>
      (b.revision ?? "").localeCompare(a.revision ?? ""),
    )[0];
  };

  return {
    async loadModule(name, revision) {
      const entry = await find("module", name, revision);
      return entry ? sourceText(entry) : undefined;
    },
    async loadSubmodule(name, revision) {
      const entry = await find("submodule", name, revision);
      return entry ? sourceText(entry) : undefined;
    },
    inventory,
  };
}
