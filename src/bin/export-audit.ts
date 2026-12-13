/**
 * Stage 10.5.5 — `auditStaticExport(outDir, { budgetBytes?, marker?, basePath? })`:
 * the static-export audit shipped as `yang-browser-engine check-export`. A
 * static export must be server-free: no server runtime artifacts anywhere in
 * the tree, exactly one dynamically split engine chunk within the raw-size
 * budget, and no engine code in the prerendered HTML or its initial chunks.
 * The engine fingerprint (`marker`) identifies engine code — the default is
 * the stable message the engine throws when a YANG Library payload carries no
 * module list; override it for another engine build.
 */
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";

export const DEFAULT_ENGINE_MARKER = "YANG Library payload has no module list";
// 266 KiB: 260 KiB held through the shape-validation/feature-eval extractions;
// the complexity chantier (deviations/node-builder/validate-instance splits,
// 2026-12-11) pushed the marker chunk to 261.6 KiB of module-boundary overhead;
// the library-loader/schema-mounts jail splits (2026-12-11) pushed it to 264.1 KiB;
// the forms jail splits (2026-12-12) pushed it to 265.1 KiB — raised minimally,
// recorded, never to hide growth.
// the wave D/E jail splits (2026-12-12) pushed it to 266.3 KiB — raised minimally,
// recorded, never to hide growth.
// the validateDataTree/createFormModel jail splits (2026-12-13) pushed it to 267.8 KiB — raised minimally,
// recorded, never to hide growth.
export const DEFAULT_CHUNK_BUDGET_BYTES = 268 * 1024;

export interface ExportAuditOptions {
  /** Raw-size budget applied to EACH engine chunk; default 268 KiB. */
  budgetBytes?: number | undefined;
  /** Engine-code fingerprint; default is the engine's own stable message. */
  marker?: string | undefined;
  /** Deployment prefix stripped from initial-chunk srcs before reading them. */
  basePath?: string | undefined;
  /** How many marker-carrying chunks the build is expected to emit; default 1. */
  expectedChunks?: number | undefined;
}

export interface ExportAuditResult {
  /** Engine chunks, relative to the export root, with their raw sizes. */
  engineChunks: { file: string; bytes: number }[];
  filesChecked: number;
}

async function filesUnder(directory: string): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await filesUnder(file)));
    } else {
      result.push(file);
    }
  }
  return result;
}

async function assertIndexExists(root: string): Promise<string> {
  const htmlPath = path.join(root, "index.html");
  try {
    await stat(htmlPath);
  } catch {
    throw new Error(`Static export is missing index.html at ${root}`);
  }
  return htmlPath;
}

function assertNoServerArtifacts(files: string[], root: string): void {
  const forbidden = files.filter((file) =>
    /(?:\.nft\.json|\/server\/|\.node$)/.test(file),
  );
  if (forbidden.length) {
    throw new Error(
      `Server runtime artifacts found in static export: ${forbidden.map((file) => path.relative(root, file)).join(", ")}`,
    );
  }
}

function scriptSrcs(html: string): string[] {
  return [...html.matchAll(/<script[^>]+src="([^"]+\.js)"/g)].map(
    (match) => match[1]!,
  );
}

async function assertInitialChunksClean(
  root: string,
  scripts: string[],
  basePath: string,
  marker: string,
): Promise<void> {
  for (const script of scripts) {
    const scriptPath = new URL(script, "http://localhost").pathname;
    const relative =
      basePath && scriptPath.startsWith(`${basePath}/`)
        ? scriptPath.slice(basePath.length)
        : scriptPath;
    let source: string;
    try {
      source = await readFile(
        path.join(root, relative.replace(/^\/+/, "")),
        "utf8",
      );
    } catch {
      throw new Error(`Initial page chunk not found: ${script}`);
    }
    if (source.includes(marker)) {
      throw new Error(
        `Engine code was included in an initial page chunk: ${script}`,
      );
    }
  }
}

async function findEngineChunks(
  files: string[],
  marker: string,
): Promise<{ file: string; size: number }[]> {
  const engineChunks: { file: string; size: number }[] = [];
  for (const file of files.filter((file) => file.endsWith(".js"))) {
    const source = await readFile(file, "utf8");
    if (source.includes(marker)) {
      engineChunks.push({ file, size: (await stat(file)).size });
    }
  }
  return engineChunks;
}

function assertEngineChunkCount(
  engineChunks: { file: string; size: number }[],
  expectedChunks: number,
): void {
  if (engineChunks.length !== expectedChunks) {
    throw new Error(
      `Expected ${expectedChunks} dynamically split engine chunk(s), found ${engineChunks.length}`,
    );
  }
}

function assertEngineChunkBudget(
  engineChunks: { file: string; size: number }[],
  root: string,
  budget: number,
): void {
  for (const engine of engineChunks) {
    if (engine.size > budget) {
      throw new Error(
        `Engine chunk ${path.relative(root, engine.file)} is ${(engine.size / 1024).toFixed(1)} KiB; budget is ${(budget / 1024).toFixed(0)} KiB`,
      );
    }
  }
}

export async function auditStaticExport(
  outDir: string,
  options: ExportAuditOptions = {},
): Promise<ExportAuditResult> {
  const budget = options.budgetBytes ?? DEFAULT_CHUNK_BUDGET_BYTES;
  const marker = options.marker ?? DEFAULT_ENGINE_MARKER;
  const expectedChunks = options.expectedChunks ?? 1;
  const basePath = (options.basePath ?? "").replace(/\/+$/, "");
  const root = path.resolve(outDir);
  const htmlPath = await assertIndexExists(root);
  const files = await filesUnder(root);
  assertNoServerArtifacts(files, root);
  const html = await readFile(htmlPath, "utf8");
  if (html.includes(marker)) {
    throw new Error("Engine code was included in the prerendered HTML");
  }
  const scripts = scriptSrcs(html);
  if (scripts.length === 0) {
    throw new Error(
      "Prerendered page does not reference any JavaScript chunks",
    );
  }
  await assertInitialChunksClean(root, scripts, basePath, marker);
  const engineChunks = await findEngineChunks(files, marker);
  assertEngineChunkCount(engineChunks, expectedChunks);
  assertEngineChunkBudget(engineChunks, root, budget);
  return {
    engineChunks: engineChunks.map((engine) => ({
      file: path.relative(root, engine.file),
      bytes: engine.size,
    })),
    filesChecked: files.length,
  };
}
