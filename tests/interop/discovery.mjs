#!/usr/bin/env node
/**
 * Stage 12 red-first discovery probe — opt-in, never in the default gate.
 *
 * Answers a discovery request per running server: engine `discoverRestconfRoot`
 * (falls back to /restconf by design when host-meta is unreadable) followed by
 * the RFC 8527 NMDA probe (HEAD ietf-datastores:operational) through the engine
 * client. Any HTTP response — even an error — counts as "answered"; only a
 * transport failure fails the probe. Routed direct to the server (Node layer);
 * the browser layer goes through the reverse proxy and is a separate script.
 *
 * Usage:
 *   tests/interop/certs/generate-test-pki.sh   # once
 *   npm run build                                # engine from src -> dist
 *   INTEROP_SERVERS="jetconf=https://127.0.0.1:18443,clixon=https://127.0.0.1:8443" \
 *     node tests/interop/discovery.mjs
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
for (const { name, origin } of servers) {
  const row = { name, origin, root: null, probeStatus: null, answered: false };
  try {
    row.root = await discoverRestconfRoot({ baseUrl: origin, fetchImpl });
    const client = createRestconfClient({ baseUrl: origin, fetchImpl });
    try {
      const response = await client.send(
        createRestconfNmdaProbeRequest(row.root),
      );
      row.probeStatus = response.status;
    } catch (error) {
      // An error response still proves the server answered; only a transport
      // failure is a miss. RestconfRequestError carries the status.
      row.probeStatus =
        error && typeof error === "object" && "status" in error
          ? error.status
          : null;
    }
    row.answered = row.probeStatus !== null;
  } catch (error) {
    row.answered = false;
    row.error = error instanceof Error ? error.message : String(error);
  }
  if (!row.answered) failures += 1;
  console.log(
    `${row.answered ? "ANSWERED" : "MISS    "} ${name.padEnd(10)} root=${row.root ?? "?"} probe=${row.probeStatus ?? "transport-failure"}${row.error ? ` (${row.error})` : ""}`,
  );
}
process.exit(failures === 0 ? 0 : 1);
