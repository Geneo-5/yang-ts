# Next.js — `yang-browser-engine/next`

Build-time helpers for Next.js static exports. The engine itself never runs
at build time — these helpers wire its artifacts into a static site.

## Where to start

- **`withYangEngine`** — wraps a Next config so the engine's browser bundle is
  served and reachable from static pages (`YangNextConfig`,
  `WithYangEngineOptions`).
- **`yangAssetUrl`** — resolves the engine asset URL honoring the configured
  base path.
- **`parseYangRuntimeConfig` / `loadYangRuntimeConfig`** — parse and load the
  runtime config a static page consumes (`YangRuntimeConfig`,
  `ResolvedYangRuntimeConfig`, `YangRuntimeConfigError`).

Signature-level surface: [yang-browser-engine-next.api.md](./yang-browser-engine-next.api.md).
See [`../NEXTJS.md`](../NEXTJS.md) for the deployment walkthrough.
