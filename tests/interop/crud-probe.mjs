#!/usr/bin/env node
/**
 * Stage 12 CRUD probe — opt-in, never in the default gate.
 *
 * Runs the engine's RESTCONF client against the running stack over mTLS and
 * records honest per-server facts for the shared example-jukebox model:
 * baseline root read, one artist lifecycle (pre-flight delete → POST → GET →
 * HEAD → DELETE → GET-expect-404), plus the server-specific wiring that the
 * engine does not model (Jetconf's staging commit). Any HTTP response — even
 * an error — counts as "answered"; only a transport failure does not.
 *
 * Jetconf specifics (recorded, never assumed): reads of containers crash its
 * staging path (0.3.6, AttributeError/UnboundLocalError — connection dropped),
 * so container reads use the running root (/restconf_running) and entry reads
 * work there; writes go through the staging root (/restconf) followed by the
 * jetconf:conf-commit operation. conf-start answers 400 operation-not-supported
 * (no handler in 0.3.6) and is recorded as a gap, never worked around.
 *
 * Usage:
 *   tests/interop/certs/generate-test-pki.sh   # once
 *   npm run build                                # engine from src -> dist
 *   INTEROP_SERVERS="jetconf=https://127.0.0.1:18443,clixon=https://127.0.0.1:18444" \
 *     node tests/interop/crud-probe.mjs
 *
 * INTEROP_SERVERS is a comma-separated name=origin list (https origins).
 * Rousette is absent by design (heavy source build — recorded capability gap).
 * FreeCONF is answered-but-broken at root (500s — demo wiring gap) and is
 * skipped with its reason recorded, never faked.
 * Exit 0 when every tested server completes the cycle, 1 otherwise, 2 when
 * certs are missing or no servers are named.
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
const rawFetch = (url, init = {}) =>
  undiciFetch(url, { ...init, dispatcher: agent });
const fetchImpl = (url, init = {}) =>
  undiciFetch(url, { ...init, dispatcher: agent });

const { discoverRestconfRoot } =
  await import("../../dist/restconf/root-discovery.js");
const { createRestconfClient } = await import("../../dist/restconf/client.js");
const {
  createRestconfGetRequest,
  createRestconfAddRequest,
  createRestconfDeleteRequest,
} = await import("../../dist/restconf/paths.js");

const ARTIST = "Stage12 Probe Artist";
const JUKEBOX_MODULE = "example-jukebox";

// Per-server wiring. `runningRoot` is where container/entry GETs go; `writeRoot`
// is where POSTs go. Jetconf splits them (staging writes, running reads);
// Clixon serves everything from one root. `commit` is a server-specific raw
// step the engine does not model; `gaps` records what the server does not do.
const SERVER_WIRING = {
  jetconf: {
    runningRoot: "/restconf_running",
    writeRoot: "/restconf",
    commit: async (origin) => {
      const res = await rawFetch(
        `${origin}/restconf/operations/jetconf:conf-commit`,
        {
          method: "POST",
          headers: { accept: "application/yang-data+json" },
        },
      );
      return { status: res.status };
    },
    deleteArtist: async (client, origin, artistPath, writeRoot) => {
      const deleted = await client.send(
        createRestconfDeleteRequest(artistPath, writeRoot),
      );
      await wiringCommit(origin);
      return deleted.status;
    },
    gaps: [
      "conf-start answers 400 operation-not-supported (no handler in jetconf 0.3.6) — recorded, never worked around",
      "container-level staging reads crash (AttributeError/UnboundLocalError, connection dropped) — reads use the running root",
    ],
  },
  clixon: {
    runningRoot: "/restconf",
    writeRoot: "/restconf",
    deleteArtist: async (client, origin, artistPath, writeRoot) => {
      const deleted = await client.send(
        createRestconfDeleteRequest(artistPath, writeRoot),
      );
      return deleted.status;
    },
    gaps: [],
  },
};

async function wiringCommit(origin) {
  const res = await rawFetch(
    `${origin}/restconf/operations/jetconf:conf-commit`,
    {
      method: "POST",
      headers: { accept: "application/yang-data+json" },
    },
  );
  return { status: res.status };
}

const SKIP_REASON = {
  freeconf:
    "answered-but-broken at root (every probe 500 — demo wiring gap, car model not the shared one) — cycle not testable honestly",
};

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

const libraryPath = [
  { module: JUKEBOX_MODULE, name: "jukebox" },
  { module: JUKEBOX_MODULE, name: "library" },
];
const artistPath = [
  ...libraryPath,
  {
    module: JUKEBOX_MODULE,
    name: "artist",
    keys: [{ name: "name", value: ARTIST }],
  },
];

let failures = 0;
const matrix = [];
for (const { name, origin } of servers) {
  const row = {
    name,
    origin,
    answered: false,
    completed: false,
    steps: {},
    gaps: [],
    error: null,
  };
  matrix.push(row);

  if (SKIP_REASON[name]) {
    row.gaps.push(SKIP_REASON[name]);
    row.answered = true; // discovery answers; the cycle is not testable honestly
    console.log(`SKIP    ${name.padEnd(10)} ${SKIP_REASON[name]}`);
    continue;
  }
  const wiring = SERVER_WIRING[name];
  if (!wiring) {
    row.error = `no wiring recorded for "${name}" — add it to SERVER_WIRING or SKIP_REASON`;
    failures += 1;
    console.log(`MISS    ${name.padEnd(10)} ${row.error}`);
    continue;
  }
  row.gaps.push(...wiring.gaps);

  try {
    const root = await discoverRestconfRoot({ baseUrl: origin, fetchImpl });
    row.root = root;
    const client = createRestconfClient({ baseUrl: origin, fetchImpl });

    // Baseline: the discovered root document answers (any status counts as answered).
    // Raw fetch of the discovered root — the engine's empty-path builder targets
    // <root>/data, which jetconf crashes on by design (gap), and capability-probe
    // already pins the root read the same way.
    try {
      const baseline = await rawFetch(new URL(root, origin).toString(), {
        headers: { accept: "application/yang-data+json" },
      });
      row.steps.baseline = baseline.status;
    } catch (error) {
      row.steps.baseline = `transport(${error instanceof Error ? error.message : String(error)})`;
    }

    // Pre-flight delete (stale state from a previous run must not fail the cycle).
    try {
      await wiring.deleteArtist(client, origin, artistPath, wiring.writeRoot);
    } catch {
      /* stale-state cleanup — any answer is fine */
    }

    // POST (staging for jetconf, direct for clixon).
    try {
      const posted = await client.send(
        createRestconfAddRequest(
          libraryPath,
          {
            module: JUKEBOX_MODULE,
            name: "artist",
            data: { name: ARTIST },
          },
          wiring.writeRoot,
        ),
      );
      row.steps.post = posted.status;
    } catch (error) {
      row.steps.post =
        error && typeof error === "object" && "status" in error
          ? error.status
          : null;
    }

    // Jetconf persists through its staging commit (raw — not engine surface).
    if (wiring.commit) {
      try {
        row.steps.commit = (await wiringCommit(origin)).status;
      } catch (error) {
        row.steps.commit = `transport(${error instanceof Error ? error.message : String(error)})`;
      }
    }

    // GET (running root — container reads crash jetconf's staging path).
    try {
      const got = await client.send(
        createRestconfGetRequest(artistPath, wiring.runningRoot),
      );
      row.steps.get = got.status;
      try {
        const body = await got.json();
        const artists =
          body && typeof body === "object"
            ? body[`${JUKEBOX_MODULE}:artist`]
            : undefined;
        row.steps.getName =
          Array.isArray(artists) && artists[0] && typeof artists[0] === "object"
            ? (artists[0].name ?? null)
            : null;
      } catch {
        row.steps.getName = "<unreadable body>";
      }
    } catch (error) {
      row.steps.get =
        error && typeof error === "object" && "status" in error
          ? error.status
          : null;
    }

    // HEAD.
    try {
      const head = await client.send({
        ...createRestconfGetRequest(artistPath, wiring.runningRoot),
        method: "HEAD",
      });
      row.steps.head = head.status;
    } catch (error) {
      row.steps.head =
        error && typeof error === "object" && "status" in error
          ? error.status
          : null;
    }

    // DELETE (staging + commit for jetconf; direct for clixon).
    try {
      row.steps.delete = await wiring.deleteArtist(
        client,
        origin,
        artistPath,
        wiring.writeRoot,
      );
    } catch (error) {
      row.steps.delete =
        error && typeof error === "object" && "status" in error
          ? error.status
          : null;
    }

    // GET again — expect 404.
    try {
      await client.send(
        createRestconfGetRequest(artistPath, wiring.runningRoot),
      );
      row.steps.getAfterDelete = 200; // unexpected: instance still readable
    } catch (error) {
      row.steps.getAfterDelete =
        error && typeof error === "object" && "status" in error
          ? error.status
          : null;
    }

    const cycleOk =
      row.steps.post !== null &&
      row.steps.post < 300 &&
      row.steps.get === 200 &&
      row.steps.getName === ARTIST &&
      row.steps.head !== null &&
      row.steps.head < 300 &&
      row.steps.delete !== null &&
      row.steps.delete < 300 &&
      row.steps.getAfterDelete === 404;
    row.answered = true;
    row.completed = cycleOk;
    if (!cycleOk) failures += 1;
  } catch (error) {
    row.answered = false;
    row.error = error instanceof Error ? error.message : String(error);
    failures += 1;
  }

  const steps = Object.entries(row.steps)
    .map(([k, v]) => `${k}=${v ?? "?"}`)
    .join(" ");
  console.log(
    `${row.completed ? "CYCLE" : row.answered ? "INCOMPLETE" : "MISS    "} ${name.padEnd(10)} ${steps}${row.error ? ` (${row.error})` : ""}`,
  );
}

console.log("\ncrud-matrix (recorded, never assumed — Stage 12.2(c)):");
console.log(JSON.stringify(matrix, null, 2));
process.exit(failures === 0 ? 0 : 1);
