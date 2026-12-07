/**
 * Stage 8.5 — `parseYangRuntimeConfig(value)`: the pure validator for the
 * runtime config file (`yang-config.json`, Roadmap 10.5.1). Shape, origin
 * canonicality (RFC 6454 §6.2), root absoluteness + normalization (RFC 8040
 * §3.1) and schemaUrl routing (RFC 3986 §5 + `yangAssetUrl`). Throws a typed
 * `YangRuntimeConfigError` naming the offending key — a typo must never
 * silently fall back to the page's own origin.
 */
import { yangAssetUrl } from "./asset-url.js";

export class YangRuntimeConfigError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "YangRuntimeConfigError";
  }
}

export interface YangRuntimeConfig {
  /** Canonical origin (scheme://host[:port]); absent = the page's own origin. */
  restconfOrigin?: string | undefined;
  /** Absolute path, trailing slash stripped; absent = `/restconf`. */
  restconfRoot?: string | undefined;
  /** Relative → prefixed through `yangAssetUrl`; absolute → kept as-is (http(s) only). */
  schemaUrl?: string | undefined;
}

const KNOWN_KEYS = ["restconfOrigin", "restconfRoot", "schemaUrl"] as const;

export function parseYangRuntimeConfig(value: unknown): YangRuntimeConfig {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new YangRuntimeConfigError("runtime config must be a JSON object with optional keys restconfOrigin, restconfRoot, schemaUrl");
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(KNOWN_KEYS as readonly string[]).includes(key)) {
      throw new YangRuntimeConfigError(`unknown runtime config key '${key}' (expected restconfOrigin, restconfRoot, schemaUrl)`);
    }
  }
  const config: YangRuntimeConfig = {};
  if (record.restconfOrigin !== undefined) config.restconfOrigin = parseOrigin(record.restconfOrigin);
  if (record.restconfRoot !== undefined) config.restconfRoot = parseRoot(record.restconfRoot);
  if (record.schemaUrl !== undefined) config.schemaUrl = parseSchemaUrl(record.schemaUrl);
  return config;
}

/** RFC 6454 §6.2: an origin is scheme://host[:port] — checked as canonical by construction. */
function parseOrigin(value: unknown): string {
  if (typeof value !== "string") throw new YangRuntimeConfigError("restconfOrigin must be a string");
  let origin: string;
  try {
    origin = new URL(value).origin;
  } catch {
    throw new YangRuntimeConfigError(`restconfOrigin must be an origin in canonical form (scheme://host[:port], http or https, no path/query/fragment/user-info): got '${value}'`);
  }
  if (origin !== value || !/^https?:\/\//.test(value)) {
    throw new YangRuntimeConfigError(`restconfOrigin must be an origin in canonical form (scheme://host[:port], http or https, no path/query/fragment/user-info): got '${value}'`);
  }
  return value;
}

/** RFC 8040 §3.1: the API root is an absolute path; discovery normalizes by stripping trailing slashes. */
function parseRoot(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/")) {
    throw new YangRuntimeConfigError(`restconfRoot must be an absolute path: got '${String(value)}'`);
  }
  const normalized = value.replace(/\/+$/, "");
  if (normalized === "") {
    throw new YangRuntimeConfigError("restconfRoot cannot be the origin root '/'; the request builders cannot address it");
  }
  return normalized;
}

/** RFC 3986 §5: a URL reference; relative routes through yangAssetUrl, absolute must be http(s). */
function parseSchemaUrl(value: unknown): string {
  if (typeof value !== "string") throw new YangRuntimeConfigError("schemaUrl must be a string");
  let absolute: URL | undefined;
  try {
    absolute = new URL(value);
  } catch {
    absolute = undefined; // a reference, not an absolute URL — route it through yangAssetUrl
  }
  if (absolute) {
    if (absolute.protocol !== "http:" && absolute.protocol !== "https:") {
      throw new YangRuntimeConfigError(`schemaUrl must be http(s) when absolute: got '${value}'`);
    }
    return value;
  }
  return yangAssetUrl(value);
}
