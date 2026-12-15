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
 * Concurrency, budgets and cancellation (2.9.6): one `AbortSignal` threads
 * through the whole preparation — /schema-mounts, every library probe and
 * every schema fetch — and a pre-aborted or mid-preparation-aborted signal
 * rejects the preparation promptly (cancellation wins over every verdict).
 * Retries come from the client's own rules (idempotent GETs, configured at
 * client creation); module-source fetches are plain GETs and carry no retry.
 * A shared-schema library is read once per mount point (all instances MUST
 * carry the same content-id — RFC 8528 §3.3), not once per instance; if the
 * anchored read fails, the preparation falls back to per-instance reads.
 * `maxInstances` bounds the number of YANG Library reads performed — void and
 * path-less instances perform no read and never consume it; instances beyond
 * the budget are reported unavailable with the budget named, never served.
 *
 * Provider granularity is one answer per mount-point node — the engine caches
 * per node too. A shared-schema mount serves every instance (one schema per
 * content-id); an inline mount serves only a single-instance mount point:
 * several instances may carry different schemas, so those answer unavailable.
 */
import {
  readSchemaMounts,
  type SchemaMountEntry,
  type SchemaMountsResult,
} from "./schema-mounts.js";
import {
  discoverMountPointInstances,
  type DiscoveredMountInstance,
} from "./mount-instances.js";
import {
  readMountedYangLibrary,
  type MountedYangLibrary,
} from "./mount-library.js";
import {
  compileMountedSchema,
  createMountedSchemaCache,
  type MountedSchemaCache,
} from "./mounted-schema.js";
import {
  nodeToRestconfDatastorePath,
  type RestconfDatastore,
} from "./paths.js";
import type { RestconfClient } from "./client.js";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../yang/compiler.js";
import type {
  MountedSchemaProvider,
  MountedSchemaResult,
} from "../validation/validate-instance.js";

/** What the jail did with one discovered mount-point instance: compiled, void (nothing to serve), or unavailable (honest reason).
 * @public
 */
export type PreparedInstanceStatus = "compiled" | "void" | "unavailable";

/** One discovered mount-point instance and what the jail will do with it.
 * @public
 */
export interface PreparedMountInstance {
  /** `module:label` — the /schema-mounts entry key. */
  key: string;
  /** The compiled mount-point node. */
  mountPoint: CompiledSchemaNode;
  /** What the jail will do with this instance. */
  status: PreparedInstanceStatus;
  /** Why the instance is not compiled (absent for compiled).
   * @public
   */
  reason?: string;
}

/** The synchronous provider plus the per-instance report — the result of {@link prepareSchemaMounts}.
 * @public
 */
export interface PreparedSchemaMounts {
  /** Synchronous provider for `validateDataTree`'s `mounts` option. */
  provider: MountedSchemaProvider;
  /** Per-instance verdicts, in discovery order.
   * @public
   */
  report: readonly PreparedMountInstance[];
}

/** Options for {@link prepareSchemaMounts} — client, parent schema, operational document, optional NMDA datastore and signal.
 * @public
 */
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
  /** One abort signal for the whole preparation; rejects promptly when aborted. */
  signal?: AbortSignal;
  /** Maximum number of YANG Library reads performed; void and path-less instances never consume it. */
  maxInstances?: number;
}

interface Outcome {
  instance: DiscoveredMountInstance;
  status: PreparedInstanceStatus;
  reason?: string;
  result?: MountedSchemaResult;
}

interface PreparationContext {
  options: PrepareSchemaMountsOptions;
  cache: MountedSchemaCache;
  namespaces: Readonly<Record<string, string>>;
  /** One YANG Library read per shared-schema mount point; absent = not yet read. */
  anchorByMountPoint: Map<CompiledSchemaNode, MountedYangLibrary>;
  /** YANG Library reads performed so far (the budget counts these). */
  reads: number;
}

/** The budget stopped a read before it happened — distinct from a library that is absent. */
class BudgetExceededError extends Error {}

/** A library probe failed — the reason travels on the outcome, not here.
 * @public
 */
class LibraryReadError extends Error {}

function checkOptions(options: PrepareSchemaMountsOptions): void {
  if (options.signal?.aborted) {
    throw (
      options.signal.reason ??
      new DOMException("The preparation was aborted.", "AbortError")
    );
  }
  if (
    options.maxInstances !== undefined &&
    (!Number.isInteger(options.maxInstances) || options.maxInstances < 1)
  ) {
    throw new Error("maxInstances must be a positive integer");
  }
}

function anchoredLibrary(
  context: PreparationContext,
  mountPoint: CompiledSchemaNode,
  entry: SchemaMountEntry,
): MountedYangLibrary | undefined {
  if (entry.kind !== "shared-schema") {
    return undefined;
  }
  return context.anchorByMountPoint.get(mountPoint);
}

function budgetCheck(context: PreparationContext): void {
  const { options } = context;
  if (
    options.maxInstances !== undefined &&
    context.reads >= options.maxInstances
  ) {
    throw new BudgetExceededError();
  }
}

async function readLibraryRequest(
  path: NonNullable<DiscoveredMountInstance["path"]>,
  context: PreparationContext,
): Promise<MountedYangLibrary | undefined> {
  const { options } = context;
  try {
    return await readMountedYangLibrary(options.client, path, {
      ...(options.libraryResource
        ? { libraryResource: options.libraryResource }
        : {}),
      ...(options.datastore ? { datastore: options.datastore } : {}),
      ...(options.signal ? { signal: options.signal } : {}),
    });
  } catch (error) {
    // The reason travels on the outcome, not here — rethrow as a tagged error.
    throw new LibraryReadError(String(error));
  }
}

async function readLibrary(
  path: NonNullable<DiscoveredMountInstance["path"]>,
  entry: SchemaMountEntry,
  mountPoint: CompiledSchemaNode,
  context: PreparationContext,
): Promise<MountedYangLibrary | undefined> {
  const anchored = anchoredLibrary(context, mountPoint, entry);
  if (anchored) {
    return anchored;
  }
  budgetCheck(context);
  const library = await readLibraryRequest(path, context);
  context.reads++;
  if (library && entry.kind === "shared-schema") {
    context.anchorByMountPoint.set(mountPoint, library);
  }
  return library;
}

function voidOutcome(instance: DiscoveredMountInstance): Outcome {
  return {
    instance,
    status: "void",
    reason: `no /schema-mounts entry for '${instance.key}'`,
  };
}

function unavailableOutcome(
  instance: DiscoveredMountInstance,
  reason: string,
): Outcome {
  return { instance, status: "unavailable", reason };
}

async function readOutcome(
  instance: DiscoveredMountInstance,
  entry: SchemaMountEntry,
  context: PreparationContext,
): Promise<MountedYangLibrary | Outcome> {
  try {
    const library = await readLibrary(
      instance.path!,
      entry,
      instance.mountPoint,
      context,
    );
    if (!library) {
      return unavailableOutcome(
        instance,
        `instance '${instance.key}' carries no YANG Library data`,
      );
    }
    return library;
  } catch (error) {
    if (error instanceof BudgetExceededError) {
      return unavailableOutcome(
        instance,
        `instance budget (${context.options.maxInstances}) exceeded; not read`,
      );
    }
    if (error instanceof LibraryReadError) {
      return unavailableOutcome(instance, error.message);
    }
    throw error;
  }
}

async function compilationOutcome(
  library: MountedYangLibrary,
  entry: SchemaMountEntry,
  instance: DiscoveredMountInstance,
  context: PreparationContext,
): Promise<MountedSchemaResult | Outcome> {
  const compilation = await compileMountedSchema(library.inventory, {
    baseUrl: context.options.baseUrl,
    kind: entry.kind,
    ...(library.id ? { id: library.id } : {}),
    instancePath: instance.path!,
    cache: context.cache,
    ...(context.options.fetchImpl
      ? { fetchImpl: context.options.fetchImpl }
      : {}),
    ...(context.options.signal ? { signal: context.options.signal } : {}),
  });
  if (compilation.status === "unavailable") {
    return unavailableOutcome(instance, compilation.reason);
  }
  return { schema: compilation.schema };
}

function resultFor(
  entry: SchemaMountEntry,
  context: PreparationContext,
  base: MountedSchemaResult,
): MountedSchemaResult {
  const result: MountedSchemaResult = { ...base };
  if (entry.config !== undefined) {
    result.config = entry.config;
  }
  if (entry.kind === "shared-schema") {
    if (entry.parentReferences && entry.parentReferences.length > 0) {
      result.parentReferences = entry.parentReferences;
    }
    if (Object.keys(context.namespaces).length > 0) {
      result.parentReferenceNamespaces = context.namespaces;
    }
  }
  return result;
}

async function processInstance(
  instance: DiscoveredMountInstance,
  entry: SchemaMountEntry | undefined,
  context: PreparationContext,
): Promise<Outcome> {
  if (!entry) {
    return voidOutcome(instance);
  }
  if (!instance.path) {
    return unavailableOutcome(
      instance,
      instance.reason ??
        `list '${instance.mountPoint.path}' has no readable keys`,
    );
  }

  const read = await readOutcome(instance, entry, context);
  if (!("inventory" in read)) {
    return read;
  }
  const library = read;
  const compilation = await compilationOutcome(
    library,
    entry,
    instance,
    context,
  );
  if (!("schema" in compilation)) {
    return compilation;
  }
  const result = resultFor(entry, context, compilation);
  return { instance, status: "compiled", result };
}

function buildServeMap(
  outcomes: Outcome[],
  mounts: SchemaMountsResult,
  totalByMountPoint: Map<CompiledSchemaNode, number>,
): Map<CompiledSchemaNode, MountedSchemaResult | undefined> {
  const compiledByMountPoint = new Map<CompiledSchemaNode, Outcome[]>();
  for (const outcome of outcomes) {
    if (outcome.status !== "compiled") {
      continue;
    }
    const list = compiledByMountPoint.get(outcome.instance.mountPoint) ?? [];
    list.push(outcome);
    compiledByMountPoint.set(outcome.instance.mountPoint, list);
  }
  const serve = new Map<CompiledSchemaNode, MountedSchemaResult | undefined>();
  for (const outcome of outcomes) {
    if (outcome.status === "void") {
      serve.set(outcome.instance.mountPoint, undefined);
    }
  }
  for (const [mountPoint, list] of compiledByMountPoint) {
    const entry = mounts.entries[list[0]!.instance.key]!;
    const total = totalByMountPoint.get(mountPoint) ?? list.length;
    if (entry.kind === "shared-schema" || total === 1) {
      serve.set(mountPoint, list[0]!.result!);
    }
  }
  return serve;
}

function buildReport(
  outcomes: Outcome[],
  mounts: SchemaMountsResult,
  totalByMountPoint: Map<CompiledSchemaNode, number>,
): PreparedMountInstance[] {
  return outcomes.map((outcome) => {
    const base = {
      key: outcome.instance.key,
      mountPoint: outcome.instance.mountPoint,
    };
    if (outcome.status !== "compiled") {
      return outcome.reason
        ? { ...base, status: outcome.status, reason: outcome.reason }
        : { ...base, status: outcome.status };
    }
    const entry = mounts.entries[outcome.instance.key]!;
    const total = totalByMountPoint.get(outcome.instance.mountPoint) ?? 1;
    if (entry.kind === "shared-schema" || total === 1) {
      return { ...base, status: "compiled" };
    }
    return {
      ...base,
      status: "unavailable",
      reason: `inline mount point '${outcome.instance.key}' has ${total} instances; the synchronous provider serves one schema per mount point`,
    };
  });
}

/** Discover mount-point instances, compile their libraries and build a synchronous provider for `validateDataTree` — honest verdicts, never silent passes.
 * @param options - Client, parent schema, operational document, optional NMDA datastore and signal.
 * @returns The synchronous provider plus the per-instance report.
 *
 * @public
 */
export async function prepareSchemaMounts(
  options: PrepareSchemaMountsOptions,
): Promise<PreparedSchemaMounts> {
  checkOptions(options);

  const mountsPath = options.datastore
    ? `${nodeToRestconfDatastorePath(options.datastore, [])}/ietf-yang-schema-mount:schema-mounts`
    : undefined;
  const mounts = await readSchemaMounts(options.client, {
    ...(mountsPath ? { path: mountsPath } : {}),
    ...(options.signal ? { signal: options.signal } : {}),
  });
  const instances = discoverMountPointInstances(
    options.schema,
    options.document,
  );
  const cache = options.cache ?? createMountedSchemaCache();

  // The inline refusal counts EVERY instance of the mount point — a
  // budget-cut or failed instance makes the mount point unsafe to serve.
  const totalByMountPoint = new Map<CompiledSchemaNode, number>();
  for (const instance of instances) {
    totalByMountPoint.set(
      instance.mountPoint,
      (totalByMountPoint.get(instance.mountPoint) ?? 0) + 1,
    );
  }

  const context: PreparationContext = {
    options,
    cache,
    namespaces: mounts.namespaces,
    anchorByMountPoint: new Map(),
    reads: 0,
  };

  const outcomes: Outcome[] = [];
  for (const instance of instances) {
    outcomes.push(
      await processInstance(instance, mounts.entries[instance.key], context),
    );
  }

  const serve = buildServeMap(outcomes, mounts, totalByMountPoint);
  const report = buildReport(outcomes, mounts, totalByMountPoint);

  const provider: MountedSchemaProvider = {
    resolveMountedSchema(mountPoint) {
      if (serve.has(mountPoint)) {
        return serve.get(mountPoint);
      }
      // Not prepared here (a nested mount point discovered by the jail
      // recursion, or an inline multi-instance mount point): answer a thenable
      // so the synchronous validator maps it to pending.schema-mount-unavailable.
      return Promise.resolve(undefined);
    },
  };

  return { provider, report };
}
