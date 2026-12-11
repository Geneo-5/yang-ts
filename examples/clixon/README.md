# Clixon demo

A real RESTCONF server — **clicon/clixon 7.9.0** — and a small static site that
talks to it through the yang-ts engine. It exists to show what the engine can do
against a live server: discovery, compile of the server's own library model, and
a multi-leaf read/edit cycle with generated form fields.

This is a **demo**, not part of CI. Images are built and verified by hand; they
are not exercised by the gate.

## Transport divergence

The Stage 12 interop stack uses mTLS (client certificates) because that is what
the servers expect. A browser cannot do mTLS, so this demo uses **plain HTTP**:
Caddy serves the site and proxies `/restconf` to Clixon on plain HTTP/1.1.
Clixon answers HTTP/1.1 by default over plain HTTP — `CLICON_RESTCONF_HTTP2_PLAIN=true`
did not make it speak plain h2 (frame-parse errors in both Caddy and the
container), so no h2c transport is configured. Identity headers are omitted
(`auth-type: none` requires the `clixon-restconf:allow-auth-none` feature, enabled
in `clixon.xml`).

## Build and run

```sh
# 1. Build the site (bundles the engine from this repo + the pinned library)
node scripts/build-demo-site.mjs clixon

# 2. Build the image (server + Caddy + built site)
docker build -t yang-ts-demo-clixon examples/clixon

# 3. Run it
docker run -d --name yang-ts-demo-clixon -p 18082:80 yang-ts-demo-clixon
# or: docker compose -f examples/clixon/compose.yml up --build

# 4. Open http://127.0.0.1:18082
```

The deb ships **no demo model** — only the server library (`clixon-config` +
`clixon-restconf` + `clixon-autocli` + `clixon-lib` + `ietf-*`). The site embeds
the whole library and edits six safe leaves of the server's own configuration,
each rendered as a `YangField` generated from the compiled model:
`CLICON_CLI_TAB_MODE` (int8, default 8), `CLICON_EVENT_SELECT` (bool, default false),
`CLICON_LOG_STRING_LIMIT` (uint32, default 0), `CLICON_CLI_LINESCROLLING` (int32,
default 1), `CLICON_VALIDATE_TARGET_STATE` (bool, default true),
`CLICON_NACM_AUTOCLI` (bool, default false). Discovery lists every feature-declaring
module in a scrollable table; the bootstrap PUT carries the three mandatory leaves
plus every demo leaf (drafted value, else the read value, else the yang default).
The model is made servable
by copying `clixon-config@2026-06-01.yang` into `/yang-main` (the Stage 12
main-dir pattern) — imports still resolve from the untouched library.

## What is recorded (Clixon 7.9.0 gaps)

- The leaf instance does not exist at startup — RFC 8040 §4.6 refuses a PATCH on
  a missing instance, so the site bootstraps once with a raw PUT carrying the
  three mandatory leaves (`CLICON_BACKEND_PIDFILE`, `CLICON_SOCK`,
  `CLICON_XMLDB_DIR`) plus the demo leaf, then PATCHes thereafter.
- Stage 12 record: `fields` honored (projected key returned), `depth` NOT honored
  (`?depth=1` → 404, `?depth=2` → empty container, `?depth=unbounded` → full).
- XML flavor answered ✓ (Stage 12).
- Leaf edits answer on the wire (204) and re-read reflects the new value; whether
  the running server applies them live beyond the datastore is recorded honestly —
  config is typically startup-applied.
- RPCs exist in the library (`clixon-lib:debug`, `ping`, `stats`, `commit`,
  `process-control`, …) but are not offered — they are server-admin operations
  (process management, commit), not safe demo targets.

## Maintenance

The site imports the engine from this repo (`../../../src/index.ts`), so rebuilding
the site picks up engine evolution. The library is delivered at build time from the
pinned clixon deb (same route as the Dockerfile) — never vendored into the repo.
Rebuild the image when the engine or the server changes.
