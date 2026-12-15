# Next.js — `yang-browser-engine/next`

Build-time helpers for Next.js static exports. The engine itself never runs
at build time — these helpers wire its artifacts into a static site.

Reference (generated from the commented sources, signature-level):
[generated/next.md](./generated/next.md).

## Install

```sh
npm install yang-browser-engine next react react-dom
```

## The wiring, end to end

### 1. Wrap the config

`withYangEngine(config, options?)` wraps a Next config so the engine's browser
bundle is served and reachable from static pages (`YangNextConfig`,
`WithYangEngineOptions`).

### 2. Resolve the asset URL

`yangAssetUrl(config, path?)` resolves the engine asset URL honoring the
configured base path — use it for any `<script>`/`<link>` that points at the
bundle.

### 3. Parse the runtime config

`parseYangRuntimeConfig(text)` / `loadYangRuntimeConfig(path?)` parse and load
the runtime config a static page consumes (`YangRuntimeConfig`,
`ResolvedYangRuntimeConfig`, `YangRuntimeConfigError`).

## What is not here

- No server runtime — this is for static exports only.
- Conformance is **partial** in places — see
  [`../CONFORMANCE.md`](../CONFORMANCE.md) before trusting a row.

Signature-level surface: [yang-browser-engine-next.api.md](./yang-browser-engine-next.api.md).
See [`../NEXTJS.md`](../NEXTJS.md) for the deployment walkthrough.
