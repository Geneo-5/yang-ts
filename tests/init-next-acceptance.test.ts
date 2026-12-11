/**
 * 10.5.7.2 — the generated-app acceptance test: generate into a temporary
 * directory (inside the repo, so `next` and the package self-reference resolve
 * through the repo's node_modules), run `next build` with `output: 'export'`,
 * then the shipped export audit — and assert the prerendered HTML carries the
 * generated CSP meta with the generated connect-src origins.
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, symlink } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { auditStaticExport } from "../src/bin/export-audit.js";
import { initNext } from "../src/bin/init.js";

const run = promisify(execFile) as unknown as (
  file: string,
  args: string[],
  options?: { cwd?: string },
) => Promise<{ stdout: string; stderr: string }>;
const repoRoot = join(import.meta.dirname, "..");
const nextBin = join(repoRoot, "node_modules", "next", "dist", "bin", "next");
const workspaces: string[] = [];

afterAll(async () => {
  await Promise.all(
    workspaces.map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("generated Next.js app (roadmap 10.5.7.2)", () => {
  it(
    "builds, passes the export audit and carries the CSP meta",
    { timeout: 300_000 },
    async () => {
      const dir = await mkdtemp(join(repoRoot, ".init-acceptance-"));
      workspaces.push(dir);
      const origins = ["http://127.0.0.1:8081", "https://devices.example.com"];
      const { csp } = await initNext(dir, { connectSrc: origins });
      // Simulate the installed dependency: the generated app resolves
      // "yang-browser-engine" through node_modules exactly as a real one does.
      await mkdir(join(dir, "node_modules"), { recursive: true });
      await symlink(
        repoRoot,
        join(dir, "node_modules", "yang-browser-engine"),
        "dir",
      );

      const build = await run("node", [nextBin, "build"], { cwd: dir }).catch(
        (error) => {
          throw new Error(
            `next build failed: ${(error as { stderr?: string }).stderr ?? error}`,
          );
        },
      );
      expect(build.stdout + build.stderr).toMatch(/Exporting|Static/i);

      const audit = await auditStaticExport(join(dir, "out"));
      expect(audit.engineChunks).toHaveLength(1);

      const html = await readFile(join(dir, "out", "index.html"), "utf8");
      expect(html).toContain('http-equiv="Content-Security-Policy"');
      expect(html).toContain(csp);
      for (const origin of origins) {
        expect(html).toContain(origin);
      }
      expect(html).not.toContain("unsafe-eval");
    },
  );
});
