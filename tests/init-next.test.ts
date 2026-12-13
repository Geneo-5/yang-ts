/**
 * 10.5.7.1 — `yang-browser-engine init next <dir>`: the generator writes a
 * minimal but real static-export Next.js app — next.config.mjs through
 * withYangEngine, a client-only console page, package.json scripts
 * (precompile, check-export) and the CSP meta built from the --connect-src
 * option. Contents are asserted directly; CLI spawn cases cover exit codes.
 */
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, describe, expect, it } from "vitest";
import { buildCsp, initNext, InitError } from "../src/bin/init.js";

const workspaces: string[] = [];

async function workspace(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), "init-next-"));
  workspaces.push(dir);
  return join(dir, "app");
}

afterAll(async () => {
  await Promise.all(
    workspaces.map((dir) => rm(dir, { recursive: true, force: true })),
  );
});

describe("buildCsp (roadmap 10.5.7)", () => {
  it("bounds everything to same-origin by default and adds generated origins as a superset", () => {
    expect(buildCsp([])).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src 'self'",
    );
    expect(
      buildCsp(["http://127.0.0.1:8081", "https://devices.example.com"]),
    ).toBe(
      "default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src 'self' http://127.0.0.1:8081 https://devices.example.com",
    );
  });

  it("dedupes repeated origins", () => {
    expect(
      buildCsp(["http://127.0.0.1:8081", "http://127.0.0.1:8081"]),
    ).toContain("connect-src 'self' http://127.0.0.1:8081");
    expect(
      buildCsp(["http://127.0.0.1:8081", "http://127.0.0.1:8081"]).match(
        /127\.0\.0\.1/g,
      ),
    ).toHaveLength(1);
  });
});

describe("initNext (roadmap 10.5.7.1)", () => {
  it("generates the full app and pins no yang-config.json without origins", async () => {
    const dir = await workspace();
    const result = await initNext(dir);
    expect(result.files).toEqual([
      "next.config.mjs",
      "app/layout.tsx",
      "app/page.tsx",
      "package.json",
      "tsconfig.json",
    ]);
    const config = await readFile(join(dir, "next.config.mjs"), "utf8");
    expect(config).toContain("withYangEngine");
    expect(config).toContain("trailingSlash: true");
    const layout = await readFile(join(dir, "app/layout.tsx"), "utf8");
    expect(layout).toContain('httpEquiv="Content-Security-Policy"');
    expect(layout).toContain("connect-src 'self'");
    expect(layout).not.toContain("127.0.0.1");
    const page = await readFile(join(dir, "app/page.tsx"), "utf8");
    expect(page).toContain('"use client"');
    expect(page).toContain('await import("yang-browser-engine")');
    expect(page).toContain("Connect and load schema");
    const pkg = JSON.parse(await readFile(join(dir, "package.json"), "utf8"));
    expect(pkg.private).toBe(true);
    expect(pkg.scripts.precompile).toContain("precompile");
    expect(pkg.scripts["check-export"]).toContain("check-export");
    const tsconfig = JSON.parse(
      await readFile(join(dir, "tsconfig.json"), "utf8"),
    );
    expect(tsconfig.compilerOptions.strict).toBe(true);
    await expect(
      readFile(join(dir, "public/yang-config.json"), "utf8"),
    ).rejects.toThrow();
  });

  it("writes the CSP superset and yang-config.json pinning the first origin", async () => {
    const dir = await workspace();
    const result = await initNext(dir, {
      connectSrc: ["http://127.0.0.1:8081", "https://devices.example.com"],
    });
    expect(result.csp).toContain("http://127.0.0.1:8081");
    expect(result.csp).toContain("https://devices.example.com");
    const layout = await readFile(join(dir, "app/layout.tsx"), "utf8");
    expect(layout).toContain(result.csp);
    const runtime = JSON.parse(
      await readFile(join(dir, "public/yang-config.json"), "utf8"),
    );
    expect(runtime).toEqual({
      restconfOrigin: "http://127.0.0.1:8081",
      restconfRoot: "/restconf",
    });
    expect(result.files).toContain("public/yang-config.json");
  });

  it("refuses a non-empty directory", async () => {
    const dir = await workspace();
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, "existing.txt"), "x");
    await expect(initNext(dir)).rejects.toThrow(InitError);
    await expect(initNext(dir)).rejects.toThrow(/not empty/);
  });

  it("rejects a non-canonical origin", async () => {
    const dir = await workspace();
    await expect(
      initNext(dir, { connectSrc: ["not-an-origin"] }),
    ).rejects.toThrow(InitError);
    await expect(
      initNext(dir, { connectSrc: ["http://127.0.0.1:8081/path"] }),
    ).rejects.toThrow(/--connect-src/);
  });
});

describe("yang-browser-engine init next (roadmap 10.5.7.1)", () => {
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

  it("generates into a fresh directory and refuses a non-empty one", async () => {
    const dir = await workspace();
    const ok = await cli([
      "init",
      "next",
      dir,
      "--connect-src",
      "http://127.0.0.1:8081",
    ]);
    expect(ok.code).toBe(0);
    expect(ok.stdout).toMatch(/initialized Next\.js app/i);
    expect(ok.stdout).toContain("connect-src 'self' http://127.0.0.1:8081");
    await expect(
      readFile(join(dir, "next.config.mjs"), "utf8"),
    ).resolves.toContain("withYangEngine");

    const nonEmpty = await workspace();
    await mkdir(nonEmpty, { recursive: true });
    await writeFile(join(nonEmpty, "keep.txt"), "x");
    const refused = await cli(["init", "next", nonEmpty]);
    expect(refused.code).toBe(1);
    expect(refused.stderr).toMatch(/not empty/);

    const badOrigin = await cli([
      "init",
      "next",
      await workspace(),
      "--connect-src",
      "not-an-origin",
    ]);
    expect(badOrigin.code).toBe(1);
    expect(badOrigin.stderr).toMatch(/--connect-src/);
  });
});

describe("initNext arms (roadmap 10.5.7.1)", () => {
  it("falls back to a default package name when the directory basename sanitizes to nothing", async () => {
    const dir = await workspace();
    await mkdir(dir, { recursive: true });
    const result = await initNext(join(dir, "!!!"));
    const pkg = JSON.parse(
      await readFile(join(dir, "!!!", "package.json"), "utf8"),
    );
    expect(pkg.name).toBe("yang-console");
    expect(result.files).toContain("package.json");
  });

  it("rethrows a readdir failure that is not ENOENT", async () => {
    const dir = await workspace();
    await mkdir(dir, { recursive: true });
    const file = join(dir, "a-file");
    await writeFile(file, "x");
    await expect(initNext(file)).rejects.toMatchObject({ code: "ENOTDIR" });
  });
});
