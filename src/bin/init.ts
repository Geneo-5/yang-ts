/**
 * Stage 10.5.7 — `yang-browser-engine init next <dir>`: generate a minimal but
 * real static-export Next.js app that runs the whole engine in the browser.
 *
 * Writes: `next.config.mjs` through `withYangEngine`, an App Router layout
 * carrying the CSP `<meta http-equiv>` (the only delivery mechanism in a
 * static export — Headers is an unsupported feature there), a client-only
 * console page (discovery → compile → mount → validation status, no editor,
 * no RPC UI), a `package.json` with the `precompile` and `check-export`
 * scripts, a strict `tsconfig.json`, and — only when `--connect-src` is
 * given — `public/yang-config.json` pinning the first origin (the runtime
 * config selects WHICH allowed origin the engine uses; the CSP meta bounds
 * them — complementary, not redundant).
 */
import { readdir, mkdir, writeFile } from "node:fs/promises";
import { basename, join, resolve } from "node:path";
import {
  parseYangRuntimeConfig,
  YangRuntimeConfigError,
} from "../next/runtime-config.js";

export class InitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InitError";
  }
}

export interface InitNextOptions {
  /** Repeatable RESTCONF origins; each must be a canonical http(s) origin. */
  connectSrc?: readonly string[] | undefined;
}

export interface InitNextResult {
  /** Files written, relative to the target directory. */
  files: string[];
  /** The CSP delivered as a prerendered meta tag. */
  csp: string;
}

/** The CSP superset: same-origin plus every generated origin, no unsafe-eval. */
export function buildCsp(origins: readonly string[]): string {
  const superset = [...new Set(origins)];
  return `default-src 'self'; script-src 'self'; style-src 'self'; worker-src 'self'; connect-src 'self'${superset.length ? " " + superset.join(" ") : ""}`;
}

/** Canonical-origin validation shared with the runtime config — one source. */
export function canonicalOrigin(value: string): string {
  try {
    return parseYangRuntimeConfig({ restconfOrigin: value }).restconfOrigin!;
  } catch (error) {
    if (error instanceof YangRuntimeConfigError) {
      throw new InitError(`--connect-src: ${error.message}`);
    }
    throw error;
  }
}

const NEXT_CONFIG = `import { withYangEngine } from "yang-browser-engine/next";

export default withYangEngine({}, { trailingSlash: true });
`;

const LAYOUT = `import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
  title: "YANG Console",
  description: "A statically exported YANG and RESTCONF console.",
};

// The CSP is generate-time: a meta tag is prerendered HTML and cannot adapt
// per deployment. Regenerate (and redeploy) when the RESTCONF origin changes.
const CSP = "%%CSP%%";

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return <html lang="en"><body><meta httpEquiv="Content-Security-Policy" content={CSP} />{children}</body></html>;
}
`;

const PAGE = `"use client";

import { useState } from "react";

export default function ConsolePage() {
  const [status, setStatus] = useState("Not connected");
  const [summary, setSummary] = useState("");

  async function connect() {
    setStatus("Discovering YANG Library…");
    setSummary("");
    try {
      const { loadYangRuntimeConfig, yangAssetUrl } = await import("yang-browser-engine/next");
      const config = await loadYangRuntimeConfig(yangAssetUrl("yang-config.json"));
      const base = config.restconfOrigin + config.restconfRoot;
      const api = await import("yang-browser-engine");
      const libraryResponse = await fetch(base + "/data/ietf-yang-library:yang-library", { headers: { Accept: "application/yang-data+json" } });
      if (!libraryResponse.ok) throw new Error("YANG Library returned HTTP " + libraryResponse.status);
      const inventory = api.yangLibraryInventory(await libraryResponse.json());
      const implementation = inventory.modules.find(row => row.conformance !== "import" && row.location);
      const moduleLocation = Array.isArray(implementation?.location) ? implementation.location[0] : implementation?.location;
      if (!moduleLocation) throw new Error("YANG Library has no implemented module with a source location");
      const sourceResponse = await fetch(moduleLocation, { headers: { Accept: "application/yang" } });
      if (!sourceResponse.ok) throw new Error("YANG module request returned HTTP " + sourceResponse.status);
      const rootModule = api.parseYang(await sourceResponse.text());
      const loader = api.createRestconfModuleLoader({ baseUrl: base, libraryResource: "ietf-yang-library:yang-library" });
      const moduleSet = await api.resolveModuleSet([rootModule], loader);
      if (moduleSet.diagnostics.length) throw new Error(moduleSet.diagnostics.map(item => item.message).join("; "));
      const schema = api.compileYangModules(moduleSet);
      if (schema.diagnostics.length) throw new Error(schema.diagnostics.map(item => item.message).join("; "));
      const form = api.createFormModel(schema, { module: rootModule.argument });
      const failures = form.fields.flatMap(field => api.validateFormValue(field, field.defaultValue ?? "").errors.map(problem => field.name + ": " + problem.message));
      setSummary(moduleSet.modules.length + " module(s) · " + form.fields.length + " field(s) · " + form.operations.length + " operation(s) · " + (failures.length ? failures.length + " default-value problem(s): " + failures.join(" · ") : "defaults valid"));
      setStatus("Connected");
    } catch (error) {
      setStatus("Connection failed");
      setSummary(error instanceof Error ? error.message : String(error));
    }
  }

  return <section aria-label="YANG console">
    <button onClick={() => void connect()}>Connect and load schema</button>
    <p role="status">{status}</p>
    {summary && <p role="alert">{summary}</p>}
  </section>;
}
`;

const TSCONFIG = `{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["dom", "dom.iterable", "esnext"],
    "allowJs": true,
    "skipLibCheck": true,
    "strict": true,
    "noEmit": true,
    "esModuleInterop": true,
    "module": "esnext",
    "moduleResolution": "bundler",
    "resolveJsonModule": true,
    "isolatedModules": true,
    "jsx": "react-jsx",
    "incremental": true,
    "plugins": [{ "name": "next" }],
    "baseUrl": "."
  },
  "include": ["next-env.d.ts", "**/*.ts", "**/*.tsx", ".next/types/**/*.ts", ".next/dev/types/**/*.ts"],
  "exclude": ["node_modules"]
}
`;

function packageJson(dir: string): string {
  const name =
    basename(dir)
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, "-")
      .replace(/^-+|-+$/g, "") || "yang-console";
  return `${JSON.stringify(
    {
      name,
      version: "0.1.0",
      private: true,
      scripts: {
        build: "next build",
        dev: "next dev",
        precompile: "yang-browser-engine precompile ./yang/*.yang --out public",
        "check-export": "yang-browser-engine check-export out",
      },
      dependencies: {
        next: "^16",
        react: "^19",
        "react-dom": "^19",
        "yang-browser-engine": "^0.1.0",
      },
    },
    null,
    2,
  )}\n`;
}

export async function initNext(
  dir: string,
  options: InitNextOptions = {},
): Promise<InitNextResult> {
  const root = resolve(dir);
  const origins = (options.connectSrc ?? []).map(canonicalOrigin);
  const csp = buildCsp(origins);

  let entries: string[] = [];
  try {
    entries = await readdir(root);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") {
      throw error;
    }
  }
  if (entries.length > 0) {
    throw new InitError(
      `directory '${root}' is not empty — refusing to overwrite`,
    );
  }

  const files: { path: string; content: string }[] = [
    { path: "next.config.mjs", content: NEXT_CONFIG },
    { path: "app/layout.tsx", content: LAYOUT.replace("%%CSP%%", csp) },
    { path: "app/page.tsx", content: PAGE },
    { path: "package.json", content: packageJson(root) },
    { path: "tsconfig.json", content: TSCONFIG },
  ];
  if (origins.length > 0) {
    files.push({
      path: "public/yang-config.json",
      content: `${JSON.stringify({ restconfOrigin: origins[0], restconfRoot: "/restconf" }, null, 2)}\n`,
    });
  }

  for (const file of files) {
    const full = join(root, file.path);
    await mkdir(join(full, ".."), { recursive: true });
    await writeFile(full, file.content);
  }
  return { files: files.map((file) => file.path), csp };
}
