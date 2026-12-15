/**
 * §3.2 — /schema-mounts reader (RFC 8528). The container carries one entry per
 * `module` + `label`, each either `inline` (each instance may mount a different
 * schema) or `shared-schema` (one schema for all instances, plus the
 * `parent-reference` XPath list), plus the `namespace` prefix → URI map used
 * to evaluate those expressions. A missing container means no mounts (§3.3),
 * answered as an empty result — never as an error.
 */
import { RestconfRequestError, type RestconfClient } from "./client.js";

/** One /schema-mounts "mount-point" entry, keyed `module:label` in the result.
 * @public
 */
export interface SchemaMountEntry {
  /** YANG identifier of the module that defines the mount point. */
  module: string;
  /** YANG identifier of the mount point label. */
  label: string;
  /** RFC 8528 §3.2 "config" leaf; absent = true (consumed by the provider). */
  config?: boolean;
  /** `inline` | `shared-schema` — exactly one, per the choice in the model. */
  kind: "inline" | "shared-schema";
  /** RFC 8528 §4: XPath 1.0 expressions, shared-schema only; absent = no graft. */
  parentReferences?: readonly string[];
}

/** Parsed /schema-mounts payload: prefix map plus per-entry records.
 * @public
 */
export interface SchemaMountsResult {
  /** Prefix → URI from the /schema-mounts "namespace" list (complete pairs only). */
  namespaces: Readonly<Record<string, string>>;
  /** Entries keyed `module:label` (the list's key).
   * @public
   */
  entries: Readonly<Record<string, SchemaMountEntry>>;
}

/** Options for {@link readSchemaMounts}.
 * @public
 */
export interface ReadSchemaMountsOptions {
  /**
   * Resource path of the container; defaults to the RFC 8040 data subtree.
   * Pass an NMDA operational datastore path (e.g.
   * `/restconf/ds/ietf-datastores:operational/ietf-yang-schema-mount:schema-mounts`)
   * for servers that expose state there.
   */
  path?: string;
  /** Abort signal forwarded to the container request; absent = the client's base signal. */
  signal?: AbortSignal;
}

const DEFAULT_PATH = "/restconf/data/ietf-yang-schema-mount:schema-mounts";

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function unwrap(payload: unknown): Record<string, unknown> {
  const object = asRecord(payload);
  if (!object) {
    throw new Error("/schema-mounts payload is not a JSON object");
  }
  for (const key of ["ietf-yang-schema-mount:schema-mounts", "schema-mounts"]) {
    const record = asRecord(object[key]);
    if (record) {
      if (
        record["namespace"] === undefined &&
        record["mount-point"] === undefined
      ) {
        throw new Error(
          "/schema-mounts payload has no namespace or mount-point list",
        );
      }
      return record;
    }
  }
  if (
    asRecord(object["namespace"]) ||
    Array.isArray(object["namespace"]) ||
    Array.isArray(object["mount-point"])
  ) {
    return object;
  }
  throw new Error(
    "/schema-mounts payload has no namespace or mount-point list",
  );
}

function prefixUriFor(
  record: Record<string, unknown>,
): { prefix: string; uri: string } | undefined {
  const prefix =
    typeof record["prefix"] === "string" && record["prefix"]
      ? record["prefix"]
      : undefined;
  const uri =
    typeof record["uri"] === "string" && record["uri"]
      ? record["uri"]
      : undefined;
  // A prefix without a URI carries nothing the evaluator can use; skip it.
  return prefix && uri ? { prefix, uri } : undefined;
}

function parseNamespaces(value: unknown): Record<string, string> {
  const list = Array.isArray(value)
    ? value
    : value !== undefined
      ? [value]
      : [];
  const namespaces: Record<string, string> = {};
  for (const row of list) {
    const record = asRecord(row);
    if (!record) {
      continue;
    }
    const pair = prefixUriFor(record);
    if (pair) {
      namespaces[pair.prefix] = pair.uri;
    }
  }
  return namespaces;
}

function stringLeafFor(
  record: Record<string, unknown>,
  key: string,
): string | undefined {
  return typeof record[key] === "string" && record[key]
    ? (record[key] as string)
    : undefined;
}

function configFor(
  record: Record<string, unknown>,
  module: string,
  label: string,
): boolean | undefined {
  if (record["config"] === undefined) {
    return undefined;
  }
  if (typeof record["config"] !== "boolean") {
    throw new Error(
      `/schema-mounts mount-point '${module}:${label}' has a non-boolean config leaf`,
    );
  }
  return record["config"] as boolean;
}

function kindFor(
  record: Record<string, unknown>,
  module: string,
  label: string,
): "inline" | "shared-schema" {
  const hasInline = "inline" in record;
  const hasShared = "shared-schema" in record;
  if (hasInline && hasShared) {
    throw new Error(
      `/schema-mounts mount-point '${module}:${label}' carries both inline and shared-schema`,
    );
  }
  if (!hasInline && !hasShared) {
    throw new Error(
      `/schema-mounts mount-point '${module}:${label}' carries neither inline nor shared-schema`,
    );
  }
  return hasInline ? "inline" : "shared-schema";
}

function parentReferencesFor(
  record: Record<string, unknown>,
  module: string,
  label: string,
): string[] | undefined {
  const shared = asRecord(record["shared-schema"]);
  const references = shared ? shared["parent-reference"] : undefined;
  const list = Array.isArray(references)
    ? references
    : references !== undefined
      ? [references]
      : [];
  const parentReferences = list.map((item, itemIndex) => {
    if (typeof item !== "string" || !item) {
      throw new Error(
        `/schema-mounts mount-point '${module}:${label}' has a non-string parent-reference #${itemIndex + 1}`,
      );
    }
    return item;
  });
  return parentReferences.length > 0 ? parentReferences : undefined;
}

function parseMountPoint(row: unknown, index: number): SchemaMountEntry {
  const record = asRecord(row);
  if (!record) {
    throw new Error(
      `/schema-mounts mount-point entry #${index + 1} is not an object`,
    );
  }
  const module = stringLeafFor(record, "module");
  const label = stringLeafFor(record, "label");
  if (!module || !label) {
    throw new Error(
      `/schema-mounts mount-point entry #${index + 1} is missing module or label`,
    );
  }
  const config = configFor(record, module, label);
  const kind = kindFor(record, module, label);
  const entry: SchemaMountEntry = { module, label, kind };
  if (config !== undefined) {
    entry.config = config;
  }
  if (kind === "shared-schema") {
    const parentReferences = parentReferencesFor(record, module, label);
    if (parentReferences) {
      entry.parentReferences = parentReferences;
    }
  }
  return entry;
}

/**
 * Read and type /schema-mounts through a RESTCONF client. A missing container
 * (404) answers with no mounts; any other failure propagates. Malformed
 * payloads throw — a helper must not invent entries.
 * @param client - The RESTCONF client used to read /schema-mounts.
 * @param options - Optional resource path and cancellation signal.
 * @returns The schema-mounts result (mounts, or an honest empty verdict).
 *
 * @public
 */
export async function readSchemaMounts(
  client: RestconfClient,
  options: ReadSchemaMountsOptions = {},
): Promise<SchemaMountsResult> {
  const path = options.path ?? DEFAULT_PATH;
  let payload: unknown;
  try {
    const response = await client.send(
      {
        method: "GET",
        path,
        headers: { Accept: "application/yang-data+json" },
      },
      options.signal ? { signal: options.signal } : undefined,
    );
    payload = await response.json();
  } catch (error) {
    if (error instanceof RestconfRequestError && error.status === 404) {
      return { namespaces: {}, entries: {} };
    }
    throw error;
  }
  const container = unwrap(payload);
  const namespaces = parseNamespaces(container["namespace"]);
  const rows = container["mount-point"];
  const list = Array.isArray(rows) ? rows : rows !== undefined ? [rows] : [];
  const entries: Record<string, SchemaMountEntry> = {};
  list.forEach((row, index) => {
    const entry = parseMountPoint(row, index);
    const key = `${entry.module}:${entry.label}`;
    if (entries[key]) {
      throw new Error(`/schema-mounts carries a duplicated entry for '${key}'`);
    }
    entries[key] = entry;
  });
  return { namespaces, entries };
}
