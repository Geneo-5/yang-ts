#!/usr/bin/env node
/**
 * `yang-browser-engine` CLI — currently the `precompile` command of Roadmap
 * 8.1: compile YANG sources (with enabled features) at build time and write
 * the loadable artifacts to a directory the browser can serve:
 *
 *   yang-browser-engine precompile <sources.yang>... [--features a:f,b:g] [--out <dir>]
 *   yang-browser-engine check-export <out-dir> [--budget <bytes>] [--marker <text>] [--base-path <prefix>]
 *
 * `precompile` writes `yang-schema.json` (the versioned serialized schema),
 * `yang-modules/<name>@<revision>.yang` (module texts for the browser-side
 * fallback) and `yang-manifest.json` describing both. `check-export` audits a
 * static export: no server runtime artifacts, exactly one dynamically split
 * engine chunk within the raw-size budget, and no engine code in the
 * prerendered HTML or its initial chunks.
 */
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  auditStaticExport,
  DEFAULT_CHUNK_BUDGET_BYTES,
  type ExportAuditResult,
} from "./export-audit.js";
import { initNext, InitError, type InitNextResult } from "./init.js";
import { parseYang, childOf } from "../yang/parser.js";
import { resolveModuleSet } from "../yang/module-set.js";
import { compileYangModules } from "../yang/compiler.js";
import {
  serializeCompiledSchema,
  COMPILED_SCHEMA_FORMAT,
} from "../yang/serialization.js";
import type { YangModule } from "../yang/ast.js";

const USAGE = `usage: yang-browser-engine <command> ...

Commands:
  init next <dir> [--connect-src <origin>]...
    Generate a minimal but real static-export Next.js app: next.config.mjs
    through withYangEngine, a client-only console page, package.json scripts
    (precompile, check-export) and a CSP <meta> built from the generated
    origins (repeatable; default: same-origin only). Writes public/yang-config.json
    pinning the first origin when --connect-src is given.
  precompile <sources.yang>... [--features module:feature,...] [--out <dir>]
    Compile YANG module sources into the artifacts a browser loads directly:
      yang-schema.json    the versioned serialized CompiledYangSchema
      yang-modules/…      the module texts (for the runtime fallback loader)
      yang-manifest.json  module inventory: name, revision, namespace, file
  check-export <out-dir> [--budget <bytes>] [--marker <text>] [--base-path <prefix>] [--expected-chunks <n>]
    Audit a static export: reject server runtime artifacts, require exactly
    --expected-chunks (default 1) dynamically split engine chunks, each within
    the raw-size budget (default 260 KiB), and reject engine code in the
    prerendered HTML or its initial chunks. --marker overrides the engine-code
    fingerprint; --base-path strips a deployment prefix from initial-chunk srcs.

Exit codes: 0 ok, 1 usage or missing files, 2 domain errors (YANG/compile/audit).`;

interface PrecompileInvocation {
  command: "precompile";
  sources: string[];
  features: Set<string>;
  outDir: string;
}

interface CheckExportInvocation {
  command: "check-export";
  outDir: string;
  budgetBytes?: number | undefined;
  marker?: string | undefined;
  basePath?: string | undefined;
  expectedChunks?: number | undefined;
}

interface InitNextInvocation {
  command: "init";
  target: "next";
  dir: string;
  connectSrc: string[];
}

type Invocation =
  PrecompileInvocation | CheckExportInvocation | InitNextInvocation;

function die(message: string, code: 1 | 2): never {
  if (message) {
    process.stderr.write(`${message}\n`);
  }
  process.exit(code);
}

const revisionOf = (module: YangModule): string =>
  childOf(module, "revision")?.argument ?? "";

function parseInvocation(argv: readonly string[]): Invocation {
  if (argv.includes("--help")) {
    die(USAGE, 1);
  }
  const [command, ...rest] = argv;
  if (command === "check-export") {
    return parseCheckExport(rest);
  }
  if (command === "init") {
    return parseInit(rest);
  }
  if (command !== "precompile") {
    die(USAGE, 1);
  }
  const sources: string[] = [];
  let features = new Set<string>();
  let outDir = "public";
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]!;
    if (arg === "--features") {
      const value = rest[index + 1];
      if (value === undefined) {
        die(
          "usage: --features expects a comma-separated module:feature list",
          1,
        );
      }
      features = new Set(
        value
          .split(",")
          .map((entry) => entry.trim())
          .filter((entry) => entry.length > 0),
      );
      index += 1;
    } else if (arg === "--out") {
      const value = rest[index + 1];
      if (value === undefined) {
        die("usage: --out expects a directory", 1);
      }
      outDir = value;
      index += 1;
    } else if (arg.startsWith("--")) {
      die(USAGE, 1);
    } else {
      sources.push(arg);
    }
  }
  if (sources.length === 0) {
    die(USAGE, 1);
  }
  return { command: "precompile", sources, features, outDir };
}

function parseCheckExport(rest: readonly string[]): CheckExportInvocation {
  const positional: string[] = [];
  let budgetBytes: number | undefined;
  let marker: string | undefined;
  let basePath: string | undefined;
  let expectedChunks: number | undefined;
  for (let index = 0; index < rest.length; index += 1) {
    const arg = rest[index]!;
    if (arg === "--budget") {
      const value = rest[index + 1];
      if (value === undefined) {
        die("usage: --budget expects a byte count", 1);
      }
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        die("usage: --budget expects a positive integer byte count", 1);
      }
      budgetBytes = parsed;
      index += 1;
    } else if (arg === "--marker") {
      const value = rest[index + 1];
      if (value === undefined) {
        die("usage: --marker expects a text fingerprint", 1);
      }
      marker = value;
      index += 1;
    } else if (arg === "--base-path") {
      const value = rest[index + 1];
      if (value === undefined) {
        die("usage: --base-path expects a deployment prefix", 1);
      }
      basePath = value;
      index += 1;
    } else if (arg === "--expected-chunks") {
      const value = rest[index + 1];
      if (value === undefined) {
        die("usage: --expected-chunks expects a positive integer", 1);
      }
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed < 1) {
        die("usage: --expected-chunks expects a positive integer", 1);
      }
      expectedChunks = parsed;
      index += 1;
    } else if (arg.startsWith("--")) {
      die(USAGE, 1);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) {
    die(USAGE, 1);
  }
  return {
    command: "check-export",
    outDir: positional[0]!,
    ...(budgetBytes !== undefined ? { budgetBytes } : {}),
    ...(marker !== undefined ? { marker } : {}),
    ...(basePath !== undefined ? { basePath } : {}),
    ...(expectedChunks !== undefined ? { expectedChunks } : {}),
  };
}

function parseInit(rest: readonly string[]): InitNextInvocation {
  const [target, ...tail] = rest;
  if (target !== "next") {
    die(USAGE, 1);
  }
  const positional: string[] = [];
  const connectSrc: string[] = [];
  for (let index = 0; index < tail.length; index += 1) {
    const arg = tail[index]!;
    if (arg === "--connect-src") {
      const value = tail[index + 1];
      if (value === undefined) {
        die("usage: --connect-src expects an origin", 1);
      }
      connectSrc.push(value);
      index += 1;
    } else if (arg.startsWith("--")) {
      die(USAGE, 1);
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) {
    die(USAGE, 1);
  }
  return { command: "init", target: "next", dir: positional[0]!, connectSrc };
}

async function main(): Promise<void> {
  const invocation = parseInvocation(process.argv.slice(2));

  if (invocation.command === "init") {
    let result: InitNextResult;
    try {
      result = await initNext(invocation.dir, {
        connectSrc: invocation.connectSrc,
      });
    } catch (error) {
      if (error instanceof InitError) {
        die(error.message, 1);
      }
      throw error;
    }
    process.stdout.write(
      `initialized Next.js app in ${invocation.dir}: ${result.files.join(", ")}\nCSP: ${result.csp}\n`,
    );
    return;
  }

  if (invocation.command === "check-export") {
    try {
      await stat(invocation.outDir);
    } catch {
      die(`cannot read '${invocation.outDir}': not a directory`, 1);
    }
    let result: ExportAuditResult;
    try {
      result = await auditStaticExport(invocation.outDir, {
        ...(invocation.budgetBytes !== undefined
          ? { budgetBytes: invocation.budgetBytes }
          : {}),
        ...(invocation.marker !== undefined
          ? { marker: invocation.marker }
          : {}),
        ...(invocation.basePath !== undefined
          ? { basePath: invocation.basePath }
          : {}),
        ...(invocation.expectedChunks !== undefined
          ? { expectedChunks: invocation.expectedChunks }
          : {}),
      });
    } catch (error) {
      die((error as Error).message, 2);
    }
    const budget = invocation.budgetBytes ?? DEFAULT_CHUNK_BUDGET_BYTES;
    const sizes = result.engineChunks.map(
      (chunk) => `${(chunk.bytes / 1024).toFixed(1)} KiB`,
    );
    const line =
      result.engineChunks.length === 1
        ? `dynamic engine chunk ${sizes[0]} / ${(budget / 1024).toFixed(0)} KiB budget.`
        : `dynamic engine chunks ${sizes.join(" + ")} / ${(budget / 1024).toFixed(0)} KiB each budget.`;
    process.stdout.write(`Static export is server-free; ${line}\n`);
    return;
  }

  const texts: { file: string; text: string }[] = [];
  for (const file of invocation.sources) {
    try {
      texts.push({ file, text: await readFile(file, "utf8") });
    } catch (error) {
      die(
        `cannot read '${file}': ${String((error as NodeJS.ErrnoException).message ?? error)}`,
        1,
      );
    }
  }

  const parsed: YangModule[] = [];
  for (const { file, text } of texts) {
    try {
      parsed.push(parseYang(text));
    } catch (error) {
      die(`${file}: ${(error as Error).message}`, 2);
    }
  }

  const roots = parsed.filter((module) => module.keyword === "module");
  // Imports resolve against the given files first (a self-contained set),
  // falling back to no loader: a missing import is a set diagnostic.
  const newestOf = (
    kind: "module" | "submodule",
    name: string,
    pinned?: string,
  ): YangModule | undefined => {
    const candidates = parsed.filter(
      (entry) => entry.keyword === kind && entry.argument === name,
    );
    const pinnedMatch = pinned
      ? candidates.find((entry) => revisionOf(entry) === pinned)
      : undefined;
    if (pinnedMatch) {
      return pinnedMatch;
    }
    return candidates.sort((a, b) =>
      revisionOf(b).localeCompare(revisionOf(a)),
    )[0];
  };
  const set = await resolveModuleSet(roots, {
    async loadModule(name, pinned) {
      return newestOf("module", name, pinned);
    },
    async loadSubmodule(name, pinned) {
      return newestOf("submodule", name, pinned);
    },
  });
  for (const diagnostic of set.diagnostics) {
    const location = diagnostic.sourceLocation;
    process.stderr.write(
      `${diagnostic.sourceModule ?? diagnostic.code}: ${diagnostic.code}: ${diagnostic.message} (${location.line}:${location.column})\n`,
    );
  }
  if (set.diagnostics.length > 0) {
    die("", 2);
  }

  const schema = compileYangModules(set, {
    ...(invocation.features.size > 0
      ? { enabledFeatures: invocation.features }
      : {}),
  });
  if (schema.diagnostics.length > 0) {
    for (const diagnostic of schema.diagnostics) {
      const location = diagnostic.source.location;
      process.stderr.write(
        `${diagnostic.module}: ${diagnostic.code}: ${diagnostic.message} (${location.line}:${location.column})\n`,
      );
    }
    die("", 2);
  }
  if (schema.roots.length === 0) {
    die("no data trees compiled from the given sources", 2);
  }

  const payload = serializeCompiledSchema(schema);
  const payloadText = `${JSON.stringify(payload, null, 2)}\n`;

  await mkdir(join(invocation.outDir, "yang-modules"), { recursive: true });
  const manifest: {
    format: string;
    version: number;
    schemaFile: string;
    modules: {
      name: string;
      revision: string;
      namespace: string;
      file: string;
    }[];
  } = {
    format: COMPILED_SCHEMA_FORMAT,
    version: payload.version,
    schemaFile: "yang-schema.json",
    modules: [],
  };
  const sourceByModule = new Map<string, string>();
  for (let index = 0; index < parsed.length; index += 1) {
    const module = parsed[index]!;
    const text = texts[index]!.text;
    const id = `${module.argument}@${revisionOf(module)}`;
    if (sourceByModule.has(id)) {
      die(
        `module '${module.argument}@${revisionOf(module)}' is given by two sources`,
        2,
      );
    }
    sourceByModule.set(id, text);
  }
  for (const module of schema.modules) {
    const revision = revisionOf(module);
    const file = `yang-modules/${module.argument}${revision ? `@${revision}` : ""}.yang`;
    const sourceText = sourceByModule.get(`${module.argument}@${revision}`);
    if (sourceText === undefined) {
      die(`no source text for module '${module.argument}@${revision}'`, 2);
    }
    await writeFile(join(invocation.outDir, file), sourceText);
    manifest.modules.push({
      name: module.argument,
      revision,
      namespace: childOf(module, "namespace")?.argument ?? "",
      file,
    });
  }
  await writeFile(join(invocation.outDir, "yang-schema.json"), payloadText);
  await writeFile(
    join(invocation.outDir, "yang-manifest.json"),
    `${JSON.stringify(manifest, null, 2)}\n`,
  );

  process.stdout.write(
    `wrote yang-schema.json (${payloadText.length} bytes) and ${manifest.modules.length} module texts to ${invocation.outDir}\n`,
  );
}

main().catch((error) => die(String(error), 2));
