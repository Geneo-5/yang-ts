#!/usr/bin/env node
/**
 * Stage 12 fields/depth probe — opt-in, never in the default gate.
 *
 * Exercises the engine's listing shape against the running stack for the shared
 * example-jukebox model: seed one artist, then read the library container with
 * the engine-built `fields=example-jukebox:artist(name)` expression (RFC 8040
 * §4.8.3) and with `depth=1` (RFC 8040 §4.8.2 / §B.3.2), recording what each
 * server actually does — honored, ignored, or §B.3.2 no-entries shape — never
 * assumed. Cleanup deletes the artist (jetconf: staging + conf-commit).
 *
 * Jetconf specifics (recorded, never assumed): reads go to the running root
 * (/restconf_running — container staging reads crash its staging path); writes
 * go to the staging root (/restconf) followed by jetconf:conf-commit.
 * FreeCONF is answered-but-broken at root and is skipped with its reason.
 *
 * Usage:
 *   tests/interop/certs/generate-test-pki.sh   # once
 *   npm run build                                # engine from src -> dist
 *   INTEROP_SERVERS="jetconf=https://127.0.0.1:18443,clixon=https://127.0.0.1:18444" \
 *     node tests/interop/listing-probe.mjs
 *
 * INTEROP_SERVERS is a comma-separated name=origin list (https origins).
 * Exit 0 when every tested server records a fields outcome and a depth outcome,
 * 1 otherwise, 2 when certs are missing or no servers are named.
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

const {
  createRestconfGetRequest,
  createRestconfAddRequest,
  createRestconfDeleteRequest,
} = await import("../../dist/restconf/paths.js");

const ARTIST = "Stage12 Fields Artist";
const JUKEBOX_MODULE = "example-jukebox";
const LIBRARY = [
  { module: JUKEBOX_MODULE, name: "jukebox" },
  { module: JUKEBOX_MODULE, name: "library" },
];
const ARTIST_PATH = [
  ...LIBRARY,
  {
    module: JUKEBOX_MODULE,
    name: "artist",
    keys: [{ name: "name", value: ARTIST }],
  },
];

const SERVER_WIRING = {
  jetconf: {
    runningRoot: "/restconf_running",
    writeRoot: "/restconf",
    // Container-level reads crash jetconf 0.3.6 (AttributeError in node_get_ii —
    // connection dropped, staging AND running paths). Recorded, never worked around:
    // fields/depth outcomes for jetconf are recorded as crashes, not faked.
    containerCrash:
      "container read crashes jetconf 0.3.6 (AttributeError in node_get_ii — connection dropped, staging and running paths) — recorded, never worked around",
    commit: async (origin) => {
      const res = await rawFetch(
        `${origin}/restconf/operations/jetconf:conf-commit`,
        {
          method: "POST",
          headers: { accept: "application/yang-data+json" },
        },
      );
      return res.status;
    },
  },
  clixon: { runningRoot: "/restconf", writeRoot: "/restconf", commit: null },
};

const SKIP_REASON = {
  freeconf:
    "answered-but-broken at root (every probe 500 — demo wiring gap, car model not the shared one) — listing not testable honestly",
};

const raw = process.env.INTEROP_SERVERS ?? "";
const servers = [];
if (raw.trim()) {
  for (const pair of raw.split(",")) {
    const at = pair.indexOf("=");
    if (at < 1)
      throw new Error(`INTEROP_SERVERS entry needs name=origin, got "${pair}"`);
    servers.push({
      name: pair.slice(0, at).trim(),
      origin: pair
        .slice(at + 1)
        .trim()
        .replace(/\/$/, ""),
    });
  }
}
if (servers.length === 0) {
  console.error(
    'set INTEROP_SERVERS="name=https://origin,..." (one entry per running server)',
  );
  process.exit(2);
}

const localMemberName = (member) => {
  const colon = member.indexOf(":");
  return colon <= 0 ? member : member.slice(colon + 1);
};

function artistMember(body) {
  if (typeof body !== "object" || body === null || Array.isArray(body))
    return { shape: "not-an-object" };
  for (const [member, value] of Object.entries(body)) {
    if (localMemberName(member) === "artist")
      return { shape: Array.isArray(value) ? "array" : typeof value, value };
  }
  for (const value of Object.values(body)) {
    if (typeof value !== "object" || value === null || Array.isArray(value))
      continue;
    for (const [member, nested] of Object.entries(value)) {
      if (localMemberName(member) === "artist")
        return {
          shape: Array.isArray(nested) ? "array" : typeof nested,
          value: nested,
        };
    }
  }
  return { shape: "absent" };
}

const matrix = [];
for (const { name, origin } of servers) {
  const wiring = SERVER_WIRING[name];
  const row = {
    name,
    origin,
    answered: false,
    fields: null,
    depth: null,
    error: null,
  };
  if (!wiring) {
    row.skipped = true;
    row.reason = SKIP_REASON[name] ?? "no wiring recorded for this server";
    matrix.push(row);
    continue;
  }
  try {
    // Seed one artist (pre-flight delete first — stale-state cleanup).
    try {
      const stale = createRestconfDeleteRequest(ARTIST_PATH, wiring.writeRoot);
      await rawFetch(`${origin}${stale.path}`, {
        method: "DELETE",
        headers: { accept: "application/yang-data+json" },
      });
      if (wiring.commit) await wiring.commit(origin);
    } catch {
      /* stale-state cleanup — errors swallowed, recorded by the seed result */
    }

    const add = createRestconfAddRequest(
      LIBRARY,
      { module: JUKEBOX_MODULE, name: "artist", data: { name: ARTIST } },
      wiring.writeRoot,
    );
    const seed = await rawFetch(`${origin}${add.path}`, {
      method: "POST",
      headers: {
        "content-type": "application/yang-data+json",
        accept: "application/yang-data+json",
      },
      body: JSON.stringify(add.body),
    });
    row.seeded = seed.status;
    if (wiring.commit) row.commit = await wiring.commit(origin);

    // fields read — engine-built expression, raw fetch (records what the server does with it).
    try {
      const fieldsReq = createRestconfGetRequest(LIBRARY, wiring.runningRoot, {
        fields: "example-jukebox:artist(name)",
      });
      const fieldsRes = await rawFetch(`${origin}${fieldsReq.path}`, {
        headers: { accept: "application/yang-data+json" },
      });
      const fieldsBody = await fieldsRes.json().catch(() => null);
      const fieldsMember = artistMember(fieldsBody);
      row.fields = {
        status: fieldsRes.status,
        shape: fieldsMember.shape,
        entries: Array.isArray(fieldsMember.value)
          ? fieldsMember.value.length
          : null,
        keysSeen: Array.isArray(fieldsMember.value)
          ? [
              ...new Set(
                fieldsMember.value.flatMap((entry) =>
                  typeof entry === "object" && entry
                    ? Object.keys(entry).map(localMemberName)
                    : [],
                ),
              ),
            ].sort()
          : null,
      };
    } catch (error) {
      row.fields = wiring.containerCrash
        ? { status: "transport", crash: wiring.containerCrash }
        : {
            status: "transport",
            error: error instanceof Error ? error.message : String(error),
          };
    }

    // depth=1 read — engine-built query, raw fetch.
    try {
      const depthReq = createRestconfGetRequest(LIBRARY, wiring.runningRoot, {
        depth: 1,
      });
      const depthRes = await rawFetch(`${origin}${depthReq.path}`, {
        headers: { accept: "application/yang-data+json" },
      });
      const depthBody = await depthRes.json().catch(() => null);
      const depthMember = artistMember(depthBody);
      row.depth = {
        status: depthRes.status,
        shape: depthMember.shape,
        entries: Array.isArray(depthMember.value)
          ? depthMember.value.length
          : null,
      };
    } catch (error) {
      row.depth = wiring.containerCrash
        ? { status: "transport", crash: wiring.containerCrash }
        : {
            status: "transport",
            error: error instanceof Error ? error.message : String(error),
          };
    }

    // Cleanup.
    try {
      const del = createRestconfDeleteRequest(ARTIST_PATH, wiring.writeRoot);
      const delRes = await rawFetch(`${origin}${del.path}`, {
        method: "DELETE",
        headers: { accept: "application/yang-data+json" },
      });
      row.deleted = delRes.status;
      if (wiring.commit) await wiring.commit(origin);
    } catch (error) {
      row.deleteError = error instanceof Error ? error.message : String(error);
    }

    row.answered = Boolean(row.fields && row.depth);
  } catch (error) {
    row.error = error instanceof Error ? error.message : String(error);
  }
  matrix.push(row);
}

for (const row of matrix) {
  if (row.skipped) {
    console.log(`SKIP        ${row.name.padEnd(10)} ${row.reason}`);
    continue;
  }
  const describe = (outcome) => {
    if (!outcome) return "—";
    if (outcome.crash)
      return `transport(crash: ${outcome.crash.split(" — ")[0]})`;
    if (outcome.error) return `transport(${outcome.error})`;
    return `${outcome.status}/${outcome.shape}(${outcome.entries ?? "—"})`;
  };
  const fields = row.fields
    ? `fields=${describe(row.fields)}${row.fields.keysSeen ? ` keys=[${row.fields.keysSeen.join(",")}]` : ""}`
    : "fields=—";
  const depth = row.depth ? `depth=${describe(row.depth)}` : "depth=—";
  console.log(
    `LISTING     ${row.name.padEnd(10)} seeded=${row.seeded ?? "—"} ${fields} ${depth}${row.error ? ` error=${row.error}` : ""}`,
  );
}
console.log(
  "\nlisting-matrix (recorded, never assumed — Stage 12 fields/depth, 10.4.9.10):",
);
console.log(JSON.stringify(matrix, null, 2));

const tested = matrix.filter((r) => !r.skipped);
const complete = tested.every((r) => r.fields && r.depth);
process.exit(complete ? 0 : 1);
