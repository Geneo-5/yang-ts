/**
 * 10.5.5 — the export audit, shipped as `yang-browser-engine check-export`:
 * server artifacts rejected, exactly one dynamically split engine chunk within
 * the budget, engine code absent from the prerendered HTML and its initial
 * chunks. Fixtures are built in a temp directory — good and bad `out/` trees.
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { auditStaticExport } from "../src/bin/export-audit.js";

const MARKER = "YANG Library payload has no module list";
const workspaces: string[] = [];

async function workspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "export-audit-"));
  workspaces.push(dir);
  return dir;
}

afterAll(async () => {
  await Promise.all(
    workspaces.map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

async function writeTree(
  dir: string,
  files: Record<string, string>,
): Promise<void> {
  for (const [relative, content] of Object.entries(files)) {
    const full = join(dir, relative);
    await mkdir(join(full, ".."), { recursive: true });
    await writeFile(full, content);
  }
}

/** A minimal good export: prerendered HTML + one lazy engine chunk + one initial chunk. */
async function goodFixture(): Promise<string> {
  const dir = await workspace();
  await writeTree(dir, {
    "index.html": `<html><body><script src="/_next/static/chunks/main.js"></script></body></html>`,
    "_next/static/chunks/main.js": `console.log("initial");`,
    "_next/static/chunks/engine.js": `throw new Error("${MARKER}");`,
  });
  return dir;
}

describe("auditStaticExport (roadmap 10.5.5)", () => {
  it("accepts a clean export and reports the engine chunk", async () => {
    const dir = await goodFixture();
    const result = await auditStaticExport(dir);
    expect(result.engineChunks).toEqual([
      { file: "_next/static/chunks/engine.js", bytes: expect.any(Number) },
    ]);
    expect(result.engineChunks[0]!.bytes).toBeGreaterThan(0);
    expect(result.filesChecked).toBeGreaterThanOrEqual(3);
  });

  it("rejects server artifacts anywhere in the tree", async () => {
    const dir = await goodFixture();
    await writeTree(dir, { "_next/server/pages/index.nft.json": "{}" });
    await expect(auditStaticExport(dir)).rejects.toThrow(/server|nft/i);
  });

  it("rejects a missing prerendered index.html", async () => {
    const dir = await workspace();
    await writeTree(dir, { "_next/static/chunks/main.js": "x" });
    await expect(auditStaticExport(dir)).rejects.toThrow(/index\.html/);
  });

  it("rejects zero or two engine chunks", async () => {
    const none = await workspace();
    await writeTree(none, {
      "index.html": `<script src="/_next/static/chunks/main.js"></script>`,
      "_next/static/chunks/main.js": "x",
    });
    await expect(auditStaticExport(none)).rejects.toThrow(/dynamically split/);
    const two = await workspace();
    await writeTree(two, {
      "index.html": `<script src="/_next/static/chunks/main.js"></script>`,
      "_next/static/chunks/main.js": "x",
      "_next/static/chunks/a.js": `throw new Error("${MARKER}");`,
      "_next/static/chunks/b.js": `throw new Error("${MARKER}");`,
    });
    await expect(auditStaticExport(two)).rejects.toThrow(/dynamically split/);
  });

  it("rejects an engine chunk over the budget, honoring the budget option", async () => {
    const dir = await goodFixture();
    await expect(auditStaticExport(dir, { budgetBytes: 10 })).rejects.toThrow(
      /budget/,
    );
    await expect(
      auditStaticExport(dir, { budgetBytes: 1024 * 1024 }),
    ).resolves.toBeDefined();
  });

  it("rejects engine code in the prerendered HTML and in an initial chunk", async () => {
    const inHtml = await workspace();
    await writeTree(inHtml, {
      "index.html": `<html><body>throw new Error("${MARKER}");<script src="/_next/static/chunks/main.js"></script></body></html>`,
      "_next/static/chunks/main.js": "x",
      "_next/static/chunks/engine.js": `throw new Error("${MARKER}");`,
    });
    await expect(auditStaticExport(inHtml)).rejects.toThrow(/prerendered/);
    const inChunk = await workspace();
    await writeTree(inChunk, {
      "index.html": `<script src="/_next/static/chunks/main.js"></script>`,
      "_next/static/chunks/main.js": `throw new Error("${MARKER}");`,
      "_next/static/chunks/engine.js": `throw new Error("${MARKER}");`,
    });
    await expect(auditStaticExport(inChunk)).rejects.toThrow(/initial/);
  });

  it("honors expectedChunks for a two-router build, checking each chunk against the budget", async () => {
    const dir = await workspace();
    await writeTree(dir, {
      "index.html": `<script src="/_next/static/chunks/main.js"></script>`,
      "_next/static/chunks/main.js": "x",
      "_next/static/chunks/app-engine.js": `throw new Error("${MARKER}");`,
      "_next/static/chunks/pages-engine.js": `throw new Error("${MARKER}");`,
    });
    await expect(auditStaticExport(dir)).rejects.toThrow(/dynamically split/);
    const result = await auditStaticExport(dir, { expectedChunks: 2 });
    expect(result.engineChunks.map((chunk) => chunk.file).sort()).toEqual([
      "_next/static/chunks/app-engine.js",
      "_next/static/chunks/pages-engine.js",
    ]);
    await expect(
      auditStaticExport(dir, { expectedChunks: 2, budgetBytes: 10 }),
    ).rejects.toThrow(/budget/);
    await expect(auditStaticExport(dir, { expectedChunks: 3 })).rejects.toThrow(
      /dynamically split/,
    );
  });

  it("rejects an initial chunk referenced by the HTML but missing from the tree", async () => {
    const dir = await workspace();
    await writeTree(dir, {
      "index.html": `<script src="/_next/static/chunks/missing.js"></script>`,
      "_next/static/chunks/engine.js": `throw new Error("${MARKER}");`,
    });
    await expect(auditStaticExport(dir)).rejects.toThrow(
      /Initial page chunk not found/,
    );
  });

  it("rejects a prerendered page with no script references", async () => {
    const dir = await workspace();
    await writeTree(dir, {
      "index.html": `<html><body>no scripts here</body></html>`,
      "_next/static/chunks/engine.js": `throw new Error("${MARKER}");`,
    });
    await expect(auditStaticExport(dir)).rejects.toThrow(
      /does not reference any JavaScript chunks/,
    );
  });

  it("honors a custom marker", async () => {
    const dir = await workspace();
    await writeTree(dir, {
      "index.html": `<script src="/_next/static/chunks/main.js"></script>`,
      "_next/static/chunks/main.js": "x",
      "_next/static/chunks/engine.js": `throw new Error("custom fingerprint");`,
    });
    await expect(
      auditStaticExport(dir, { marker: "custom fingerprint" }),
    ).resolves.toBeDefined();
    await expect(auditStaticExport(dir)).rejects.toThrow(/dynamically split/);
  });
});

describe("yang-browser-engine check-export (roadmap 10.5.5)", () => {
  const run = promisify(execFile) as unknown as (
    file: string,
    args: string[],
  ) => Promise<{ stdout: string; stderr: string }>;
  const CLI = join(import.meta.dirname, "..", "dist", "bin", "cli.js");

  async function cli(
    args: string[],
  ): Promise<{ code: number; stdout: string; stderr: string }> {
    try {
      const { stdout, stderr } = await run("node", [CLI, ...args]);
      return { code: 0, stdout, stderr };
    } catch (error) {
      const failure = error as {
        code?: number;
        stdout?: string;
        stderr?: string;
      };
      return {
        code: failure.code ?? 1,
        stdout: failure.stdout ?? "",
        stderr: failure.stderr ?? "",
      };
    }
  }

  it("audits a good export and fails a bad one with exit 2", async () => {
    const good = await goodFixture();
    const ok = await cli(["check-export", good]);
    expect(ok.code).toBe(0);
    expect(ok.stdout).toMatch(/engine chunk/i);

    const bad = await workspace();
    await writeTree(bad, {
      "index.html": `<html><body>throw new Error("${MARKER}");</body></html>`,
      "_next/static/chunks/engine.js": `throw new Error("${MARKER}");`,
    });
    const failed = await cli(["check-export", bad]);
    expect(failed.code).toBe(2);
    expect(failed.stderr).toMatch(/prerendered/i);
  });

  it("refuses a missing directory with exit 1", async () => {
    const result = await cli([
      "check-export",
      join(tmpdir(), "definitely-missing-export-audit"),
    ]);
    expect(result.code).toBe(1);
  });
});
