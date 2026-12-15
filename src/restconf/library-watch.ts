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
import {
  createRestconfNotificationStream,
  parseRestconfNotification,
  type RestconfNotificationStream,
} from "./notifications.js";

/** Which resource answered: the RFC 8525 `content-id` (yang-library) or the RFC 7895 `module-set-id` (modules-state).
 * @public
 */
export type LibraryFlavour = "yang-library" | "modules-state";

/** A device's YANG Library identity: the id leaf plus the flavour that produced it.
 * @public
 */
export interface YangLibraryId {
  /** Opaque inventory id (revision or content hash). */
  id: string;
  /** Payload flavour (yang-library / modules-state). */
  flavour: LibraryFlavour;
}

/** Options for {@link readYangLibraryId}.
 * @public
 */
export interface ReadYangLibraryIdOptions {
  /** `'auto'` (default) detects the flavour first; an explicit flavour skips detection. */
  libraryResource?: string;
  /** RESTCONF root; default `/restconf`.
   * @public
   */
  restconfRoot?: string;
}

const JSON_HEADERS = { Accept: "application/yang-data+json" } as const;

function pathRoot(root: string): string {
  return `/${root.replace(/^\/+|\/+$/g, "")}`;
}

function leafText(
  payload: unknown,
  keys: readonly string[],
): string | undefined {
  if (
    payload === undefined ||
    payload === null ||
    typeof payload !== "object" ||
    Array.isArray(payload)
  ) {
    return undefined;
  }
  const record = payload as Record<string, unknown>;
  for (const key of keys) {
    const raw = record[key];
    const value = Array.isArray(raw) ? raw[0] : raw;
    if (typeof value === "string" && value) {
      return value;
    }
  }
  return undefined;
}

async function getLeaf(
  client: RestconfClient,
  path: string,
  keys: readonly string[],
  leafName: string,
): Promise<string> {
  const response = await client.send({
    method: "GET",
    path,
    headers: JSON_HEADERS,
  });
  const id = leafText(await response.json(), keys);
  if (!id) {
    throw new Error(`YANG Library leaf '${leafName}' missing in ${path}`);
  }
  return id;
}

async function detectionFor(
  client: RestconfClient,
  root: string,
): Promise<LibraryFlavour> {
  const versionPath = `${root}/yang-library-version`;
  let version: string | undefined;
  let wasNotFound = false;
  try {
    const response = await client.send({
      method: "GET",
      path: versionPath,
      headers: JSON_HEADERS,
    });
    version = leafText(await response.json(), [
      "ietf-restconf:yang-library-version",
      "yang-library-version",
    ]);
  } catch (error) {
    // 404 (pre-NMDA server) answers modules-state; anything else surfaces.
    if ((error as { status?: number } | null)?.status !== 404) {
      throw error;
    }
    wasNotFound = true;
    version = undefined;
  }
  if (version === undefined && !wasNotFound) {
    // 200 with a missing leaf is a detection failure, not a pre-NMDA answer.
    throw new Error(
      `YANG Library flavour detection failed: yang-library-version leaf missing in ${versionPath}`,
    );
  }
  return version !== undefined && version >= RFC8525_LIBRARY_REVISION
    ? "yang-library"
    : "modules-state";
}

function flavourFor(libraryResource: string): LibraryFlavour {
  if (libraryResource === "ietf-yang-library:yang-library") {
    return "yang-library";
  }
  if (libraryResource === "ietf-yang-library:modules-state") {
    return "modules-state";
  }
  throw new Error(
    `Unsupported libraryResource '${libraryResource}' (expected 'auto', 'ietf-yang-library:yang-library' or 'ietf-yang-library:modules-state')`,
  );
}

async function leafFor(
  client: RestconfClient,
  root: string,
  flavour: LibraryFlavour,
): Promise<YangLibraryId> {
  if (flavour === "yang-library") {
    const id = await getLeaf(
      client,
      `${root}/data/ietf-yang-library:yang-library/content-id`,
      ["ietf-yang-library:content-id", "content-id"],
      "content-id",
    );
    return { id, flavour };
  }
  const id = await getLeaf(
    client,
    `${root}/data/ietf-yang-library:modules-state/module-set-id`,
    ["ietf-yang-library:module-set-id", "module-set-id"],
    "module-set-id",
  );
  return { id, flavour };
}

/** Read the device's YANG Library id through the RESTCONF client.
 * @param client - The RESTCONF client used to read the library leaf.
 * @param options - Optional library resource and RESTCONF root.
 * @returns The device's YANG Library id.
 *
 * @public
 */
export async function readYangLibraryId(
  client: RestconfClient,
  options: ReadYangLibraryIdOptions = {},
): Promise<YangLibraryId> {
  const root = pathRoot(options.restconfRoot ?? "/restconf");
  const resource = options.libraryResource;
  const flavour =
    resource === undefined || resource === "auto"
      ? await detectionFor(client, root)
      : flavourFor(resource);
  return leafFor(client, root, flavour);
}

/** Options for {@link watchYangLibrary}.
 * @public
 */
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
  onChange: (change: {
    previous: string;
    current: string;
    flavour: LibraryFlavour;
  }) => void;
  /** Failed polls land here; the baseline is kept and no change is reported. */
  onError?: (error: unknown) => void;
  /** Abort to stop polling. */
  signal?: AbortSignal;
  /** Notification trigger; absent or `false` keeps plain polling, an object opts in. */
  trigger?: WatchYangLibraryTrigger | false;
}

/**
 * Opt-in notification trigger: subscribe through `createRestconfNotificationStream`
 * to the NETCONF stream and re-read the id at once when a library notification
 * arrives. The payload is never trusted — every matching notification triggers a
 * fresh read and the usual compare runs. Discovery failure degrades to plain
 * polling silently; `false` disables the trigger explicitly.
 * @public
 */
export interface WatchYangLibraryTrigger {
  /** Origin of the server, e.g. `https://host`. */
  baseUrl: string;
  /** RESTCONF root appended to the origin for discovery; default `/restconf`. */
  restconfRoot?: string;
  /** Fetch implementation used for stream discovery; falls back to `globalThis.fetch` at call time. */
  fetchImpl?: typeof fetch;
  /** EventSource factory; defaults to the browser global when present. */
  createEventSource?: (url: string) => EventSource;
  /** Requested encoding of the stream access entry; default `json`. */
  encoding?: "xml" | "json";
  /** Bare notification names to react to; default both library notifications.
   * @public
   */
  notifications?: readonly string[];
}

/** Start polling; returns a stop function (also bound to `signal`).
 * @param client - The RESTCONF client used to poll the library id.
 * @param options - Interval, notifications, initial id and handlers.
 * @returns A stop function (also bound to `signal`).
 *
 * @public
 */
export function watchYangLibrary(
  client: RestconfClient,
  options: WatchYangLibraryOptions,
): () => void {
  const interval = Math.max(1000, options.intervalMs ?? 60_000);
  let baseline = options.initialId;
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let polling = false;
  let pendingTrigger = false;

  let stream: RestconfNotificationStream | undefined;
  let triggerAbort: AbortController | undefined;

  const stop = (): void => {
    stopped = true;
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    triggerAbort?.abort();
    stream?.close();
    options.signal?.removeEventListener("abort", stop);
  };
  options.signal?.addEventListener("abort", stop, { once: true });

  const pollBody = async (): Promise<void> => {
    const { id, flavour } = await readYangLibraryId(client, {
      ...(options.libraryResource !== undefined
        ? { libraryResource: options.libraryResource }
        : {}),
      ...(options.restconfRoot !== undefined
        ? { restconfRoot: options.restconfRoot }
        : {}),
    });
    if (baseline === undefined) {
      baseline = id;
    } else if (baseline !== id) {
      const previous = baseline;
      baseline = id;
      options.onChange({ previous, current: id, flavour });
    }
  };

  const poll = async (): Promise<void> => {
    if (polling || stopped) {
      return;
    }
    polling = true;
    try {
      await pollBody();
    } catch (error) {
      options.onError?.(error);
    } finally {
      polling = false;
      if (pendingTrigger && !stopped) {
        pendingTrigger = false;
        void poll();
      }
    }
  };

  const tick = async (): Promise<void> => {
    if (stopped) {
      return;
    }
    await poll();
    if (!stopped) {
      timer = setTimeout(() => {
        void tick();
      }, interval);
    }
  };

  const triggerPoll = (): void => {
    if (stopped) {
      return;
    }
    if (polling) {
      pendingTrigger = true;
      return;
    }
    void poll();
  };

  const triggerSetup = (): void => {
    const trigger = options.trigger;
    if (trigger === undefined || trigger === false) {
      return;
    }
    const names = new Set(
      trigger.notifications ?? ["yang-library-change", "yang-library-update"],
    );
    triggerAbort = new AbortController();
    try {
      stream = createRestconfNotificationStream({
        baseUrl: trigger.baseUrl,
        ...(trigger.restconfRoot !== undefined
          ? { restconfRoot: trigger.restconfRoot }
          : {}),
        ...(trigger.fetchImpl !== undefined
          ? { fetchImpl: trigger.fetchImpl }
          : {}),
        ...(trigger.createEventSource !== undefined
          ? { createEventSource: trigger.createEventSource }
          : {}),
        ...(trigger.encoding !== undefined
          ? { encoding: trigger.encoding }
          : {}),
        signal: triggerAbort.signal,
        onNotification: ({ data }) => {
          let parsed;
          try {
            parsed = parseRestconfNotification(data);
          } catch {
            return;
          }
          const bare = parsed.notification.split(":").pop();
          if (bare === undefined || !names.has(bare)) {
            return;
          }
          triggerPoll();
        },
      });
      void stream.ready.catch(() => {
        // Discovery/subscription failure: stay on plain polling, never crash.
        stream?.close();
        stream = undefined;
      });
    } catch {
      // Synchronous factory failure (e.g. an invalid query): stay on polling.
      stream?.close();
      stream = undefined;
      triggerAbort.abort();
    }
  };

  triggerSetup();
  void tick();
  return stop;
}
