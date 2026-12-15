#!/usr/bin/env node
/**
 * Stage 12 capability probe — opt-in, never in the default gate.
 *
 * Records honest per-server facts against the running stack (never assumed):
 * engine root discovery, then a direct GET of the discovered root with JSON
 * and XML Accept flavors, a HEAD, and the engine NMDA probe. Any HTTP response
 * — even an error — counts as "answered"; only a transport failure does not.
 *
 * Usage:
 *   npm run build                                # engine from src -> dist
 *   INTEROP_SERVERS="jetconf=https://127.0.0.1:18443,clixon=https://127.0.0.1:18444,freeconf=https://127.0.0.1:18445" \
 *     node tests/interop/capability-probe.mjs
 *
 * INTEROP_SERVERS is a comma-separated name=origin list (https origins).
 * Exit 0 when every server answers, 1 otherwise, 2 when certs are missing.
 */
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

// undici ships inside Node (CJS); ESM cannot import it by bare specifier.
const { Agent, fetch: undiciFetch } = createRequire(import.meta.url)("undici");

const here = path.dirname(fileURLToPath(import.meta.url));
const certsDir = path.join(here, "certs", "out");

let ca, cert, key;
try {
  ca = readFileSync(path.join(certsDir, "ca.pem"), "utf8");
  cert = readFileSync(path.join(certsDir, "client.pem"), "utf8");
  key = readFileSync(path.join(certsDir, "client.key"), "utf8");
} catch {
  console.error(
    "test PKI missing — run tests/interop/certs/generate-test-pki.sh first",
  );
  process.exit(2);
}

const agent = new Agent({ connect: { ca, cert, key, allowH2: true } });
const fetchImpl = (url, init = {}) =>
  undiciFetch(url, { ...init, dispatcher: agent });

const { discoverRestconfRoot } =
  await import("../../dist/restconf/root-discovery.js");
const { createRestconfClient } = await import("../../dist/restconf/client.js");
const { createRestconfNmdaProbeRequest } =
  await import("../../dist/restconf/paths.js");

const raw = process.env.INTEROP_SERVERS ?? "";
const servers = raw
  .split(",")
  .map((pair) => pair.trim())
  .filter(Boolean)
  .map((pair) => {
    const at = pair.indexOf("=");
    if (at < 1)
      throw new Error(`INTEROP_SERVERS entry needs name=origin, got "${pair}"`);
    return { name: pair.slice(0, at), origin: pair.slice(at + 1) };
  });
if (servers.length === 0) {
  console.error(
    'set INTEROP_SERVERS="name=https://origin,..." (one entry per running server)',
  );
  process.exit(2);
}

let failures = 0;
const matrix = [];
for (const { name, origin } of servers) {
  const row = {
    name,
    origin,
    answered: false,
    root: null,
    json: null,
    xml: null,
    head: null,
    nmda: null,
    error: null,
  };
  try {
    row.root = await discoverRestconfRoot({ baseUrl: origin, fetchImpl });
    const rootUrl = new URL(row.root, origin).toString();
    try {
      const json = await fetchImpl(rootUrl, {
        headers: { accept: "application/yang-data+json" },
      });
      row.json = {
        status: json.status,
        contentType: json.headers.get("content-type") ?? "",
      };
    } catch (error) {
      row.json = {
        error: error instanceof Error ? error.message : String(error),
      };
    }
    try {
      const xml = await fetchImpl(rootUrl, {
        headers: { accept: "application/yang-data+xml" },
      });
      row.xml = {
        status: xml.status,
        contentType: xml.headers.get("content-type") ?? "",
      };
    } catch (error) {
      row.xml = {
        error: error instanceof Error ? error.message : String(error),
      };
    }
    try {
      const head = await fetchImpl(rootUrl, { method: "HEAD" });
      row.head = { status: head.status };
    } catch (error) {
      row.head = {
        error: error instanceof Error ? error.message : String(error),
      };
    }
    const client = createRestconfClient({ baseUrl: origin, fetchImpl });
    try {
      const response = await client.send(
        createRestconfNmdaProbeRequest(row.root),
      );
      row.nmda = response.status;
    } catch (error) {
      row.nmda =
        error && typeof error === "object" && "status" in error
          ? error.status
          : null;
    }
    row.answered =
      row.nmda !== null ||
      row.json?.status !== undefined ||
      row.head?.status !== undefined;
  } catch (error) {
    row.answered = false;
    row.error = error instanceof Error ? error.message : String(error);
  }
  if (!row.answered) failures += 1;
  matrix.push(row);
  const fmt = (cell) =>
    cell === null || cell === undefined
      ? "?"
      : typeof cell === "number"
        ? String(cell)
        : cell.error
          ? `transport(${cell.error})`
          : `${cell.status} ${cell.contentType ?? ""}`.trim();
  console.log(
    `${row.answered ? "ANSWERED" : "MISS    "} ${name.padEnd(10)} root=${row.root ?? "?"} json=${fmt(row.json)} xml=${fmt(row.xml)} head=${fmt(row.head)} nmda=${fmt(row.nmda)}${row.error ? ` (${row.error})` : ""}`,
  );
}
console.log("\ncapability-matrix (recorded, never assumed — Stage 12.2(b)):");
console.log(JSON.stringify(matrix, null, 2));
process.exit(failures === 0 ? 0 : 1);
