/**
 * 10.4.1 — the React sub-path ships as a client boundary: every module that
 * imports `react` (and the entry a Server Component imports) carries the
 * `"use client"` directive, so an App Router Server Component importing
 * `yang-browser-engine/react` gets a clear client boundary instead of a
 * hooks error. Worker glue stays directive-free on purpose: it runs inside a
 * Web Worker, not in a component.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));
const REACT_DIR = `${root}/src/react`;
const DIST_REACT_DIR = `${root}/dist/react`;

/** Modules that import `react` — the ones Stage 8.4 / doc/NEXTJS.md make client-only. */
function reactImportingModules(): string[] {
  return readdirSync(REACT_DIR)
    .filter((file) => file.endsWith(".ts"))
    .filter((file) =>
      /from\s+["']react["']/.test(readFileSync(`${REACT_DIR}/${file}`, "utf8")),
    );
}

function directiveOf(text: string): string | undefined {
  const match = text.match(/^\s*["']use client["']/);
  return match ? match[0] : undefined;
}

describe("'use client' directive (10.4.1)", () => {
  it("carries the directive in every src/react module that imports react, plus the entry", () => {
    const importers = reactImportingModules();
    expect(importers.sort()).toEqual([
      "field.ts",
      "hooks.ts",
      "location.ts",
      "notifications.ts",
      "operation.ts",
      "optimistic.ts",
      "provider.ts",
      "subscription.ts",
      "tree.ts",
      "validated-body.ts",
      "yang-schema.ts",
    ]);
    const targets = ["index.ts", ...importers];
    for (const file of targets) {
      const text = readFileSync(`${REACT_DIR}/${file}`, "utf8");
      expect(
        directiveOf(text),
        `src/react/${file} must start with "use client"`,
      ).toBeDefined();
    }
  });

  it("ships the directive in the built entry and client modules (when dist exists)", () => {
    if (!existsSync(DIST_REACT_DIR)) {
      return;
    } // dist is built by the gate, not by unit tests
    for (const file of [
      "index.js",
      "field.js",
      "hooks.js",
      "location.js",
      "notifications.js",
      "operation.js",
      "optimistic.js",
      "provider.js",
      "subscription.js",
      "tree.js",
      "validated-body.js",
      "yang-schema.js",
    ]) {
      const full = `${DIST_REACT_DIR}/${file}`;
      expect(
        existsSync(full),
        `dist/react/${file} must exist — run npm run build`,
      ).toBe(true);
      expect(
        directiveOf(readFileSync(full, "utf8")),
        `dist/react/${file} must start with "use client"`,
      ).toBeDefined();
    }
  });

  it("leaves the worker glue directive-free (it runs inside a Web Worker)", () => {
    const text = readFileSync(`${REACT_DIR}/worker-glue.ts`, "utf8");
    expect(directiveOf(text)).toBeUndefined();
  });
});
