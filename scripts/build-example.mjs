// Generates examples/standalone.html: a single self-contained page that runs
// from file:// (double-click) or any static server, including the VS Code
// Live Server extension. Browsers block ES-module imports and fetch() on
// file: pages, so the engine is bundled into a classic IIFE script and the
// YANG source is embedded inline instead of fetched.
import { build } from "esbuild";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

const root = path.resolve(import.meta.dirname, "..");
const output = path.join(root, "examples", "standalone.html");
const template = path.join(root, "examples", "standalone.template.html");

const yang = await readFile(path.join(root, "examples", "oven.yang"), "utf8");
const embeddedYang = JSON.stringify(yang).replace(/</g, "\\u003c");

const { outputFiles } = await build({
  entryPoints: [path.join(root, "src", "index.ts")],
  bundle: true,
  format: "iife",
  globalName: "YangEngine",
  target: "es2020",
  write: false,
  logLevel: "silent",
});
const engine = outputFiles[0].text;

let html = await readFile(template, "utf8");
// Use replacement functions: a plain string would interpret $&/$' sequences
// present in the generated code.
html = html
  .replace("/*__ENGINE__*/", () => engine)
  .replace("/*__YANG__*/", () => embeddedYang);
if (html.includes("/*__ENGINE__*/") || html.includes("/*__YANG__*/")) {
  throw new Error(
    "Failed to inject the engine bundle or the YANG source into the template",
  );
}
await writeFile(output, html);
console.log(
  `Wrote ${path.relative(root, output)} (${(html.length / 1024).toFixed(0)} kB)`,
);

// The ES-module example (examples/browser-usage.html) imports the engine over
// HTTP. dist/index.js keeps bare specifiers (e.g. the CJS "xpath" package) that
// a browser cannot resolve, so it ships its own bundled ESM artifact instead.
const { outputFiles: browserFiles } = await build({
  entryPoints: [path.join(root, "src", "index.ts")],
  bundle: true,
  format: "esm",
  target: "es2020",
  write: false,
  logLevel: "silent",
});
const browserOutput = path.join(root, "dist", "browser.js");
await mkdir(path.dirname(browserOutput), { recursive: true });
await writeFile(browserOutput, browserFiles[0].text);
console.log(
  `Wrote ${path.relative(root, browserOutput)} (${(browserFiles[0].text.length / 1024).toFixed(0)} kB)`,
);
