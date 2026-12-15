import { execFile } from "node:child_process";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseYang } from "../src/index.js";

/**
 * Development-only differential oracle (Roadmap Stage 7b P2): an independent
 * YANG validator (yanglint) checks the fixture corpus, and the engine's own
 * parse must agree. The oracle is never a runtime requirement and never a
 * dependency of the engine — it is a development-time check, like the
 * real-browser suite, and skips with a clear reason when yanglint is not
 * installed (`yanglint` is on PATH).
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturesDir = path.join(root, "tests", "fixtures", "yang");

async function findFixtures(directory: string): Promise<string[]> {
  const result: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...(await findFixtures(file)));
    } else if (entry.name.endsWith(".yang")) {
      result.push(file);
    }
  }
  return result.sort();
}

/** Every directory holding at least one fixture — passed to yanglint as -p.
 * Fixtures import across subdirectories (iana imports ietf-interfaces from
 * RFC/), and which directories yanglint searches by default varies by build,
 * so the search path is always given explicitly rather than inherited. */
async function fixtureSearchDirs(directory: string): Promise<string[]> {
  const dirs = new Set<string>();
  async function walk(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(file);
      } else if (entry.name.endsWith(".yang")) {
        dirs.add(dir);
      }
    }
  }
  await walk(directory);
  return [...dirs].sort();
}

/** yanglint is present when it runs at all (any exit code, including --version). */
function yanglintAvailable(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile("yanglint", ["--version"], (error) => {
      // A missing binary rejects with ENOENT; anything else means it runs.
      resolve(!error || (error as NodeJS.ErrnoException).code !== "ENOENT");
    });
  });
}

function runYanglint(
  file: string,
  searchDirs: string[],
): Promise<{ ok: boolean; output: string }> {
  return new Promise((resolve) => {
    const args = searchDirs.flatMap((dir) => ["-p", dir]).concat(file);
    execFile("yanglint", args, { timeout: 30_000 }, (error, stdout, stderr) => {
      // yanglint exits 0 when the module is valid; any non-zero exit is a finding.
      resolve({ ok: !error, output: `${stdout ?? ""}${stderr ?? ""}`.trim() });
    });
  });
}

describe("yanglint differential oracle (development-only)", () => {
  it("agrees with the engine on the fixture corpus", async (ctx) => {
    if (!(await yanglintAvailable())) {
      ctx.skip(
        "yanglint not found in PATH — skipping the differential oracle (install yanglint to run this check)",
      );
    }
    const fixtures = await findFixtures(fixturesDir);
    const searchDirs = await fixtureSearchDirs(fixturesDir);
    expect(fixtures.length).toBeGreaterThan(0);
    const verdicts: {
      file: string;
      yanglintOk: boolean;
      engineOk: boolean;
      engineError: string | undefined;
    }[] = [];
    for (const file of fixtures) {
      const source = await readFile(file, "utf8");
      const { ok } = await runYanglint(file, searchDirs);
      let engineError: string | undefined;
      try {
        parseYang(source);
      } catch (error) {
        engineError = String(error);
      }
      verdicts.push({
        file: path.relative(root, file),
        yanglintOk: ok,
        engineOk: engineError === undefined,
        engineError,
      });
    }
    for (const verdict of verdicts) {
      expect(
        verdict.engineOk,
        `${verdict.file}: engine parse failed — ${verdict.engineError}`,
      ).toBe(true);
      expect(
        verdict.yanglintOk,
        `${verdict.file}: yanglint reported the fixture as invalid`,
      ).toBe(true);
    }
  });
});
