# Rousette demo

A real RESTCONF server — **CESNET/rousette** (cleartext HTTP/2, sysrepo-backed) —
and a small static site that talks to it through the yang-ts engine. It exists to
show what the engine can do against a live server: discovery, a live schema fetch
compiled in the browser into a form model, read-only state fields rendered from
that model, a live notification stream, and — once you sign in — real read/write
configuration, RPC invocation and the heating thread behind it.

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
  applied by `/opt/prefix/bin/sysrepocfg -f json -E /etc/sysrepo/data/nacm-init.json`
  between the install and the rousette launch (a single merge pass — per-leaf `-S`
  calls apply separately and leave rules half-built).
- The **oven plugin** (sysrepo's own `examples/plugin/oven.c`, built with the
  image and installed via `sysrepo-plugind -P`) runs alongside rousette as
  `sysrepo-plugind -d`: it heats/cools the oven (50°/s up, 20°/s down, floor 25°),
  populates `oven-state` (temperature + food-inside), answers `insert-food` /
  `remove-food` and sends `oven-ready` when the configured temperature is reached.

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

## Authentication and policy

Two rule-lists, **anonymous first** (rousette validates only the first entry):

- **Anonymous** (`yangnobody`) — read on `/oven:oven` and `/oven:oven-state`,
  read on the YANG Library's `module/location` leaf (schema serving), read on the
  `oven-ready` notification; wildcard deny last.
- **oven-admins** (`oven-admin`, via PAM — image user `oven-admin` / `oven-demo`,
  demo-only, **not for production**) — read+write on `/oven:oven`, read on
  `/oven:oven-state` and the schema location, exec on all oven RPCs, read on the
  `oven-ready` notification; wildcard deny last.

Global defaults are deny (`read/write/exec-default: deny`, external groups off).
rousette authenticates Basic credentials via PAM (service file `/etc/pam.d/rousette`,
`pam_unix`); wrong password → 401, anonymous PATCH → 403.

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
- `oven-state` is populated by the **oven plugin** ( heating thread + state
  provider ) — anonymous reads see the live temperature and `food-inside`.
- `oven-ready` fires from the heating thread when the configured temperature is
  reached — anonymous subscribers receive it on the stream (exec stays locked).
- PATCH and RPCs work for the authenticated account (`oven-admin`): config writes
  merge into Running, `insert-food` / `remove-food` answer through the plugin,
  and `insert-food` with `time: on-oven-ready` queues the food until the oven is
  ready. Anonymous access stays read-only — PATCH → 403, RPC exec → 403.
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
