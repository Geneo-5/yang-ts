/**
 * §3.3/§6 — the preparation step of rule (a) (RFC 8528). Reads /schema-mounts,
 * discovers the mount-point instances in a loaded operational document, reads
 * each instance's YANG Library and compiles it (2.9.1–2.9.4), then answers a
 * synchronous `MountedSchemaProvider` plus a per-instance report. The void/
 * unavailable verdicts of rule (d) live here: no /schema-mounts entry → void
 * (the provider answers `undefined`, the engine reports `schema-mount-void`);
 * an instance that cannot be read or compiled → unavailable (the provider
 * answers a thenable, which the synchronous validator maps to
 * `pending.schema-mount-unavailable` — indeterminate, never invalid).
 *
 * Provider granularity is one answer per mount-point node — the engine caches
 * per node too. A shared-schema mount serves every instance (one schema per
 * content-id); an inline mount serves only a single-instance mount point:
 * several instances may carry different schemas, and the synchronous provider
 * cannot honestly pick one, so those answer unavailable.
 */
import { readSchemaMounts } from "./schema-mounts.js";
import { discoverMountPointInstances, type DiscoveredMountInstance } from "./mount-instances.js";
import { readMountedYangLibrary } from "./mount-library.js";
import { compileMountedSchema, createMountedSchemaCache, type MountedSchemaCache } from "./mounted-schema.js";
import { nodeToRestconfDatastorePath, type RestconfDatastore } from "./paths.js";
import type { RestconfClient } from "./client.js";
import type { CompiledSchemaNode, CompiledYangSchema } from "../yang/compiler.js";
import type { MountedSchemaProvider, MountedSchemaResult } from "../validation/validate-instance.js";

export type PreparedInstanceStatus = "compiled" | "void" | "unavailable";

export interface PreparedMountInstance {
  /** `module:label` — the /schema-mounts entry key. */
  key: string;
  /** The compiled mount-point node. */
  mountPoint: CompiledSchemaNode;
  /** What the jail will do with this instance. */
  status: PreparedInstanceStatus;
  /** Why the instance is not compiled (absent for compiled). */
  reason?: string;
}

export interface PreparedSchemaMounts {
  /** Synchronous provider for `validateDataTree`'s `mounts` option. */
  provider: MountedSchemaProvider;
  /** Per-instance verdicts, in discovery order. */
  report: readonly PreparedMountInstance[];
}

export interface PrepareSchemaMountsOptions {
  /** RESTCONF client driving /schema-mounts and the per-instance libraries. */
  client: RestconfClient;
  /** Compiled parent schema carrying the mountPoints index. */
  schema: CompiledYangSchema;
  /** Loaded operational document to discover instances in. */
  document: Document;
  /** NMDA datastore for /schema-mounts AND the per-instance libraries; absent = the RFC 8040 `/data/` subtree. */
  datastore?: RestconfDatastore;
  /** Fixed YANG Library resource leaf; forwarded to `readMountedYangLibrary`. */
  libraryResource?: string;
  /** RESTCONF root the libraries were read from; part of the compile cache key. */
  baseUrl: string;
  /** Host-owned compile cache; one is created when absent and shared across instances. */
  cache?: MountedSchemaCache;
  /** Fetch implementation; forwarded to `compileMountedSchema`. */
  fetchImpl?: typeof fetch;
}

interface Outcome {
  instance: DiscoveredMountInstance;
  status: PreparedInstanceStatus;
  reason?: string;
  result?: MountedSchemaResult;
}

export async function prepareSchemaMounts(options: PrepareSchemaMountsOptions): Promise<PreparedSchemaMounts> {
  const mountsPath = options.datastore
    ? `${nodeToRestconfDatastorePath(options.datastore, [])}/ietf-yang-schema-mount:schema-mounts`
    : undefined;
  const mounts = await readSchemaMounts(options.client, mountsPath ? { path: mountsPath } : {});
  const instances = discoverMountPointInstances(options.schema, options.document);
  const cache = options.cache ?? createMountedSchemaCache();

  const outcomes: Outcome[] = [];
  for (const instance of instances) {
    const entry = mounts.entries[instance.key];
    if (!entry) {
      outcomes.push({ instance, status: "void", reason: `no /schema-mounts entry for '${instance.key}'` });
      continue;
    }
    if (!instance.path) {
      outcomes.push({ instance, status: "unavailable", reason: instance.reason ?? `list '${instance.mountPoint.path}' has no readable keys` });
      continue;
    }
    let library;
    try {
      library = await readMountedYangLibrary(options.client, instance.path, {
        ...(options.libraryResource ? { libraryResource: options.libraryResource } : {}),
        ...(options.datastore ? { datastore: options.datastore } : {}),
      });
    } catch (error) {
      outcomes.push({ instance, status: "unavailable", reason: String(error) });
      continue;
    }
    if (!library) {
      outcomes.push({ instance, status: "unavailable", reason: `instance '${instance.key}' carries no YANG Library data` });
      continue;
    }
    const compilation = await compileMountedSchema(library.inventory, {
      baseUrl: options.baseUrl,
      kind: entry.kind,
      ...(library.id ? { id: library.id } : {}),
      instancePath: instance.path,
      cache,
      ...(options.fetchImpl ? { fetchImpl: options.fetchImpl } : {}),
    });
    if (compilation.status === "unavailable") {
      outcomes.push({ instance, status: "unavailable", reason: compilation.reason });
      continue;
    }
    const result: MountedSchemaResult = { schema: compilation.schema };
    if (entry.config !== undefined) result.config = entry.config;
    if (entry.kind === "shared-schema") {
      if (entry.parentReferences && entry.parentReferences.length > 0) result.parentReferences = entry.parentReferences;
      if (Object.keys(mounts.namespaces).length > 0) result.parentReferenceNamespaces = mounts.namespaces;
    }
    outcomes.push({ instance, status: "compiled", result });
  }

  // Provider granularity: one answer per mount-point node (the engine caches
  // per node too). Void answers `undefined`; a shared-schema compile serves
  // every instance; an inline compile serves only a single-instance mount
  // point — several instances may carry different schemas, so those answer
  // nothing honest and fall through to the thenable below.
  const compiledByMountPoint = new Map<CompiledSchemaNode, Outcome[]>();
  for (const outcome of outcomes) {
    if (outcome.status !== "compiled") continue;
    const list = compiledByMountPoint.get(outcome.instance.mountPoint) ?? [];
    list.push(outcome);
    compiledByMountPoint.set(outcome.instance.mountPoint, list);
  }
  const serve = new Map<CompiledSchemaNode, MountedSchemaResult | undefined>();
  for (const outcome of outcomes) {
    if (outcome.status === "void") serve.set(outcome.instance.mountPoint, undefined);
  }
  for (const [mountPoint, list] of compiledByMountPoint) {
    const entry = mounts.entries[list[0]!.instance.key]!;
    if (entry.kind === "shared-schema" || list.length === 1) serve.set(mountPoint, list[0]!.result!);
  }

  const report: PreparedMountInstance[] = outcomes.map(outcome => {
    const base = { key: outcome.instance.key, mountPoint: outcome.instance.mountPoint };
    if (outcome.status !== "compiled") {
      return outcome.reason ? { ...base, status: outcome.status, reason: outcome.reason } : { ...base, status: outcome.status };
    }
    const siblings = compiledByMountPoint.get(outcome.instance.mountPoint)!;
    const entry = mounts.entries[outcome.instance.key]!;
    if (entry.kind === "shared-schema" || siblings.length === 1) return { ...base, status: "compiled" };
    return {
      ...base,
      status: "unavailable",
      reason: `inline mount point '${outcome.instance.key}' has ${siblings.length} instances; the synchronous provider serves one schema per mount point`,
    };
  });

  const provider: MountedSchemaProvider = {
    resolveMountedSchema(mountPoint) {
      if (serve.has(mountPoint)) return serve.get(mountPoint);
      // Not prepared here (a nested mount point discovered by the jail
      // recursion, or an inline multi-instance mount point): answer a thenable
      // so the synchronous validator maps it to pending.schema-mount-unavailable.
      return Promise.resolve(undefined);
    },
  };

  return { provider, report };
}
