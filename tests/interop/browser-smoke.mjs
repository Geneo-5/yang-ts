#!/usr/bin/env node
/**
 * Stage 12 browser smoke — opt-in, never in the default gate.
 *
 * Exercises the deployment shape recorded in ROADMAP.md (2026-12-08): the page
 * NEVER connects to a RESTCONF server directly — it goes through the reverse
 * proxy, which owns the page-facing protocol version and the CORS headers.
 * Each named server is reached as name=page-facing-origin (e.g. the proxy's
 * /freeconf prefix), never as the raw server.
 *
 * Per server, Chromium loads a minimal page served from a throwaway origin and
 * performs, from the page itself: discovery (GET the page-facing root), one
 * GET (the proven schema path through the proxy) and one edit (POST the root).
 * Any HTTP response counts as answered; a CORS rejection or a transport failure
 * is recorded, never faked. Jetconf and Clixon are NOT proxied (both answer
 * HTTP/2 only and this nginx build has no http_v2_module — recorded capability
 * gaps) and are printed as SKIP lines, never tested directly from the browser.
 *
 * Usage:
 *   tests/interop/certs/generate-test-pki.sh   # once (stack needs it)
 *   docker compose -f tests/interop/docker-compose.yml up -d
 *   INTEROP_BROWSER_SERVERS="freeconf=http://127.0.0.1:18080/freeconf" \
 *     node tests/interop/browser-smoke.mjs
 *
 * INTEROP_BROWSER_SERVERS is a comma-separated name=page-facing-origin list.
 * Exit 0 when every named server answers discovery with CORS and records GET +
 * edit, 1 otherwise, 2 when no servers are named or Playwright is unavailable.
 */
import { createServer } from "node:http";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
void here; // certs are owned by the stack, not by this probe

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)("playwright"));
} catch {
  console.error("playwright unavailable — npm ci first");
  process.exit(2);
}

const raw = process.env.INTEROP_BROWSER_SERVERS ?? "";
const servers = [];
if (raw.trim()) {
  for (const pair of raw.split(",")) {
    const at = pair.indexOf("=");
    if (at < 1)
      throw new Error(
        `INTEROP_BROWSER_SERVERS entry needs name=origin, got "${pair}"`,
      );
    servers.push({
      name: pair.slice(0, at).trim(),
      target: pair
        .slice(at + 1)
        .trim()
        .replace(/\/$/, ""),
    });
  }
}
if (servers.length === 0) {
  console.error(
    'set INTEROP_BROWSER_SERVERS="name=http://page-facing-origin,..." (one entry per proxied server)',
  );
  process.exit(2);
}

// Jetconf and Clixon are not proxied — printed as recorded skips, never tested.
const NOT_PROXIED = ["jetconf", "clixon"];
const named = new Set(servers.map((s) => s.name));
const skips = NOT_PROXIED.filter((n) => !named.has(n)).map((n) => ({
  name: n,
  reason:
    "not proxied (HTTP/2 only, nginx lacks http_v2_module — Node layer proven instead)",
}));

const PAGE = `<!doctype html>
<html><body><pre id="out">running…</pre><script>
(async () => {
  const target = new URLSearchParams(location.search).get("target");
  const result = { discovery: null, cors: null, get: null, edit: null, error: null };
  try {
    const disc = await fetch(target, { headers: { accept: "application/yang-data+json" } });
    result.discovery = disc.status;
    // The page cannot read Access-Control-Allow-Origin (not on the CORS safelist):
    // a successful fetch IS the CORS proof — a missing or duplicated header throws.
    result.cors = "enforced";
    const get = await fetch(target + "/schema/ietf-restconf.yang", { headers: { accept: "application/yang" } });
    result.get = get.status;
    const edit = await fetch(target, {
      method: "POST",
      headers: { "content-type": "application/yang-data+json", accept: "application/yang-data+json" },
      body: "{}",
    });
    result.edit = edit.status;
  } catch (e) {
    result.error = String(e && e.message ? e.message : e);
  }
  document.getElementById("out").textContent = JSON.stringify(result);
})();
</script></body></html>`;

const pageServer = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" });
  res.end(PAGE);
});
await new Promise((resolve) => pageServer.listen(0, "127.0.0.1", resolve));
const pageOrigin = `http://127.0.0.1:${pageServer.address().port}`;

const matrix = [];
let browser;
try {
  browser = await chromium.launch();
  for (const { name, target } of servers) {
    const page = await browser.newPage();
    const row = {
      name,
      target,
      answered: false,
      discovery: null,
      cors: null,
      get: null,
      edit: null,
      error: null,
    };
    try {
      await page.goto(`${pageOrigin}/?target=${encodeURIComponent(target)}`, {
        waitUntil: "domcontentloaded",
      });
      await page.waitForFunction(
        () => {
          const t = document.querySelector("#out")?.textContent ?? "";
          return t && !t.startsWith("running");
        },
        undefined,
        { timeout: 20000 },
      );
      const parsed = JSON.parse(await page.locator("#out").textContent());
      row.discovery = parsed.discovery;
      row.cors = parsed.cors;
      row.get = parsed.get;
      row.edit = parsed.edit;
      row.error = parsed.error;
      row.answered = parsed.discovery !== null;
    } catch (error) {
      row.error = error instanceof Error ? error.message : String(error);
    } finally {
      await page.close();
    }
    matrix.push(row);
  }
} finally {
  if (browser) await browser.close();
  pageServer.close();
}

for (const row of matrix) {
  const status = row.answered ? "BROWSER" : "INCOMPLETE";
  console.log(
    `${status.padEnd(11)} ${row.name.padEnd(10)} discovery=${row.discovery ?? "—"} cors=${row.cors ?? "—"} get=${row.get ?? "—"} edit=${row.edit ?? "—"}${row.error ? ` error=${row.error}` : ""}`,
  );
}
for (const skip of skips) {
  console.log(`SKIP        ${skip.name.padEnd(10)} ${skip.reason}`);
}
console.log(
  "\nbrowser-matrix (recorded, never assumed — Stage 12 browser layer):",
);
console.log(JSON.stringify({ servers: matrix, skips }, null, 2));

const tested = matrix.filter((r) => !r.skipped);
const complete = tested.every(
  (r) => r.answered && r.get !== null && r.edit !== null,
);
process.exit(complete ? 0 : 1);
