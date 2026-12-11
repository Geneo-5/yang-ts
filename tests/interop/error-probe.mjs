#!/usr/bin/env node
/**
 * Stage 12 error-mapping probe — opt-in, never in the default gate.
 *
 * Records honest per-server error facts against the running stack (never
 * assumed): engine root discovery, then raw probes — an unknown path, a bogus
 * query parameter, a DELETE on the root, a POST on the root, and an
 * If-Match with a bogus ETag taken from a real GET. Any HTTP response — even
 * an error — counts as "answered"; only a transport failure does not. Full
 * CRUD stays open: it needs a shared model loaded everywhere (recorded gap).
 *
 * Usage:
 *   npm run build                                # engine from src -> dist
 *   INTEROP_SERVERS="jetconf=https://127.0.0.1:18443,clixon=https://127.0.0.1:18444,freeconf=https://127.0.0.1:18445" \
 *     node tests/interop/error-probe.mjs
 *
 * INTEROP_SERVERS is a comma-separated name=origin list (https origins).
 * Exit 0 when every server answers every probe, 1 otherwise, 2 when certs are missing.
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

const looksLikeErrorsBody = (body) =>
  /ietf-restconf:errors|"errors"|error-app-tag|error-info/.test(body);

let failures = 0;
const matrix = [];
for (const { name, origin } of servers) {
  const row = {
    name,
    origin,
    answered: false,
    root: null,
    probes: {},
    error: null,
  };
  try {
    row.root = await discoverRestconfRoot({ baseUrl: origin, fetchImpl });
    const rootUrl = new URL(row.root, origin).toString();
    try {
      const baseline = await fetchImpl(rootUrl, {
        headers: { accept: "application/yang-data+json" },
      });
      const body = await baseline.text();
      row.probes["baseline-get"] = {
        status: baseline.status,
        contentType: baseline.headers.get("content-type") ?? "",
        errorsBody: looksLikeErrorsBody(body),
        etag: baseline.headers.get("etag") ?? null,
      };
    } catch (error) {
      row.probes["baseline-get"] = {
        transport: error instanceof Error ? error.message : String(error),
      };
    }
    try {
      const unknown = await fetchImpl(
        new URL("definitely-not-a-real-path", rootUrl).toString(),
        { headers: { accept: "application/yang-data+json" } },
      );
      const body = await unknown.text();
      row.probes["unknown-path"] = {
        status: unknown.status,
        contentType: unknown.headers.get("content-type") ?? "",
        errorsBody: looksLikeErrorsBody(body),
      };
    } catch (error) {
      row.probes["unknown-path"] = {
        transport: error instanceof Error ? error.message : String(error),
      };
    }
    try {
      const bogus = await fetchImpl(`${rootUrl}?bogus-param=1`, {
        headers: { accept: "application/yang-data+json" },
      });
      const body = await bogus.text();
      row.probes["bogus-query"] = {
        status: bogus.status,
        contentType: bogus.headers.get("content-type") ?? "",
        errorsBody: looksLikeErrorsBody(body),
      };
    } catch (error) {
      row.probes["bogus-query"] = {
        transport: error instanceof Error ? error.message : String(error),
      };
    }
    try {
      const del = await fetchImpl(rootUrl, {
        method: "DELETE",
        headers: { accept: "application/yang-data+json" },
      });
      const body = await del.text();
      row.probes["delete-root"] = {
        status: del.status,
        contentType: del.headers.get("content-type") ?? "",
        errorsBody: looksLikeErrorsBody(body),
      };
    } catch (error) {
      row.probes["delete-root"] = {
        transport: error instanceof Error ? error.message : String(error),
      };
    }
    try {
      const post = await fetchImpl(rootUrl, {
        method: "POST",
        headers: {
          accept: "application/yang-data+json",
          "content-type": "application/yang-data+json",
        },
        body: "{}",
      });
      const body = await post.text();
      row.probes["post-root"] = {
        status: post.status,
        contentType: post.headers.get("content-type") ?? "",
        errorsBody: looksLikeErrorsBody(body),
      };
    } catch (error) {
      row.probes["post-root"] = {
        transport: error instanceof Error ? error.message : String(error),
      };
    }
    try {
      const conditional = await fetchImpl(rootUrl, {
        headers: {
          accept: "application/yang-data+json",
          "if-match": '"bogus-etag"',
        },
      });
      const body = await conditional.text();
      row.probes["if-match-bogus"] = {
        status: conditional.status,
        contentType: conditional.headers.get("content-type") ?? "",
        errorsBody: looksLikeErrorsBody(body),
        baselineEtag: row.probes["baseline-get"]?.etag ?? null,
      };
    } catch (error) {
      row.probes["if-match-bogus"] = {
        transport: error instanceof Error ? error.message : String(error),
      };
    }
    const statuses = Object.values(row.probes).filter(
      (cell) => cell && !cell.transport,
    );
    row.answered = statuses.length >= 5;
  } catch (error) {
    row.answered = false;
    row.error = error instanceof Error ? error.message : String(error);
  }
  if (!row.answered) failures += 1;
  matrix.push(row);
  const fmt = (cell) =>
    !cell
      ? "?"
      : cell.transport
        ? `transport(${cell.transport})`
        : `${cell.status}${cell.errorsBody ? " errors-body" : ""}`;
  console.log(
    `${row.answered ? "ANSWERED" : "MISS    "} ${name.padEnd(10)} root=${row.root ?? "?"} unknown=${fmt(row.probes["unknown-path"])} bogus=${fmt(row.probes["bogus-query"])} delete=${fmt(row.probes["delete-root"])} post=${fmt(row.probes["post-root"])} if-match=${fmt(row.probes["if-match-bogus"])}${row.error ? ` (${row.error})` : ""}`,
  );
}
console.log("\nerror-matrix (recorded, never assumed — Stage 12.2(c)):");
console.log(JSON.stringify(matrix, null, 2));
process.exit(failures === 0 ? 0 : 1);
