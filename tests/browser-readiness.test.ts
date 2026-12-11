import { readdirSync, readFileSync, statSync, existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const root = fileURLToPath(new URL("..", import.meta.url));

function walk(directory: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(directory)) {
    const full = `${directory}/${entry}`;
    if (statSync(full).isDirectory()) {
      out.push(...walk(full));
    } else if (
      full.endsWith(".ts") ||
      (full.endsWith(".js") && !full.endsWith(".d.ts"))
    ) {
      out.push(full);
    }
  }
  return out;
}

/** Browser-only runtime: nothing in the package may reach for a Node-only global or module. */
const FORBIDDEN = [
  /\bfrom\s+["']node:/,
  /\brequire\(/,
  /\bprocess\.env\b/,
  /\bprocess\.(platform|version|argv)\b/,
  /\bBuffer\b/,
  /\bchild_process\b/,
  /\bos\.(homedir|platform)\(/,
];

/**
 * Build-time inlined constants (Roadmap 10.5.2(a)): `src/next` reads
 * `process.env.NEXT_PUBLIC_*` behind a `typeof process` guard — Next.js
 * replaces that exact expression with the literal at build time, so the
 * shipped browser bundle carries no `process` at all. Only that one pattern,
 * only in the `./next` sub-path, is exempt; every other Node reach stays forbidden.
 */
const INLINED_ENV_PATTERN = /\bprocess\.env\.NEXT_PUBLIC_[A-Z0-9_]+\b/;

describe("browser readiness audit", () => {
  it("keeps every shipped source file free of Node built-ins and globals", () => {
    const sources = [
      ...walk(`${root}/src`),
      ...(existsSync(`${root}/dist`) ? walk(`${root}/dist`) : []),
      // The `yang-browser-engine` CLI (Roadmap 8.1) is a build-time Node
      // tool by design: it only ever runs in npm scripts and CI, never in
      // the browser runtime the engine ships.
    ].filter(
      (file) => !file.includes("/src/bin/") && !file.includes("/dist/bin/"),
    );
    expect(sources.length).toBeGreaterThan(10);
    const offenders: string[] = [];
    for (const file of sources) {
      const text = readFileSync(file, "utf8");
      const nextSubPath = /\/(src|dist)\/next\//.test(file);
      // In the ./next sub-path, remove the build-time-inlined constants first:
      // everything else — including any other process.env reach — stays forbidden.
      const scannable = nextSubPath
        ? text.replace(INLINED_ENV_PATTERN, "/* inlined */")
        : text;
      for (const pattern of FORBIDDEN) {
        if (pattern.test(scannable)) {
          offenders.push(`${file}: ${pattern}`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });

  it("ships exactly the documented package surface", () => {
    const pkg = JSON.parse(readFileSync(`${root}/package.json`, "utf8")) as {
      files: string[];
      exports: Record<string, Record<string, string>>;
      sideEffects: boolean;
      type: string;
    };
    expect(pkg.sideEffects).toBe(false);
    expect(pkg.type).toBe("module");
    // §208: the React hooks ship under a dedicated sub-path so the core stays
    // React-free for non-React users (react is an OPTIONAL peer dependency).
    // Stage 8.5 adds `./next` for the static-export config helper.
    expect(Object.keys(pkg.exports)).toEqual([".", "./next", "./react"]);
    expect(pkg.exports["."]).toMatchObject({
      types: "./dist/index.d.ts",
      import: "./dist/index.js",
    });
    expect(pkg.exports["./react"]).toMatchObject({
      types: "./dist/react/index.d.ts",
      import: "./dist/react/index.js",
    });
    const missing = (pkg.files as string[]).filter(
      (entry) => !existsSync(`${root}/${entry}`),
    );
    // `dist` only exists after a build; every other declared file must be checked in.
    expect(missing.filter((entry) => entry !== "dist")).toEqual([]);
  });

  it("exports only the browser-safe dependency for XPath evaluation", () => {
    const pkgDeps = JSON.parse(
      readFileSync(`${root}/package.json`, "utf8"),
    ) as { dependencies: Record<string, string> };
    expect(Object.keys(pkgDeps.dependencies)).toEqual(["xpath"]);
    const xpathPackage = JSON.parse(
      readFileSync(`${root}/node_modules/xpath/package.json`, "utf8"),
    ) as {
      main?: string;
      browser?: string | Record<string, string>;
    };
    expect(xpathPackage.browser).toBeUndefined();
    if (xpathPackage.main) {
      const entry = readFileSync(
        `${root}/node_modules/xpath/${xpathPackage.main}`,
        "utf8",
      );
      expect(/\brequire\(/.test(entry) || /\bfrom ["']node:/.test(entry)).toBe(
        false,
      );
    }
  });
});
