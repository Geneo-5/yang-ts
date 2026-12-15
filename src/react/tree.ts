"use client";

/**
 * 10.4.9.7/.8 — useRestconfTree: list level (one listing read per semantic
 * option set, AbortController per run, StrictMode and unmount safe, host
 * signal honored) and entry level (expand/collapse/refresh over a per-entry
 * cache that survives collapse, is replaced by refresh, and is reconciled by
 * refreshList).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  createRestconfGetRequest,
  createRestconfListingRequest,
  findSchemaListNode,
  nodeToRestconfDataPath,
  readRestconfListEntries,
} from "../restconf/paths.js";
import type {
  RestconfScalar,
  RestconfQueryParameters,
  YangPathSegment,
} from "../restconf/paths.js";
import {
  RestconfRequestError,
  type RestconfClient,
} from "../restconf/client.js";
import type { CompiledYangSchema } from "../yang/compiler.js";

/** Per-entry expansion state (collapsed / loading / expanded / error / gone).
 * @public
 */
export interface RestconfTreeExpansion {
  /** "collapsed" keeps the cached data; "loading" is an in-flight read; "expanded" carries it; "error"/"gone" retain the failure. */
  status: "collapsed" | "loading" | "expanded" | "error" | "gone";
  /** Parsed expansion body; present while the entry is expanded (or was, while collapsed). */
  data?: unknown;
  /** Cached conditional-request headers; cleared by refreshList, replaced by refresh. */
  etag?: string;
  /** Cached Last-Modified header from the last read (sent back on re-reads). */
  lastModified?: string;
  /** The failure that ended the read; retained for "error" and "gone". */
  error?: unknown;
}

/** One enumerated list entry with its expansion state.
 * @public
 */
export interface RestconfTreeEntry {
  /** Key values aligned with the list's key-statement order. */
  keys: readonly unknown[];
  /** "incomplete" when one or more key leaves are absent — never repaired. */
  status: "complete" | "incomplete";
  /** Canonical entry URI (`<parent>/<list>=<key1>,<key2>`); undefined for an incomplete entry. */
  id: string | undefined;
  /** Per-entry expansion state; defaults to `{ status: "collapsed" }`.
   * @public
   */
  expansion: RestconfTreeExpansion;
}

/** Options for {@link useRestconfTree}.
 * @public
 */
export interface UseRestconfTreeOptions {
  /** RESTCONF client used for listing and expansion reads. */
  client: RestconfClient;
  /** Compiled schema the listing is walked against. */
  schema: CompiledYangSchema;
  /** The container or list entry that holds the list; `[]` for a top-level list (the datastore resource). */
  parentPath: readonly YangPathSegment[];
  /** Local name of the list to enumerate. */
  list: string;
  /** Config/nonconfig/all selector for the listing read. */
  content?: "config" | "nonconfig" | "all";
  /** Host query parameters (depth rides here — the hook does not rely on it). `fields` is refused: the listing read owns it. */
  query?: RestconfQueryParameters;
  /** RESTCONF root for the reads (default `/restconf`). */
  restconfRoot?: string;
  /** Host cancellation signal; honored by cancelling the in-flight reads.
   * @public
   */
  signal?: AbortSignal;
}

/** Listing state plus the enumerated entries.
 * @public
 */
export interface UseRestconfTreeResult {
  /** Listing lifecycle: idle, loading, ready or error. */
  status: "idle" | "loading" | "ready" | "error";
  /** The failure that ended the listing (retained for "error"). */
  error?: unknown;
  /** Enumerated list entries in server order. */
  entries: readonly RestconfTreeEntry[];
  /** Re-read the listing and replace the entries. */
  refreshList: () => void;
  /** Read the entry fresh and cache it; unknown or incomplete ids are a no-op. */
  expand: (id: string) => void;
  /** Mark the entry collapsed while keeping the cached data; nothing to collapse is a no-op. */
  collapse: (id: string) => void;
  /** Re-read the entry and replace the cache (same read as expand). */
  refresh: (id: string) => void;
}

interface TreeState {
  status: "idle" | "loading" | "ready" | "error";
  error?: unknown;
  entries: readonly RestconfTreeEntry[];
}

const COLLAPSED: RestconfTreeExpansion = { status: "collapsed" };

/** Keep expansions whose entry survives; clear conditional-request headers; drop the rest.
 * @public
 */
function reconcileExpansions(
  previous: Readonly<Record<string, RestconfTreeExpansion>>,
  entries: readonly RestconfTreeEntry[],
): Record<string, RestconfTreeExpansion> {
  const next: Record<string, RestconfTreeExpansion> = {};
  for (const entry of entries) {
    if (!entry.id) {
      continue;
    }
    const existing = previous[entry.id];
    if (!existing) {
      continue;
    }
    const kept: RestconfTreeExpansion = { ...existing };
    delete kept.etag;
    delete kept.lastModified;
    next[entry.id] = kept;
  }
  return next;
}

function staleRead(mounted: boolean, signal: AbortSignal | undefined): boolean {
  return !mounted || Boolean(signal?.aborted);
}

function expansionSegment(
  schema: CompiledYangSchema,
  list: string,
  keys: readonly unknown[],
): YangPathSegment {
  const listNode = findSchemaListNode(schema, list);
  return {
    name: listNode.name,
    module: listNode.module,
    keys: keys.map((value, index) => ({
      name: listNode.keys[index]!,
      value: value as RestconfScalar,
    })),
  };
}

function applyConditionalHeaders(
  response: { headers: { get(name: string): string | null } },
  expansion: RestconfTreeExpansion,
): void {
  const etag = response.headers.get("etag");
  const lastModified = response.headers.get("last-modified");
  if (etag) {
    expansion.etag = etag;
  }
  if (lastModified) {
    expansion.lastModified = lastModified;
  }
}

function goneExpansion(error: unknown): RestconfTreeExpansion {
  const gone = error instanceof RestconfRequestError && error.status === 404;
  return { status: gone ? "gone" : "error", error };
}

/** Enumerate a RESTCONF list and expand entries on demand.
 *
 * @param options - `client`/`schema`/`parentPath`/`list`/`content`/`query`/`restconfRoot`/`signal`.
 * @returns Listing state plus per-entry expansions and `refreshList`/`expand`/`collapse`/`refresh`.
 *
 * @public
 */
export function useRestconfTree(
  options: UseRestconfTreeOptions,
): UseRestconfTreeResult {
  const { client, schema, list, content, restconfRoot, signal } = options;
  const parentKey = JSON.stringify(options.parentPath);
  const queryKey = JSON.stringify(options.query ?? null);
  const parentPath = useMemo(
    () => JSON.parse(parentKey) as readonly YangPathSegment[],
    [parentKey],
  );
  const [nonce, setNonce] = useState(0);
  const refreshList = useCallback(() => setNonce((value) => value + 1), []);
  const [state, setState] = useState<TreeState>({
    status: "idle",
    entries: [],
  });
  const [expansions, setExpansions] = useState<
    Record<string, RestconfTreeExpansion>
  >({});
  const mountedRef = useRef(true);
  const ctxRef = useRef({
    client,
    schema,
    parentPath,
    list,
    restconfRoot,
    signal,
    entries: state.entries,
  });
  ctxRef.current = {
    client,
    schema,
    parentPath,
    list,
    restconfRoot,
    signal,
    entries: state.entries,
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const readExpansion = useCallback(async (id: string) => {
    const ctx = ctxRef.current;
    const entry = ctx.entries.find((candidate) => candidate.id === id);
    if (!entry || !entry.id) {
      return;
    } // unknown or incomplete id — no-op, never a send
    if (ctx.signal?.aborted) {
      return;
    }
    setExpansions((prev) => ({ ...prev, [id]: { status: "loading" } }));
    try {
      const segment = expansionSegment(ctx.schema, ctx.list, entry.keys);
      const request = createRestconfGetRequest(
        [...ctx.parentPath, segment],
        ctx.restconfRoot ?? "/restconf",
      );
      const response = await ctx.client.send(
        request,
        ctx.signal ? { signal: ctx.signal } : undefined,
      );
      const body = await response.json();
      if (staleRead(mountedRef.current, ctx.signal)) {
        return;
      }
      const expansion: RestconfTreeExpansion = {
        status: "expanded",
        data: body,
      };
      applyConditionalHeaders(response, expansion);
      setExpansions((prev) => ({ ...prev, [id]: expansion }));
    } catch (error) {
      if (staleRead(mountedRef.current, ctx.signal)) {
        return;
      }
      setExpansions((prev) => ({ ...prev, [id]: goneExpansion(error) }));
    }
  }, []);

  const expand = useCallback(
    (id: string) => {
      void readExpansion(id);
    },
    [readExpansion],
  );
  const refresh = useCallback(
    (id: string) => {
      void readExpansion(id);
    },
    [readExpansion],
  );
  const collapse = useCallback((id: string) => {
    setExpansions((prev) => {
      const existing = prev[id];
      if (!existing) {
        return prev;
      } // nothing to collapse
      return { ...prev, [id]: { ...existing, status: "collapsed" } };
    });
  }, []);

  useEffect(() => {
    const query =
      queryKey === "null"
        ? undefined
        : (JSON.parse(queryKey) as RestconfQueryParameters | undefined);
    const request = createRestconfListingRequest(parentPath, list, schema, {
      ...(content ? { content } : {}),
      ...(query ? { query } : {}),
      ...(restconfRoot ? { restconfRoot } : {}),
    });
    const controller = new AbortController();
    const forwardHostAbort = () => controller.abort(signal?.reason);
    if (signal) {
      if (signal.aborted) {
        controller.abort(signal.reason);
      } else {
        signal.addEventListener("abort", forwardHostAbort, { once: true });
      }
    }
    setState({ status: "loading", entries: [] });
    client
      .send(request, { signal: controller.signal })
      .then(async (response) => {
        const body = await response.json();
        if (controller.signal.aborted) {
          return;
        }
        const decoded = readRestconfListEntries(body, list, schema);
        const listNode = findSchemaListNode(schema, list);
        const entries: RestconfTreeEntry[] = decoded.map((entry) => {
          if (entry.status === "incomplete") {
            return {
              keys: entry.keys,
              status: entry.status,
              id: undefined,
              expansion: COLLAPSED,
            };
          }
          const segment: YangPathSegment = {
            name: listNode.name,
            module: listNode.module,
            keys: entry.keys.map((value, index) => ({
              name: listNode.keys[index]!,
              value: value as RestconfScalar,
            })),
          };
          return {
            keys: entry.keys,
            status: "complete" as const,
            id: nodeToRestconfDataPath(
              [...parentPath, segment],
              restconfRoot ?? "/restconf",
            ),
            expansion: COLLAPSED,
          };
        });
        setExpansions((prev) => reconcileExpansions(prev, entries));
        setState({ status: "ready", entries });
      })
      .catch((error) => {
        if (controller.signal.aborted) {
          return;
        }
        setState({ status: "error", error, entries: [] });
      });
    return () => {
      if (signal) {
        signal.removeEventListener("abort", forwardHostAbort);
      }
      controller.abort();
    };
  }, [
    client,
    schema,
    parentPath,
    queryKey,
    list,
    content,
    restconfRoot,
    nonce,
    signal,
  ]);

  const mapped = state.entries.map((entry) => ({
    ...entry,
    expansion: (entry.id ? expansions[entry.id] : undefined) ?? COLLAPSED,
  }));

  return {
    status: state.status,
    ...(state.error !== undefined ? { error: state.error } : {}),
    entries: mapped,
    refreshList,
    expand,
    collapse,
    refresh,
  };
}
