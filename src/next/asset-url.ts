/**
 * Stage 8.5 — `yangAssetUrl(path, { basePath? })`: basePath-aware asset URLs
 * for the static export. Fed by `withYangEngine({ basePath })` through the
 * non-secret `NEXT_PUBLIC_BASE_PATH` inline (literal access only — Next.js
 * inlines that exact expression, not bracket access); an explicit
 * `basePath` option overrides the inlined value (tests, non-Next hosts).
 *
 * Takes a path relative to `public/` and returns `<basePath>/<path>` with no
 * scheme or origin — no double slash; an empty basePath gives `/<path>`. An
 * absolute `http(s)://` or protocol-relative URL passes through untouched.
 *
 * @param path - Asset path relative to `public/`; absolute `http(s)://` and protocol-relative URLs pass through untouched.
 * @param options - `basePath` override; absent = the inlined `NEXT_PUBLIC_BASE_PATH` (empty off-Next hosts).
 * @returns `<basePath>/<path>` with no double slash; absolute URLs returned unchanged.
 *
 * @public
 */
export function yangAssetUrl(
  path: string,
  options?: { basePath?: string | undefined },
): string {
  // Absolute or protocol-relative URLs are already fully qualified — never prefix them.
  if (/^https?:\/\//i.test(path) || path.startsWith("//")) {
    return path;
  }
  const basePath = options?.basePath ?? inlinedBasePath();
  const base = basePath.replace(/^\/+|\/+$/g, "");
  const rel = path.replace(/^\/+|\/+$/g, "");
  if (base === "") {
    return `/${rel}`;
  }
  return rel === "" ? `/${base}/` : `/${base}/${rel}`;
}

/** The build-time inline; absent off-Next hosts (and behind the guard everywhere else). */
function inlinedBasePath(): string {
  if (typeof process === "undefined") {
    return "";
  }
  return process.env.NEXT_PUBLIC_BASE_PATH ?? "";
}
