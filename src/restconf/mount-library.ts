/**
 * §3.3/§6 — mounted YANG Library reader (RFC 8528). Probes, per mount-point
 * instance, the YANG Library copied into the instance subtree — `yang-library`
 * (RFC 8525) first, `modules-state` (RFC 7895) on a 404 — and answers the
 * flattened inventory plus the cache id of rule (c): `content-id` for
 * RFC 8525, `module-set-id` for RFC 7895. A fixed `libraryResource` option
 * overrides the probe order; the top-level library flavour is never read —
 * it describes the server's top-level library only, not the one under the
 * mount point. Discovery and verdicts belong to the preparation step (2.9.5);
 * this helper never compiles and never judges.
 */
import { RestconfRequestError, type RestconfClient } from "./client.js";
import {
  yangLibraryInventory,
  type YangLibraryInventory,
} from "./library-loader.js";
import {
  nodeToRestconfDataPath,
  nodeToRestconfDatastorePath,
  type RestconfDatastore,
  type YangPathSegment,
} from "./paths.js";

/** Which resource answered: the RFC 8525 `content-id` (yang-library) or the RFC 7895 `module-set-id` (modules-state).
 * @public
 */
export type MountedLibraryFlavour = "yang-library" | "modules-state";

/** YANG Library resolved for a mounted instance.
 * @public
 */
export interface MountedYangLibrary {
  /** Flattened modules/submodules of the instance's YANG Library. */
  inventory: YangLibraryInventory;
  /** `content-id` (RFC 8525) or `module-set-id` (RFC 7895); absent when the payload carries neither. */
  id?: string;
  /** Which resource answered — the cache id's meaning depends on it.
   * @public
   */
  flavour: MountedLibraryFlavour;
}

/** Options for {@link readMountedYangLibrary}.
 * @public
 */
export interface ReadMountedYangLibraryOptions {
  /** Fixed YANG Library resource leaf to probe; overrides the (e) order. */
  libraryResource?: string;
  /** NMDA datastore to read the library from; absent = the RFC 8040 `/data/` subtree. */
  datastore?: RestconfDatastore;
  /** Abort signal forwarded to every probe; absent = the client's base signal. */
  signal?: AbortSignal;
}

const YANG_LIBRARY_LEAF = "ietf-yang-library:yang-library";
const MODULES_STATE_LEAF = "ietf-yang-library:modules-state";

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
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

function flavourOf(leaf: string): MountedLibraryFlavour {
  if (leaf === YANG_LIBRARY_LEAF || leaf === "yang-library") {
    return "yang-library";
  }
  if (leaf === MODULES_STATE_LEAF || leaf === "modules-state") {
    return "modules-state";
  }
  throw new Error(
    `libraryResource '${leaf}' is not a recognised YANG Library resource (expected ${YANG_LIBRARY_LEAF} or ${MODULES_STATE_LEAF})`,
  );
}

function libraryId(
  payload: unknown,
  flavour: MountedLibraryFlavour,
): string | undefined {
  const object = asRecord(payload);
  if (!object) {
    return undefined;
  }
  const keys =
    flavour === "yang-library"
      ? ["ietf-yang-library:yang-library", "yang-library"]
      : ["ietf-yang-library:modules-state", "modules-state"];
  const record = firstRecord(object, keys) ?? object;
  const value =
    record[flavour === "yang-library" ? "content-id" : "module-set-id"];
  return typeof value === "string" && value ? value : undefined;
}

/**
 * Read the YANG Library copied into one mount-point instance. Answers
 * `undefined` when the instance carries no library data (every probe 404s —
 * including a fixed `libraryResource`); any other failure propagates, so the
 * preparation step can map it to `unavailable` with the reason.
 * @param client - The RESTCONF client used to probe the instance.
 * @param instancePath - The mount-point instance path to read.
 * @param options - Optional library resource, datastore and cancellation signal.
 * @returns The mounted YANG library, or `undefined` when the instance carries none.
 *
 * @public
 */
export async function readMountedYangLibrary(
  client: RestconfClient,
  instancePath: readonly YangPathSegment[],
  options: ReadMountedYangLibraryOptions = {},
): Promise<MountedYangLibrary | undefined> {
  const leaves = options.libraryResource
    ? [options.libraryResource]
    : [YANG_LIBRARY_LEAF, MODULES_STATE_LEAF];
  const base = options.datastore
    ? nodeToRestconfDatastorePath(options.datastore, instancePath)
    : nodeToRestconfDataPath(instancePath);
  for (const leaf of leaves) {
    const flavour = flavourOf(leaf);
    let payload: unknown;
    try {
      const response = await client.send(
        {
          method: "GET",
          path: `${base}/${leaf}`,
          headers: { Accept: "application/yang-data+json" },
        },
        options.signal ? { signal: options.signal } : undefined,
      );
      payload = await response.json();
    } catch (error) {
      if (error instanceof RestconfRequestError && error.status === 404) {
        continue;
      }
      throw error;
    }
    const id = libraryId(payload, flavour);
    return {
      inventory: yangLibraryInventory(payload),
      ...(id ? { id } : {}),
      flavour,
    };
  }
  return undefined;
}
