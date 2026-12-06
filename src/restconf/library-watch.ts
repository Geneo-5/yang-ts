/**
 * 10.2.4 — runtime schema-change detection. `readYangLibraryId` reads the
 * RFC 8525 `content-id` (yang-library) or the RFC 7895 `module-set-id`
 * (modules-state) through the RESTCONF client; `watchYangLibrary` polls on a
 * clamped interval and reports later differences so the host can recompile.
 * Polling is the baseline — it works on every server — and a failed poll is
 * routed to `onError`, never reported as a change. The notification trigger
 * of 10.2.4.3 plugs in later through 10.3.
 */
import type { RestconfClient } from "./client.js";
import { RFC8525_LIBRARY_REVISION } from "./library-loader.js";

export type LibraryFlavour = "yang-library" | "modules-state";

export interface YangLibraryId {
  id: string;
  flavour: LibraryFlavour;
}

export interface ReadYangLibraryIdOptions {
  /** `'auto'` (default) detects the flavour first; an explicit flavour skips detection. */
  libraryResource?: string;
  /** RESTCONF root; default `/restconf`. */
  restconfRoot?: string;
}

const JSON_HEADERS = { Accept: "application/yang-data+json" } as const;

function pathRoot(root: string): string { return `/${root.replace(/^\/+|\/+$/g, "")}`; }

function leafText(payload: unknown, keys: readonly string[]): string | undefined {
  if (payload === undefined || payload === null || typeof payload !== "object" || Array.isArray(payload)) return undefined;
  const record = payload as Record<string, unknown>;
  for (const key of keys) {
    const raw = record[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value) return value;
  }
  return undefined;
}

async function getLeaf(client: RestconfClient, path: string, keys: readonly string[], leafName: string): Promise<string> {
  const response = await client.send({ method: "GET", path, headers: JSON_HEADERS });
  const id = leafText(await response.json(), keys);
  if (!id) throw new Error(`YANG Library leaf '${leafName}' missing in ${path}`);
  return id;
}

export async function readYangLibraryId(client: RestconfClient, options: ReadYangLibraryIdOptions = {}): Promise<YangLibraryId> {
  const root = pathRoot(options.restconfRoot ?? "/restconf");
  let flavour: LibraryFlavour;
  if (options.libraryResource === undefined || options.libraryResource === "auto") {
    const versionPath = `${root}/yang-library-version`;
    let version: string | undefined;
    let wasNotFound = false;
    try {
      const response = await client.send({ method: "GET", path: versionPath, headers: JSON_HEADERS });
      version = leafText(await response.json(), ["ietf-restconf:yang-library-version", "yang-library-version"]);
    } catch (error) {
      // 404 (pre-NMDA server) answers modules-state; anything else surfaces.
      if ((error as { status?: number } | null)?.status !== 404) throw error;
      wasNotFound = true;
      version = undefined;
    }
    if (version === undefined && !wasNotFound) {
      // 200 with a missing leaf is a detection failure, not a pre-NMDA answer.
      throw new Error(`YANG Library flavour detection failed: yang-library-version leaf missing in ${versionPath}`);
    }
    flavour = version !== undefined && version >= RFC8525_LIBRARY_REVISION ? "yang-library" : "modules-state";
  } else if (options.libraryResource === "ietf-yang-library:yang-library") {
    flavour = "yang-library";
  } else if (options.libraryResource === "ietf-yang-library:modules-state") {
    flavour = "modules-state";
  } else {
    throw new Error(`Unsupported libraryResource '${options.libraryResource}' (expected 'auto', 'ietf-yang-library:yang-library' or 'ietf-yang-library:modules-state')`);
  }

  if (flavour === "yang-library") {
    const id = await getLeaf(client, `${root}/data/ietf-yang-library:yang-library/content-id`, ["ietf-yang-library:content-id", "content-id"], "content-id");
    return { id, flavour };
  }
  const id = await getLeaf(client, `${root}/data/ietf-yang-library:modules-state/module-set-id`, ["ietf-yang-library:module-set-id", "module-set-id"], "module-set-id");
  return { id, flavour };
}

export interface WatchYangLibraryOptions {
  /** Poll interval; default 60 000, clamped to at least 1 000. */
  intervalMs?: number;
  /** `'auto'` (default) detects the flavour first; an explicit flavour skips detection. */
  libraryResource?: string;
  /** RESTCONF root; default `/restconf`. */
  restconfRoot?: string;
  /** Id the host saw when it compiled; without it the first poll establishes the baseline silently. */
  initialId?: string;
  /** Fires only on a later difference; `flavour` is the flavour of the new read. */
  onChange: (change: { previous: string; current: string; flavour: LibraryFlavour }) => void;
  /** Failed polls land here; the baseline is kept and no change is reported. */
  onError?: (error: unknown) => void;
  /** Abort to stop polling. */
  signal?: AbortSignal;
}

/** Start polling; returns a stop function (also bound to `signal`). */
export function watchYangLibrary(client: RestconfClient, options: WatchYangLibraryOptions): () => void {
  const interval = Math.max(1000, options.intervalMs ?? 60_000);
  let baseline = options.initialId;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = (): void => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
    options.signal?.removeEventListener("abort", stop);
  };
  options.signal?.addEventListener("abort", stop, { once: true });

  const tick = async (): Promise<void> => {
    if (stopped) return;
    try {
      const { id, flavour } = await readYangLibraryId(client, { ...(options.libraryResource !== undefined ? { libraryResource: options.libraryResource } : {}), ...(options.restconfRoot !== undefined ? { restconfRoot: options.restconfRoot } : {}) });
      if (baseline === undefined) {
        baseline = id;
      } else if (baseline !== id) {
        const previous = baseline;
        baseline = id;
        options.onChange({ previous, current: id, flavour });
      }
    } catch (error) {
      options.onError?.(error);
    }
    if (!stopped) timer = setTimeout(() => { void tick(); }, interval);
  };

  void tick();
  return stop;
}
