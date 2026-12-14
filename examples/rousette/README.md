# Rousette demo

A real RESTCONF server — **CESNET/rousette** (cleartext HTTP/2, sysrepo-backed) —
and a small static site that talks to it through the yang-ts engine. It exists to
show what the engine can do against a live server: discovery, a live schema fetch
compiled in the browser into a form model, read-only state fields rendered from
that model, and a live notification stream.

This is a **demo**, not part of CI. The image is built and verified by hand; it is
not exercised by the gate.

## Transport divergence

Unlike FreeCONF (plain HTTP), rousette speaks **cleartext HTTP/2 only** — no TLS,
no HTTP/1.1 — and binds `[::1]:10080`. A browser cannot talk to it directly, so
this demo puts **Caddy in front**: it serves the site and proxies every backend
prefix (`/restconf*`, `/yang*`, `/streams*`, `/.well-known*`) to rousette with
`transport http { versions h2c }`, translating browser HTTP/1.1 into h2c.

## Build and run

```sh
# 1. Build the site (bundles the engine from this repo; copies our own
#    examples/oven.yang into site/yang/ — gitignored)
node scripts/build-demo-site.mjs rousette

# 2. Build the image (server + Caddy + built site). oven.yang lives at
#    examples/oven.yang (outside this folder), so the context is the REPO ROOT:
docker build -f examples/rousette/Dockerfile -t yang-ts-demo-rousette .

# 3. Run it
docker run -d --name yang-ts-demo-rousette -p 18084:80 yang-ts-demo-rousette
# or: docker compose -f examples/rousette/compose.yml up --build

# 4. Open http://127.0.0.1:18084
```

## What the image contains

Multi-stage build (all HEADs pinned in the Dockerfile, verified 2026-12-14):

- HowardHinnant/date v3.0.6 (`date::date-tz`, absent from bookworm) → libyang
  v6.4.13 → libyang-cpp v12 → nghttp2-asio 0.0.90 → sysrepo v5.2.27 →
  sysrepo-cpp v10 → rousette (HEAD) — installed into `/opt/prefix`.
- Runtime stage: `debian:bookworm-slim` + leaf runtime deps + the prefix + Caddy
  (copied from `caddy:2-alpine`) + the built site.
- `oven.yang` (ours) is registered with sysrepo at container startup
  (`sysrepoctl -i`) — modules live in shared memory, populated by install, not by
  scanning the repository yang dir. Its initial content (`turned-on: false`,
  `temperature: 180`) is passed at install time via `-I /etc/sysrepo/data/oven-init.json`
  (bare top-level tree, auto-detected as JSON from the extension): sysrepo stores it
  into startup, running and factory-default. A pre-placed `oven.startup` file would
  break the install — connect installs internal modules and fails with
  `Item already exists` if the persistent file is already there. The NACM policy is
  applied by `/opt/prefix/bin/nacm-init` (compiled from `nacm-init.cpp` against
  sysrepo-cpp) between the install and the rousette launch.

rousette's constructor refuses to start unless its own modules are installed with
the right revisions and features, so `start.sh` first installs them (features
attach to the immediately preceding `--install` via `--enable-feature`):

- `ietf-restconf@2017-01-26`, `ietf-restconf-monitoring@2017-01-26`,
  `ietf-yang-patch@2017-02-22`, `iana-if-type@2014-05-08`,
  `ietf-interfaces@2018-02-20`, `ietf-ip@2018-02-22`,
  `ietf-network-instance@2019-01-21`,
- `ietf-subscribed-notifications@2019-09-09` with features `encode-xml`,
  `encode-json`, `xpath`, `subtree`, `replay`,
- `ietf-restconf-subscribed-notifications@2019-11-17`,
- `ietf-yang-push@2019-09-09` with feature `on-change`,
- `rousette@2026-08-07`.

The oven install stays **last** (separate `sysrepoctl -i` call carrying `-I`).

## What is recorded (anonymous = read-only)

The opinionated NACM policy permits the anonymous `yangnobody` group exactly:

- read on `/oven` and `/oven-state` (config + state),
- read on the YANG Library's `module/location` leaf (schema serving),
- read on the `oven-ready` notification (subscribe + receive),
- everything else denied (wildcard deny last).

Consequences, by design:

- The site **discovers** (`.well-known/host-meta` → `/restconf`), **compiles**
  the live schema (`/yang/oven@2018-01-19`, YANG Library — not
  `/restconf/schema/`), **reads** config and state, and **subscribes** to
  notifications at `/streams/NETCONF/JSON`.
- Schema serving is revision-qualified only: bare `/yang/<moduleName>` answers
  404 for every module (rousette behavior, not oven-specific).
- Config reads go through the NMDA datastore grammar —
  `/restconf/ds/ietf-datastores:running/oven:oven` (Running) or
  `/restconf/ds/ietf-datastores:startup/oven:oven` (Startup) — because plain
  `/restconf/data/<module>:<node>` defaults to the **operational** datastore.
  State reads stay on the plain path (`/restconf/data/oven:oven-state`) since
  `oven-state` is `config false`.
- `oven-state` is populated by the device, not by install — the anonymous site
  sees an empty tree unless something writes it (RPCs are exec-denied).
- `oven-ready` only fires from the `insert-food` RPC, which anonymous access
  cannot exec — the stream connects (200, `text/event-stream`) but stays silent.
- PATCH, RPCs and the `establish-subscription` RPC are **recorded gaps** — the
  anonymous policy permits `read` only (data, schema, notification streaming).
  They are not worked around; a privileged session would be needed.
- Notification frames arrive wrapped in
  `{"ietf-restconf:notification": {"eventTime": …, <notification tree>}}` — the
  site parses defensively and shows the bubbled keys.
- `oven-state` leaves are `config false` — the site renders them read-only from
  the compiled model (`YangField` derives `readOnly` from the model itself).

## Maintenance

The site imports the engine from this repo (`../../../src/index.ts`), so rebuilding
the site picks up engine evolution. The server is built from the pinned upstream
HEADs (never vendored into the repo) — rebuild the image when the server or the
engine changes. The NACM policy and startup content are ours (in this folder) and
are reviewed like code.
