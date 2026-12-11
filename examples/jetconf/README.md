# Jetconf demo

A real RESTCONF server — **CZ-NIC jetconf 0.3.6** with the **jukebox** backend —
and a small static site that talks to it through the yang-ts engine. It exists to
show what the engine can do against a live server: discovery, compile of the
embedded model, entry writes staged then committed, entry reads from the running
datastore.

This is a **demo**, not part of CI. Images are built and verified by hand; they
are not exercised by the gate.

## Transport divergence

The Stage 12 interop stack uses mTLS (client certificates) because that is what
the servers expect. A browser cannot do mTLS, so this demo uses **plain HTTP**:
Caddy terminates nothing, injects a TLS-style identity header
(`x-ssl-client-cn: demo-client`) as a production proxy would, and speaks
HTTP/2 cleartext (h2c) to Jetconf — which is HTTP/2-only. nginx cannot proxy
HTTP/2 upstream (`proxy_http_version` accepts only 1.0/1.1, verified against
nginx 1.27.1 source), which is why Caddy is used.

## Build and run

```sh
# 1. Build the site (bundles the engine from this repo + the pinned model)
node scripts/build-demo-site.mjs jetconf

# 2. Build the image (server + Caddy + built site)
docker build -t yang-ts-demo-jetconf examples/jetconf

# 3. Run it
docker run -d --name yang-ts-demo-jetconf -p 18081:80 yang-ts-demo-jetconf
# or: docker compose -f examples/jetconf/compose.yml up --build

# 4. Open http://127.0.0.1:18081
```

The site compiles the pinned `example-jukebox@2016-08-15.yang` model in the
browser (it is not served by the server — see gaps) and drives the server:
discovery → compile → add an artist → check → delete → conf-commit.

## What is recorded (Jetconf 0.3.6 gaps)

- Container-level reads crash (`AttributeError` in `node_get_ii`) — staging and
  running paths — so artists are checked per entry, never listed.
- Schema is not served over RESTCONF (404 on all paths) — the model is embedded
  and compiled in the page instead.
- `.well-known/host-meta` answers 404 — discovery falls back to `/restconf`.
- `conf-start` answers 400 `operation-not-supported` — writes commit via
  `jetconf:conf-commit` only.

## Maintenance

The site imports the engine from this repo (`../../../src/index.ts`), so rebuilding
the site picks up engine evolution. The model is delivered at build time from the
pinned jukebox-jetconf tarball (same commit as the Dockerfile ARG) — never
vendored into the repo. Rebuild the image when the engine or the server changes.
