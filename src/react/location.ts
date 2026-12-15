"use client";

/**
 * Stage 10.5.4 — `useYangLocation({ mode? })`: the selected data-resource path
 * as URL state, read and written through `window.location` and
 * `popstate`/`hashchange` — no `useSearchParams` and its `<Suspense>` boundary,
 * no router, any `basePath`. The state is the remainder after `<root>/data/`
 * (module-qualified first segment, percent-encoded keys — the 10.1.4 round-trip
 * contract); the origin and root live in the 10.5.1 runtime config, never here.
 *
 * - hash mode (default): the whole fragment IS the state — no key, in-page
 *   anchors ceded to the path state (documented in doc/NEXTJS.md). The fragment
 *   survives redirects by MUST (RFC 7231 §7.1.2) and never reaches a server
 *   (RFC 7230 §5.3.1).
 * - search mode: the state travels under the namespaced `yang-path` key so
 *   unrelated query state cannot collide; other parameters are preserved.
 */
import { useCallback, useEffect, useState } from "react";

/** URL channel carrying the selected data-resource path.
 * @public
 */
export type YangLocationMode = "hash" | "search";

/** Options for {@link useYangLocation}.
 * @public
 */
export interface UseYangLocationOptions {
  /** URL state mode (`"hash"` default | `"search"`). */
  mode?: YangLocationMode | undefined;
}

/** Selected path plus the writer for it.
 * @public
 */
export interface YangLocation {
  /** The data-resource path; null when none is selected. */
  path: string | null;
  /** Write the state (pushState — back walks selections); null clears it.
   * @public
   */
  setPath: (path: string | null) => void;
}

const SEARCH_KEY = "yang-path";

function readState(mode: YangLocationMode): string | null {
  if (typeof window === "undefined") {
    return null;
  }
  if (mode === "hash") {
    const fragment = window.location.hash.replace(/^#/, "");
    return fragment === "" ? null : fragment;
  }
  const value = new URLSearchParams(window.location.search).get(SEARCH_KEY);
  return value === null || value === "" ? null : value;
}

function writeState(mode: YangLocationMode, next: string | null): void {
  if (typeof window === "undefined") {
    return;
  }
  if (mode === "hash") {
    const target =
      next === null
        ? `${window.location.pathname}${window.location.search}`
        : `#${next}`;
    window.history.pushState(null, "", target);
    return;
  }
  const params = new URLSearchParams(window.location.search);
  if (next === null) {
    params.delete(SEARCH_KEY);
  } else {
    params.set(SEARCH_KEY, next);
  }
  const query = params.toString();
  const target = `${window.location.pathname}${query ? `?${query}` : ""}${window.location.hash}`;
  window.history.pushState(null, "", target);
}

/** Read and write the selected data-resource path through the URL.
 *
 * @param options - `mode` override (`"hash"` default | `"search"`).
 * @returns `{ path, setPath }` — the selected path plus its writer (pushState; null clears it).
 *
 * @public
 */
export function useYangLocation(
  options?: UseYangLocationOptions,
): YangLocation {
  const mode = options?.mode ?? "hash";
  const [path, setPathState] = useState<string | null>(() => readState(mode));

  useEffect(() => {
    const sync = () => setPathState(readState(mode));
    window.addEventListener("popstate", sync);
    window.addEventListener("hashchange", sync);
    return () => {
      window.removeEventListener("popstate", sync);
      window.removeEventListener("hashchange", sync);
    };
  }, [mode]);

  const setPath = useCallback(
    (next: string | null) => {
      if (typeof window === "undefined") {
        return;
      }
      writeState(mode, next);
      setPathState(next);
    },
    [mode],
  );

  return { path, setPath };
}
