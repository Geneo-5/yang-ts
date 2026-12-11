// Stage 10.5.5/10.5.6 — delegates to the shipped audit (`yang-browser-engine
// check-export`) so the repo gate and the CLI share one implementation. The
// example ships BOTH routers (app `/` + pages `/console`), so the build emits
// one lazy engine chunk per router — recorded here and in doc/NEXTJS.md §4.
import path from "node:path";
import {
  auditStaticExport,
  DEFAULT_CHUNK_BUDGET_BYTES,
} from "../dist/bin/export-audit.js";

const output = path.resolve("examples/next-static/out");
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");
const expectedChunks = 2;

const result = await auditStaticExport(output, {
  basePath: basePath || undefined,
  expectedChunks,
});
const sizes = result.engineChunks.map(
  (chunk) => `${(chunk.bytes / 1024).toFixed(1)} KiB`,
);
console.log(
  `Static export is server-free; dynamic engine chunks ${sizes.join(" + ")} / ${DEFAULT_CHUNK_BUDGET_BYTES / 1024} KiB each budget.`,
);
