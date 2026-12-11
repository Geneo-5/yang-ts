import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  validateDataTree,
} from "../src/index.js";
import { parseXml } from "./dom.js";

/**
 * Performance regression budgets (audit backlog, ROADMAP): wall-clock p95 per
 * fixture over the corpus, asserted like module-budgets. Budgets carry roughly
 * 4–5x headroom over the observed dev-machine values (compile iana-if-type
 * p95 ≈ 133 ms, validate oven p95 ≈ 7.7 ms) so CI noise does not flake; they
 * exist to surface algorithmic regressions — orders of magnitude — not micro-drift.
 * Compile covers every fixture (parse → resolve → compile, imports included);
 * validation covers the self-contained oven fixture, whose instance is built
 * here because the corpus carries YANG only.
 */

const root = fileURLToPath(new URL("..", import.meta.url));
const fixturesDir = path.join(root, "tests", "fixtures", "yang");

const COMPILE_BUDGET_MS = 500;
const VALIDATE_BUDGET_MS = 50;
const REPS = 15;

function walk(directory: string): string[] {
  const result: string[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      result.push(...walk(file));
    } else if (entry.name.endsWith(".yang")) {
      result.push(file);
    }
  }
  return result.sort();
}

function p95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.max(0, Math.ceil(0.95 * sorted.length) - 1)]!;
}

async function corpus(): Promise<Map<string, string>> {
  const byName = new Map<string, string>();
  for (const file of walk(fixturesDir)) {
    const source = readFileSync(file, "utf8");
    const name = parseYang(source).argument;
    if (name === undefined) {
      throw new Error(`fixture without a module name: ${file}`);
    }
    byName.set(name, source);
  }
  return byName;
}

describe("latency budgets (audit backlog)", () => {
  it("compiles every fixture within the p95 budget", async () => {
    const byName = await corpus();
    expect(byName.size).toBeGreaterThan(0);
    for (const [name, source] of byName) {
      const times: number[] = [];
      for (let index = 0; index < REPS; index++) {
        const started = performance.now();
        const moduleSet = await resolveModuleSet([parseYang(source)], {
          async loadModule(imported) {
            return byName.get(imported);
          },
        });
        compileYangModules(moduleSet);
        times.push(performance.now() - started);
      }
      const observed = p95(times);
      expect(
        observed,
        `compile ${name}: p95 ${observed.toFixed(1)} ms exceeds ${COMPILE_BUDGET_MS} ms budget`,
      ).toBeLessThan(COMPILE_BUDGET_MS);
    }
  }, 180_000);

  it("validates the self-contained oven fixture within the p95 budget", async () => {
    const byName = await corpus();
    const source = byName.get("oven");
    expect(source, "oven fixture missing from the corpus").toBeDefined();
    const moduleSet = await resolveModuleSet([parseYang(source!)], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const doc = parseXml(
      '<oven xmlns="urn:sysrepo:oven"><turned-on>true</turned-on><temperature>180</temperature></oven>',
    );
    // The measurement must exercise a real validation, not an early-exit error path.
    expect(validateDataTree(schema, doc).status).toBe("valid");
    const times: number[] = [];
    for (let index = 0; index < REPS; index++) {
      const started = performance.now();
      validateDataTree(schema, doc);
      times.push(performance.now() - started);
    }
    const observed = p95(times);
    expect(
      observed,
      `validate oven: p95 ${observed.toFixed(1)} ms exceeds ${VALIDATE_BUDGET_MS} ms budget`,
    ).toBeLessThan(VALIDATE_BUDGET_MS);
  }, 60_000);
});
