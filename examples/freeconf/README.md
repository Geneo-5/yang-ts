# FreeCONF demo

A real RESTCONF server — **freeconf/restconf** (car demo) — and a small static
site that talks to it through the yang-ts engine. It exists to show what the
engine can do against a live server: discovery, a live schema fetch compiled in
the browser into a form model, generated form fields, entry-level edits, root
RPCs rendered from the model, and a live notification stream.

This is a **demo**, not part of CI. Images are built and verified by hand; they
are not exercised by the gate.

## Transport divergence

The Stage 12 interop stack uses mTLS (client certificates) because that is what
the servers expect. A browser cannot do mTLS, so this demo uses **plain HTTP**:
Caddy serves the site and proxies `/restconf` to FreeCONF on plain HTTP. No
identity header is injected (FreeCONF answers without one).

## Build and run

```sh
# 1. Build the site (bundles the engine from this repo; extracts the pinned
#    car.yang from the freeconf/yang dependency into site/yang/ — gitignored)
node scripts/build-demo-site.mjs freeconf

# 2. Build the image (server + Caddy + built site)
docker build -t yang-ts-demo-freeconf examples/freeconf

# 3. Run it
docker run -d --name yang-ts-demo-freeconf -p 18083:80 yang-ts-demo-freeconf
# or: docker compose -f examples/freeconf/compose.yml up --build

# 4. Open http://127.0.0.1:18083
```

The car demo is **embedded in the Go binary** (`car.New()`,
`source.Dir("../../yang")`, `d.Add("car", api)` in `cmd/rc-test-server/main.go`),
but the server **serves the model live** at `/restconf/schema/car.yang` — the
site fetches it (falling back to the pinned embedded copy extracted by the
build script), compiles it in the browser into a form model, and renders form
fields and RPCs from that model. Loading another model would mean replacing the
demo's device wiring — forking the demo — a recorded capability gap, never
worked around.

## What is recorded (FreeCONF gaps)

- Root `/restconf` answers **500** with the demo-wiring message
  ("expected format: http://server/restconf[=device]/operation/module:path" —
  `findDevice` panics; the demo never calls `ServeDevices`) — discovery falls
  back to `/restconf` by design.
- Schema IS served: `/restconf/schema/car.yang` answers 200 with the real YANG
  (identical to the pinned embedded copy) — the site compiles it live.
- The hardwired demo device answers **200** at `/restconf/data/car` —
  `application/json`, not `application/yang-data+json` — with real data
  (speed, running, miles, oilLevel, lastRotation, four tires).
- PATCH on `speed` answers 200 and the re-read reflects the new value — live,
  verified (1000 → 250 → 1000).
- Entry-level paths answer 200 with the RFC 8040 `=` key syntax
  (`/data/car:tire=0`) — PATCH on `size` verified live (H15 → H20 → H15). The
  `/tire/0` form answers 404 server-side.
- Root RPCs answer live: `reset`, `rotateTires`, `replaceTires`, `start`,
  `stop` (204/empty) and `addOil` (returns `{"car:output":{"oilLevel":N}}`).
- The tire `replace` action answers 204 at `/data/car:tire=N/replace`.
- Notifications stream live: `GET /data/car:update` with
  `Accept: text/event-stream` answers SSE frames (`carStarted`, `carStopped`,
  …) — the site renders them in a scrollable log.
- Only the RFC 8040 root document fails; the car device itself works.

## Maintenance

The site imports the engine from this repo (`../../../src/index.ts`), so rebuilding
the site picks up engine evolution. The server is built from the pinned upstream
commit (same route as the Stage 12 Dockerfile) — never vendored into the repo.
Rebuild the image when the engine or the server changes.
