// Stage 10.5.5 — delegates to the shipped audit (`yang-browser-engine
// check-export`) so the repo gate and the CLI share one implementation.
import path from "node:path";
import { auditStaticExport, DEFAULT_CHUNK_BUDGET_BYTES } from "../dist/bin/export-audit.js";

const output = path.resolve("examples/next-static/out");
const basePath = (process.env.NEXT_PUBLIC_BASE_PATH ?? "").replace(/\/+$/, "");

const result = await auditStaticExport(output, { basePath: basePath || undefined });
console.log(`Static export is server-free; dynamic engine chunk ${(result.engineChunkBytes / 1024).toFixed(1)} KiB / ${DEFAULT_CHUNK_BUDGET_BYTES / 1024} KiB budget.`);
