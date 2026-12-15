import { YangModule, YangStatement } from "./ast.js";
import {
  childOf,
  childrenOf,
  parseYang,
  YangParseInterruptedError,
} from "./parser.js";

/** A root of the resolution: either a parsed module/submodule or its source text (loaded via the host's loader).
 * @public
 */
export type YangDocument = YangModule | string;

/**
 * The host controls where sources come from (bundled text, IndexedDB, fetch, etc.).
 * @public
 */
export interface YangModuleLoader {
  /** Load a module by name (revision optional); undefined = not found. */
  loadModule(
    name: string,
    revision?: string,
  ): Promise<YangDocument | readonly YangDocument[] | undefined>;
  /** Load a submodule by name (revision optional); undefined = not found. */
  loadSubmodule?(
    name: string,
    revision?: string,
  ): Promise<YangDocument | readonly YangDocument[] | undefined>;
}

/** A non-fatal resolution finding: machine-readable code, human message, declaring module and source location.
 * @public
 */
export interface ModuleSetDiagnostic {
  /** Machine-readable resolution finding code. */
  code:
    | "missing-module"
    | "missing-submodule"
    | "ambiguous-revision"
    | "duplicate-revision"
    | "invalid-document"
    | "unexpected-document"
    | "missing-revision"
    | "include-cycle"
    | "import-cycle"
    | "invalid-belongs-to"
    | "cancelled"
    | "budget-exceeded";
  /** Human-readable finding message. */
  message: string;
  /** Module the finding was lifted from. */
  sourceModule: string;
  /** Source location of the finding. */
  sourceLocation: YangStatement["location"];
}

/**
 * Resource budget for untrusted module sets (Stage 6 browser readiness):
 * once any limit is reached, further loads are refused and a single
 * `budget-exceeded`/`cancelled` diagnostic is recorded.
 */
/**
 * Documented safe-default budget for untrusted module sets: an application can
 * pass it verbatim to `resolveModuleSet` (and pair it with
 * `UNTRUSTED_SCHEMA_NODE_BUDGET` for `compileYangModules`) instead of inventing
 * its own values. Sized for interactive browser use: at most 64 loaded
 * modules/submodules, an import depth of 8, four million source characters and
 * ten seconds of wall clock.
 */
export const UNTRUSTED_MODULE_BUDGET: {
  maxModules: number;
  maxSubmodules: number;
  maxDepth: number;
  maxSourceCharacters: number;
  deadlineMs: number;
} = {
  maxModules: 64,
  maxSubmodules: 64,
  maxDepth: 8,
  maxSourceCharacters: 4_000_000,
  deadlineMs: 10_000,
};

/** Documented `compileYangModules` `budget.maxSchemaNodes` value for untrusted modules. */
export const UNTRUSTED_SCHEMA_NODE_BUDGET = 30_000;

/**
 * Resource budget for `resolveModuleSet`: module counts, chain depth
 * and a source-character ceiling.
 * @public
 */
export interface ModuleSetBudget {
  /**
   * Maximum number of modules fetched through the loader. Roots arrive
   * pre-parsed from the caller and do not count against this limit.
   */
  maxModules?: number;
  /** Maximum number of submodules fetched through the loader. */
  maxSubmodules?: number;
  /** Maximum import/include chain depth below the roots. */
  maxDepth?: number;
  /**
   * Total characters of text documents handed over by the loader. Payloads
   * supplied as parsed ASTs cannot be measured before parsing and are not counted.
   */
  maxSourceCharacters?: number;
  /** Wall-clock budget in milliseconds over the whole resolution.
   * @public
   */
  deadlineMs?: number;
}

/** Host-owned constraints for {@link resolveModuleSet} — a resource budget and a cancellation signal.
 * @public
 */
export interface ModuleSetConstraints {
  /** Resource budget for `resolveModuleSet` (module counts, chain depth, source-character ceiling, wall clock). */
  budget?: ModuleSetBudget;
  /** Host-owned cancellation (AbortController.signal in the browser).
   * @public
   */
  signal?: AbortSignal;
}

/** The resolved closure: roots, modules, submodules and diagnostics — the input to {@link compileYangModules}.
 * @public
 */
export interface YangModuleSet {
  /** Pre-parsed root modules (arrive from the caller; do not count against the loader budget). */
  roots: readonly YangModule[];
  /** Resolved primary modules (closure, deduplicated). */
  modules: readonly YangModule[];
  /** Resolved submodules (closure, deduplicated). */
  submodules: readonly YangModule[];
  /** Non-fatal resolution findings (missing modules, cycles, budget trips). */
  diagnostics: readonly ModuleSetDiagnostic[];
}

const revisionOf = (document: YangModule): string | undefined =>
  childOf(document, "revision")?.argument;
const sourceStatements = (
  module: YangModule,
  submodules: readonly YangModule[],
): YangStatement[] => [module, ...submodules];

function parseDocument(
  document: YangDocument,
  constraints: ModuleSetConstraints = {},
): YangModule {
  if (typeof document !== "string") {
    return document;
  }
  return parseYang(document, {
    ...(constraints.signal ? { signal: constraints.signal } : {}),
    ...(constraints.budget?.deadlineMs !== undefined
      ? { deadlineMs: constraints.budget.deadlineMs }
      : {}),
  });
}

function normalizedDocuments(
  result: YangDocument | readonly YangDocument[] | undefined,
): readonly YangDocument[] {
  if (result === undefined) {
    return [];
  }
  return Array.isArray(result) ? result : [result as YangDocument];
}

function parseCandidate(
  candidate: YangDocument,
  kind: "module" | "submodule",
  expectedName: string,
  owner: YangModule,
  statement: YangStatement,
  constraints: ModuleSetConstraints,
  diagnostics: ModuleSetDiagnostic[],
): YangModule | undefined {
  try {
    return parseDocument(candidate, constraints);
  } catch (error) {
    if (error instanceof YangParseInterruptedError) {
      // A cooperative budget fired mid-parse: report the interruption, not a
      // syntax error, then rethrow so the caller refuses further loads.
      diagnostics.push({
        code: error.reason === "cancelled" ? "cancelled" : "budget-exceeded",
        message: `${kind} '${expectedName}' was not parsed: ${error.message}`,
        sourceModule: owner.argument,
        sourceLocation: statement.location,
      });
      throw error;
    }
    diagnostics.push({
      code: "invalid-document",
      message: `Could not parse ${kind} '${expectedName}': ${String(error)}`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    });
    return undefined;
  }
}

function revisionVerdict(
  matching: YangModule[],
  pinnedRevision: string | undefined,
  kind: "module" | "submodule",
  expectedName: string,
  owner: YangModule,
  statement: YangStatement,
  diagnostics: ModuleSetDiagnostic[],
): YangModule | undefined {
  const eligible = matching.filter(
    (item) => !pinnedRevision || revisionOf(item) === pinnedRevision,
  );
  if (pinnedRevision && eligible.length === 0) {
    diagnostics.push({
      code: "missing-revision",
      message: `${kind} '${expectedName}' has no revision '${pinnedRevision}'`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    });
    return undefined;
  }
  if (eligible.length === 0) {
    return undefined;
  }
  const revisions = eligible
    .map((item) => revisionOf(item) ?? "")
    .sort()
    .reverse();
  const latest = revisions[0]!;
  const sameRevision = eligible.filter(
    (item) => (revisionOf(item) ?? "") === latest,
  );
  if (sameRevision.length > 1) {
    diagnostics.push({
      code: "ambiguous-revision",
      message: `${kind} '${expectedName}' has multiple sources for revision '${latest || "(unrevisioned)"}'`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    });
    return undefined;
  }
  return sameRevision[0];
}

function selectDocument(
  candidates: readonly YangDocument[],
  expectedName: string,
  kind: "module" | "submodule",
  pinnedRevision: string | undefined,
  owner: YangModule,
  statement: YangStatement,
  diagnostics: ModuleSetDiagnostic[],
  constraints: ModuleSetConstraints = {},
): YangModule | undefined {
  const parsed: YangModule[] = [];
  for (const candidate of candidates) {
    const item = parseCandidate(
      candidate,
      kind,
      expectedName,
      owner,
      statement,
      constraints,
      diagnostics,
    );
    if (item) {
      parsed.push(item);
    }
  }
  const matching = parsed.filter(
    (item) => item.keyword === kind && item.argument === expectedName,
  );
  if (matching.length !== parsed.length) {
    diagnostics.push({
      code: "unexpected-document",
      message: `Loader returned a document other than ${kind} '${expectedName}'`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    });
  }
  return revisionVerdict(
    matching,
    pinnedRevision,
    kind,
    expectedName,
    owner,
    statement,
    diagnostics,
  );
}

function wallClockViolation(
  kind: "module" | "submodule",
  name: string,
  owner: YangModule,
  statement: YangStatement,
  budget: ModuleSetBudget,
  startedAt: number,
  signal: AbortSignal | undefined,
): ModuleSetDiagnostic | undefined {
  if (signal?.aborted) {
    return {
      code: "cancelled",
      message: `Resolution was cancelled while loading ${kind} '${name}'`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    };
  }
  const { deadlineMs } = budget;
  if (deadlineMs !== undefined && Date.now() - startedAt > deadlineMs) {
    return {
      code: "budget-exceeded",
      message: `Resolution exceeded the ${deadlineMs} ms deadline while loading ${kind} '${name}'`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    };
  }
  return undefined;
}

function countViolation(
  kind: "module" | "submodule",
  name: string,
  owner: YangModule,
  statement: YangStatement,
  budget: ModuleSetBudget,
  moduleLoads: ReadonlyMap<string, unknown>,
  submodules: ReadonlyMap<string, unknown>,
): ModuleSetDiagnostic | undefined {
  if (
    kind === "module" &&
    budget.maxModules !== undefined &&
    moduleLoads.size + submodules.size >= budget.maxModules
  ) {
    return {
      code: "budget-exceeded",
      message: `Module budget ${budget.maxModules} reached while loading '${name}'`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    };
  }
  if (
    kind === "submodule" &&
    budget.maxSubmodules !== undefined &&
    submodules.size >= budget.maxSubmodules
  ) {
    return {
      code: "budget-exceeded",
      message: `Submodule budget ${budget.maxSubmodules} reached while loading '${name}'`,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    };
  }
  return undefined;
}

function sourceCharactersOf(
  document: YangDocument | readonly YangDocument[] | undefined,
): number {
  let characters = 0;
  for (const item of normalizedDocuments(document)) {
    if (typeof item === "string") {
      characters += item.length;
    }
  }
  return characters;
}

function sourceBudgetVerdict(
  sourceCharacters: number,
  budget: ModuleSetBudget,
  roots: readonly YangModule[],
  violationReported: boolean,
): ModuleSetDiagnostic | undefined {
  const { maxSourceCharacters } = budget;
  if (
    maxSourceCharacters === undefined ||
    sourceCharacters <= maxSourceCharacters ||
    violationReported
  ) {
    return undefined;
  }
  return {
    code: "budget-exceeded",
    message: `Source budget ${maxSourceCharacters} characters exceeded (${sourceCharacters} loaded)`,
    sourceModule: (roots[0] ?? { argument: "" }).argument,
    sourceLocation: roots[0]?.location ?? { offset: 0, line: 1, column: 1 },
  };
}

async function processRoots(
  roots: readonly YangModule[],
  processModule: (
    module: YangModule,
    stack: readonly string[],
  ) => Promise<void>,
  diagnostics: ModuleSetDiagnostic[],
): Promise<void> {
  for (const root of roots) {
    if (root.keyword !== "module") {
      diagnostics.push({
        code: "unexpected-document",
        message: `Entry root '${root.argument}' is a submodule, not a module`,
        sourceModule: root.argument,
        sourceLocation: root.location,
      });
      continue;
    }
    await processModule(root, []);
  }
}

function finalDeadlineDiagnostic(
  violationReported: boolean,
  budget: ModuleSetBudget,
  startedAt: number,
  roots: readonly YangModule[],
): ModuleSetDiagnostic | undefined {
  if (
    violationReported ||
    budget.deadlineMs === undefined ||
    Date.now() - startedAt <= budget.deadlineMs
  ) {
    return undefined;
  }
  return {
    code: "budget-exceeded",
    message: `Resolution exceeded the ${budget.deadlineMs} ms deadline`,
    sourceModule: (roots[0] ?? { argument: "" }).argument,
    sourceLocation: roots[0]?.location ?? { offset: 0, line: 1, column: 1 },
  };
}

/** Resolve a transitive module and submodule closure without depending on browser transport APIs.
 * @remarks
 * Resolves the transitive closure of `roots`: every module referenced by a root is loaded through `loader` until no new module appears. Enforces the node budget via `constraints.budget`.
 *
 * @param roots - The root modules whose closure is resolved.
 * @param loader - Async loader that fetches a module by name.
 * @param constraints - Resource budget and cancellation signal.
 * @returns The resolved module set (roots, modules, submodules, diagnostics).
 *
 * @example
 * ```ts
 * const set = await resolveModuleSet([module], async (name) => loadYang(name));
 * ```
 *
 * @public
 */
export async function resolveModuleSet(
  roots: readonly YangModule[],
  loader: YangModuleLoader,
  constraints: ModuleSetConstraints = {},
): Promise<YangModuleSet> {
  const budget = constraints.budget ?? {};
  const startedAt = Date.now();
  let sourceCharacters = 0;
  let violationReported = false;
  const diagnostics: ModuleSetDiagnostic[] = [];

  /** Decide whether another load may run: refuses all loads after the first violation. */
  const guard = (
    kind: "module" | "submodule",
    name: string,
    owner: YangModule,
    statement: YangStatement,
  ): boolean => {
    if (violationReported) {
      return false;
    }
    const diagnostic =
      wallClockViolation(
        kind,
        name,
        owner,
        statement,
        budget,
        startedAt,
        constraints.signal,
      ) ??
      countViolation(
        kind,
        name,
        owner,
        statement,
        budget,
        moduleLoads,
        submodules,
      );
    if (diagnostic) {
      violationReported = true;
      diagnostics.push(diagnostic);
      return false;
    }
    return true;
  };
  const trackSource = (
    document: YangDocument | readonly YangDocument[] | undefined,
  ): void => {
    sourceCharacters += sourceCharactersOf(document);
    const diagnostic = sourceBudgetVerdict(
      sourceCharacters,
      budget,
      roots,
      violationReported,
    );
    if (diagnostic) {
      violationReported = true;
      diagnostics.push(diagnostic);
    }
  };

  const modules = new Map<string, YangModule>();
  const submodules = new Map<string, YangModule>();
  const moduleLoads = new Map<string, Promise<YangModule | undefined>>();
  const submoduleLoads = new Map<string, Promise<YangModule | undefined>>();

  const moduleKey = (module: YangModule) =>
    `${module.argument}@${revisionOf(module) ?? ""}`;
  const report = (
    code: ModuleSetDiagnostic["code"],
    message: string,
    owner: YangModule,
    statement: YangStatement,
  ) =>
    diagnostics.push({
      code,
      message,
      sourceModule: owner.argument,
      sourceLocation: statement.location,
    });

  /** One budget-exceeded violation switches the resolver into refusing mode. */
  const reportBudget = (
    message: string,
    owner: YangModule,
    statement: YangStatement,
  ): void => {
    if (violationReported) {
      return;
    }
    violationReported = true;
    report("budget-exceeded", message, owner, statement);
  };
  const depthExceeded = (depth: number): boolean =>
    budget.maxDepth !== undefined && depth > budget.maxDepth;

  function refuseAfterLoad(
    kind: "module" | "submodule",
    name: string,
    owner: YangModule,
    statement: YangStatement,
  ): boolean {
    if (
      budget.deadlineMs === undefined ||
      violationReported ||
      Date.now() - startedAt < budget.deadlineMs
    ) {
      return false;
    }
    reportBudget(
      `Resolution exceeded the ${budget.deadlineMs} ms deadline while loading ${kind} '${name}'`,
      owner,
      statement,
    );
    return true;
  }

  function selectAndReport(
    result: YangDocument | readonly YangDocument[] | undefined,
    name: string,
    kind: "module" | "submodule",
    pinned: string | undefined,
    owner: YangModule,
    statement: YangStatement,
  ): YangModule | undefined {
    try {
      return selectDocument(
        normalizedDocuments(result),
        name,
        kind,
        pinned,
        owner,
        statement,
        diagnostics,
        constraints,
      );
    } catch (error) {
      if (error instanceof YangParseInterruptedError) {
        violationReported = true;
        return undefined;
      }
      throw error;
    }
  }

  function belongsToVerdict(
    selected: YangModule | undefined,
    owner: YangModule,
    name: string,
    statement: YangStatement,
  ): boolean {
    if (
      selected &&
      childOf(selected, "belongs-to")?.argument !== owner.argument
    ) {
      report(
        "invalid-belongs-to",
        `Submodule '${name}' does not belong to module '${owner.argument}'`,
        owner,
        statement,
      );
      return false;
    }
    return true;
  }

  const loadModule = (
    name: string,
    pinned: string | undefined,
    owner: YangModule,
    statement: YangStatement,
  ): Promise<YangModule | undefined> => {
    const queryKey = `${name}@${pinned ?? "*"}`;
    const existing = moduleLoads.get(queryKey);
    if (existing) {
      return existing;
    }
    const task = (async () => {
      if (!guard("module", name, owner, statement)) {
        return undefined;
      }
      let result: YangDocument | readonly YangDocument[] | undefined;
      try {
        result = await loader.loadModule(name, pinned);
      } catch (error) {
        report(
          "invalid-document",
          `Failed loading module '${name}': ${String(error)}`,
          owner,
          statement,
        );
        return undefined;
      }
      trackSource(result);
      // A load that overspends the wall-clock budget must not hand a large
      // document to the (uninterruptible) parser: refuse before parsing.
      if (refuseAfterLoad("module", name, owner, statement)) {
        return undefined;
      }
      const selected = selectAndReport(
        result,
        name,
        "module",
        pinned,
        owner,
        statement,
      );
      if (!selected) {
        if (result === undefined || normalizedDocuments(result).length === 0) {
          report(
            "missing-module",
            `Module '${name}' was not found`,
            owner,
            statement,
          );
        }
        return undefined;
      }
      return selected;
    })();
    moduleLoads.set(queryKey, task);
    return task;
  };

  const loadSubmodule = (
    name: string,
    pinned: string | undefined,
    owner: YangModule,
    statement: YangStatement,
  ): Promise<YangModule | undefined> => {
    const queryKey = `${name}@${pinned ?? "*"}`;
    const existing = submoduleLoads.get(queryKey);
    if (existing) {
      return existing;
    }
    const task = (async () => {
      if (!guard("submodule", name, owner, statement)) {
        return undefined;
      }
      if (!loader.loadSubmodule) {
        report(
          "missing-submodule",
          `No submodule loader is configured for '${name}'`,
          owner,
          statement,
        );
        return undefined;
      }
      let result: YangDocument | readonly YangDocument[] | undefined;
      try {
        result = await loader.loadSubmodule(name, pinned);
      } catch (error) {
        report(
          "invalid-document",
          `Failed loading submodule '${name}': ${String(error)}`,
          owner,
          statement,
        );
        return undefined;
      }
      trackSource(result);
      if (refuseAfterLoad("submodule", name, owner, statement)) {
        return undefined;
      }
      const selected = selectAndReport(
        result,
        name,
        "submodule",
        pinned,
        owner,
        statement,
      );
      if (
        !selected &&
        (result === undefined || normalizedDocuments(result).length === 0)
      ) {
        report(
          "missing-submodule",
          `Submodule '${name}' was not found`,
          owner,
          statement,
        );
      }
      if (!belongsToVerdict(selected, owner, name, statement)) {
        return undefined;
      }
      return selected;
    })();
    submoduleLoads.set(queryKey, task);
    return task;
  };

  const expandSubmodules = async (
    owner: YangModule,
    current: YangModule,
    stack: readonly string[],
  ): Promise<YangModule[]> => {
    const included: YangModule[] = [];
    for (const include of childrenOf(current, "include")) {
      const name = include.argument ?? "";
      if (stack.includes(name)) {
        report(
          "include-cycle",
          `Submodule include cycle: ${[...stack, name].join(" -> ")}`,
          owner,
          include,
        );
        continue;
      }
      // Include depth: the direct includes of a root sit at depth 1
      // (RFC 7950 section 5.1.2 chains count below the root module).
      if (depthExceeded(stack.length + 1)) {
        reportBudget(
          `Submodule include chain depth ${stack.length + 1} exceeds maxDepth ${budget.maxDepth} while resolving '${name}'`,
          owner,
          include,
        );
        continue;
      }
      const revision = childOf(include, "revision-date")?.argument;
      const submodule = await loadSubmodule(name, revision, owner, include);
      if (!submodule) {
        continue;
      }
      const key = `${submodule.argument}@${revisionOf(submodule) ?? ""}`;
      if (!submodules.has(key)) {
        submodules.set(key, submodule);
      }
      included.push(
        submodule,
        ...(await expandSubmodules(owner, submodule, [...stack, name])),
      );
    }
    return included;
  };

  function importVerdict(
    name: string,
    revision: string | undefined,
    key: string,
    module: YangModule,
    stack: readonly string[],
    imported: YangStatement,
  ): boolean {
    if (
      name === module.argument ||
      stack.some((active) => active.startsWith(`${name}@`))
    ) {
      report(
        "import-cycle",
        `Module import cycle: ${[...stack, key, `${name}@${revision ?? ""}`].join(" -> ")}`,
        module,
        imported,
      );
      return false;
    }
    // Import depth: a root's direct imports sit at depth 1.
    if (depthExceeded(stack.length + 1)) {
      reportBudget(
        `Import chain depth ${stack.length + 1} exceeds maxDepth ${budget.maxDepth} while resolving '${name}'`,
        module,
        imported,
      );
      return false;
    }
    return true;
  }

  function dependencyVerdict(
    dependencyKey: string,
    stack: readonly string[],
    module: YangModule,
    imported: YangStatement,
  ): boolean {
    if (stack.includes(dependencyKey)) {
      report(
        "import-cycle",
        `Module import cycle: ${[...stack, dependencyKey].join(" -> ")}`,
        module,
        imported,
      );
      return false;
    }
    return true;
  }

  const processed = new Set<string>();
  const processModule = async (
    module: YangModule,
    stack: readonly string[],
  ): Promise<void> => {
    const key = moduleKey(module);
    modules.set(key, module);
    if (processed.has(key)) {
      return;
    }
    processed.add(key);
    const included = await expandSubmodules(module, module, []);
    for (const source of sourceStatements(module, included)) {
      for (const imported of childrenOf(source, "import")) {
        const name = imported.argument ?? "";
        const revision = childOf(imported, "revision-date")?.argument;
        if (!importVerdict(name, revision, key, module, stack, imported)) {
          continue;
        }
        const dependency = await loadModule(name, revision, module, imported);
        if (!dependency) {
          continue;
        }
        const dependencyKey = moduleKey(dependency);
        if (!dependencyVerdict(dependencyKey, stack, module, imported)) {
          continue;
        }
        await processModule(dependency, [...stack, key]);
      }
    }
  };

  await processRoots(roots, processModule, diagnostics);
  // RFC 7950 section 5.6.5: a server may keep several revisions of one module
  // as long as only one is implemented, but this engine binds every reference
  // by module name, so a closure holding two revisions of the same name is
  // ambiguous — report it once at the module-set level instead of letting the
  // compiler flood the diagnostics with per-node `duplicate-node` messages.
  const revisionConflicts = (
    nodes: readonly YangModule[],
    kind: "module" | "submodule",
  ): void => {
    const byName = new Map<string, YangModule[]>();
    for (const document of nodes) {
      const bucket = byName.get(document.argument ?? "");
      if (bucket) {
        bucket.push(document);
      } else {
        byName.set(document.argument ?? "", [document]);
      }
    }
    for (const [name, documents] of byName) {
      const revisions = [
        ...new Set(documents.map((document) => revisionOf(document) ?? "")),
      ].sort();
      if (revisions.length <= 1) {
        continue;
      }
      diagnostics.push({
        code: "duplicate-revision",
        message: `${kind === "module" ? "Module" : "Submodule"} '${name}' is present with several revisions (${revisions.join(", ")}); the imports must agree on one revision (RFC 7950 section 5.6.5)`,
        sourceModule: name,
        sourceLocation: documents[0]!.location,
      });
    }
  };
  revisionConflicts([...modules.values()], "module");
  revisionConflicts([...submodules.values()], "submodule");
  const deadlineDiagnostic = finalDeadlineDiagnostic(
    violationReported,
    budget,
    startedAt,
    roots,
  );
  if (deadlineDiagnostic) {
    violationReported = true;
    diagnostics.push(deadlineDiagnostic);
  }
  return {
    roots: [...roots].filter((module) => module.keyword === "module"),
    modules: [...modules.values()].sort(
      (a, b) =>
        a.argument.localeCompare(b.argument) ||
        (revisionOf(a) ?? "").localeCompare(revisionOf(b) ?? ""),
    ),
    submodules: [...submodules.values()].sort(
      (a, b) =>
        a.argument.localeCompare(b.argument) ||
        (revisionOf(a) ?? "").localeCompare(revisionOf(b) ?? ""),
    ),
    diagnostics,
  };
}
