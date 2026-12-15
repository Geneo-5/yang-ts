/**
 * Stage 8.5 — `parseYangRuntimeConfig(value)`: the pure validator for the
 * runtime config file (`yang-config.json`, Roadmap 10.5.1). Shape, origin
 * canonicality (RFC 6454 §6.2), root absoluteness + normalization (RFC 8040
 * §3.1) and schemaUrl routing (RFC 3986 §5 + `yangAssetUrl`). Throws a typed
 * `YangRuntimeConfigError` naming the offending key — a typo must never
 * silently fall back to the page's own origin.
 */
import { yangAssetUrl } from "./asset-url.js";

/** Typed error naming the offending runtime-config key.
 * @public
 */
export class YangRuntimeConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "YangRuntimeConfigError";
  }
}

/** Validated runtime configuration (origin / root / schema URL).
 * @public
 */
export interface YangRuntimeConfig {
  /** Canonical origin (scheme://host[:port]); absent = the page's own origin. */
  restconfOrigin?: string | undefined;
  /** Absolute path, trailing slash stripped; absent = `/restconf`. */
  restconfRoot?: string | undefined;
  /** Relative → prefixed through `yangAssetUrl`; absolute → kept as-is (http(s) only).
   * @public
   */
  schemaUrl?: string | undefined;
}

const KNOWN_KEYS = ["restconfOrigin", "restconfRoot", "schemaUrl"] as const;

/** Validate and normalize a raw runtime-config object.
 *
 * @param value - Raw parsed JSON (any shape) to validate.
 * @returns Normalized config: absent keys stay absent; origins canonicalized, roots made absolute and trailing-slash-free, schema URLs routed through `yangAssetUrl`.
 *
 * @public
 */
export function parseYangRuntimeConfig(value: unknown): YangRuntimeConfig {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new YangRuntimeConfigError(
      "runtime config must be a JSON object with optional keys restconfOrigin, restconfRoot, schemaUrl",
    );
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(KNOWN_KEYS as readonly string[]).includes(key)) {
      throw new YangRuntimeConfigError(
        `unknown runtime config key '${key}' (expected restconfOrigin, restconfRoot, schemaUrl)`,
      );
    }
  }
  const config: YangRuntimeConfig = {};
  if (record.restconfOrigin !== undefined) {
    config.restconfOrigin = parseOrigin(record.restconfOrigin);
  }
  if (record.restconfRoot !== undefined) {
    config.restconfRoot = parseRoot(record.restconfRoot);
  }
  if (record.schemaUrl !== undefined) {
    config.schemaUrl = parseSchemaUrl(record.schemaUrl);
  }
  return config;
}

/** RFC 6454 §6.2: an origin is scheme://host[:port] — checked as canonical by construction. */
function parseOrigin(value: unknown): string {
  if (typeof value !== "string") {
    throw new YangRuntimeConfigError("restconfOrigin must be a string");
  }
  let origin: string;
  try {
    origin = new URL(value).origin;
  } catch {
    throw new YangRuntimeConfigError(
      `restconfOrigin must be an origin in canonical form (scheme://host[:port], http or https, no path/query/fragment/user-info): got '${value}'`,
    );
  }
  if (origin !== value || !/^https?:\/\//.test(value)) {
    throw new YangRuntimeConfigError(
      `restconfOrigin must be an origin in canonical form (scheme://host[:port], http or https, no path/query/fragment/user-info): got '${value}'`,
    );
  }
  return value;
}

/** RFC 8040 §3.1: the API root is an absolute path; discovery normalizes by stripping trailing slashes. */
function parseRoot(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) {
    throw new YangRuntimeConfigError(
      `restconfRoot must be an absolute path: got '${String(value)}'`,
    );
  }
  const normalized = value.replace(/\/+$/, "");
  if (normalized === "") {
    throw new YangRuntimeConfigError(
      "restconfRoot cannot be the origin root '/'; the request builders cannot address it",
    );
  }
  return normalized;
}

/** RFC 3986 §5: a URL reference; relative routes through yangAssetUrl, absolute must be http(s).
 * @public
 */
function parseSchemaUrl(value: unknown): string {
  if (typeof value !== "string") {
    throw new YangRuntimeConfigError("schemaUrl must be a string");
  }
  let absolute: URL | undefined;
  try {
    absolute = new URL(value);
  } catch {
    absolute = undefined; // a reference, not an absolute URL — route it through yangAssetUrl
  }
  if (absolute) {
    if (absolute.protocol !== "http:" && absolute.protocol !== "https:") {
      throw new YangRuntimeConfigError(
        `schemaUrl must be http(s) when absolute: got '${value}'`,
      );
    }
    return value;
  }
  return yangAssetUrl(value);
}

/** Options for {@link loadYangRuntimeConfig}.
 * @public
 */
export interface YangRuntimeConfigOptions {
  /** Injected fetch (tests, custom transports); defaults to the ambient one. */
  fetchImpl?: typeof fetch;
  /** Drives the default file URL; absent = the inlined `NEXT_PUBLIC_BASE_PATH`. */
  basePath?: string;
  /** Explicit origin — wins over the file, which wins over `location.origin`.
   * @public
   */
  origin?: string;
}

/** Runtime configuration resolved against the defaults.
 * @public
 */
export interface ResolvedYangRuntimeConfig {
  /** Canonical origin (always present). */
  restconfOrigin: string;
  /** Absolute API root, trailing slash stripped (absent = `/restconf`). */
  restconfRoot: string;
  /** Route-aware schema URL (absent when the file carries none). */
  schemaUrl?: string | undefined;
}

/**
 * Stage 8.5 — `loadYangRuntimeConfig(url?, { fetchImpl?, basePath?, origin? })`:
 * fetch the runtime config file and resolve it against the defaults. A 404 means
 * "no runtime config" and yields the defaults; a network failure, any other
 * non-OK status, unreadable JSON or a shape violation throws a typed error —
 * falling back would hide an outage or a broken deployment and send requests to
 * the wrong origin. The file is revalidated on each load (`cache: "no-cache"`)
 * so a redeployed `yang-config.json` takes effect without a rebuild.
 */
async function fetchConfig(
  target: string,
  fetchImpl: typeof fetch,
): Promise<Response> {
  try {
    return await fetchImpl(target, { cache: "no-cache" });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new YangRuntimeConfigError(`runtime config fetch failed: ${detail}`);
  }
}

/** A 404 means "no runtime config" — yield the defaults, requiring an origin.
 * @public
 */
function defaultsFor404(
  options: YangRuntimeConfigOptions | undefined,
): ResolvedYangRuntimeConfig {
  const origin = options?.origin ?? browserOrigin();
  if (origin === undefined) {
    throw new YangRuntimeConfigError(
      "no runtime config and no explicit origin: pass origin or run in a browser",
    );
  }
  return { restconfOrigin: origin, restconfRoot: "/restconf" };
}

async function parseAndResolve(
  response: Response,
  options: YangRuntimeConfigOptions | undefined,
): Promise<ResolvedYangRuntimeConfig> {
  if (!response.ok) {
    throw new YangRuntimeConfigError(
      `runtime config fetch failed: HTTP ${response.status}`,
    );
  }
  let parsed: unknown;
  try {
    parsed = await response.json();
  } catch {
    throw new YangRuntimeConfigError("runtime config is not readable JSON");
  }
  const file = parseYangRuntimeConfig(parsed);
  const origin = options?.origin ?? file.restconfOrigin ?? browserOrigin();
  if (origin === undefined) {
    throw new YangRuntimeConfigError(
      "no runtime config origin and no explicit origin: pass origin or run in a browser",
    );
  }
  const resolved: ResolvedYangRuntimeConfig = {
    restconfOrigin: origin,
    restconfRoot: file.restconfRoot ?? "/restconf",
  };
  if (file.schemaUrl !== undefined) {
    resolved.schemaUrl = file.schemaUrl;
  }
  return resolved;
}

/** Fetch and resolve the runtime config file against the defaults.
 *
 * @param url - Optional explicit config-file URL; absent = the inlined `yangAssetUrl("yang-config.json", { basePath })`.
 * @param options - Injected fetch, basePath override and explicit origin; absent = ambient fetch + inlined basePath + browser origin.
 * @returns Resolved config: `restconfOrigin` always present, `restconfRoot` defaults to `/restconf`, `schemaUrl` absent when the file carries none.
 *
 * @public
 */
export async function loadYangRuntimeConfig(
  url?: string,
  options?: YangRuntimeConfigOptions,
): Promise<ResolvedYangRuntimeConfig> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  const target =
    url ?? yangAssetUrl("yang-config.json", { basePath: options?.basePath });
  const response = await fetchConfig(target, fetchImpl);
  if (response.status === 404) {
    return defaultsFor404(options);
  }
  return parseAndResolve(response, options);
}

function browserOrigin(): string | undefined {
  if (typeof location === "undefined") {
    return undefined;
  }
  return location.origin;
}
