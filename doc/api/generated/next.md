# Next.js API — `yang-ts`

Stage 8.5 — the engine's Next.js deployment helpers, under `yang-ts/next`.

_Reference page generated from the commented sources by `scripts/build-api-docs.mjs` (via `npm run docs:generated`). Narratives: [next.md](../next.md). Contract report: see `doc/api/`._

## Interfaces

### ResolvedYangRuntimeConfig

`@public` · Interface

```ts
export interface ResolvedYangRuntimeConfig
```

Runtime configuration resolved against the defaults.

| Member | Type | Description |
| --- | --- | --- |
| `restconfOrigin` | string | Canonical origin (always present). |
| `restconfRoot` | string | Absolute API root, trailing slash stripped (absent = `/restconf`). |
| `schemaUrl?` | string \| undefined | Route-aware schema URL (absent when the file carries none). |

### WithYangEngineOptions

`@public` · Interface

```ts
export interface WithYangEngineOptions
```

Options for {@link withYangEngine}.

| Member | Type | Description |
| --- | --- | --- |
| `basePath?` | string \| undefined | The site is served under a sub-path (device or gateway): applied to `basePath` and, when the caller did not point assets elsewhere, to `assetPrefix`. Explicit caller values are never overridden. |
| `trailingSlash?` | boolean \| undefined | Forwarded only when the caller did not set the key — no implicit default: an omitted option keeps Next.js's own default (`false`). |

### YangNextConfig

`@public` · Interface

```ts
export interface YangNextConfig
```

Next.js config shape accepted by {@link withYangEngine} (any key passes through).

| Member | Type | Description |
| --- | --- | --- |
| `[key: string]: unknown;` | — | Any Next.js config key passes through unchanged. |
| `assetPrefix?` | string \| undefined | Asset prefix; defaulted from basePath when the caller leaves it unset. |
| `basePath?` | string \| undefined | URL prefix propagated to basePath/assetPrefix by withYangEngine. |
| `env?` | { [key: string]: unknown; } \| undefined | Environment variables; NEXT_PUBLIC_BASE_PATH is inlined here when basePath propagates. |
| `images?` | { [key: string]: unknown; unoptimized?: boolean \| undefined; } | Image optimizer settings; forced to `{ unoptimized: true }` by withYangEngine. |
| `output?` | string \| undefined | Next.js output mode; forced to "export" by withYangEngine. |

### YangRuntimeConfig

`@public` · Interface

```ts
export interface YangRuntimeConfig
```

Validated runtime configuration (origin / root / schema URL).

| Member | Type | Description |
| --- | --- | --- |
| `restconfOrigin?` | string \| undefined | Canonical origin (scheme://host[:port]); absent = the page's own origin. |
| `restconfRoot?` | string \| undefined | Absolute path, trailing slash stripped; absent = `/restconf`. |
| `schemaUrl?` | string \| undefined | Relative → prefixed through `yangAssetUrl`; absolute → kept as-is (http(s) only). |

### YangRuntimeConfigOptions

`@public` · Interface

```ts
export interface YangRuntimeConfigOptions
```

Options for {@link loadYangRuntimeConfig}.

| Member | Type | Description |
| --- | --- | --- |
| `basePath?` | string | Drives the default file URL; absent = the inlined `NEXT_PUBLIC_BASE_PATH`. |
| `fetchImpl?` | typeof fetch | Injected fetch (tests, custom transports); defaults to the ambient one. |
| `origin?` | string | Explicit origin — wins over the file, which wins over `location.origin`. |

## Functions

### loadYangRuntimeConfig

`@public` · Function

```ts
export declare function loadYangRuntimeConfig(url?: string, options?: YangRuntimeConfigOptions): Promise<ResolvedYangRuntimeConfig>;
```

Fetch and resolve the runtime config file against the defaults.

| Parameter | Description |
| --- | --- |
| `url` | Optional explicit config-file URL; absent = the inlined `yangAssetUrl("yang-config.json", { basePath })`. |
| `options` | Injected fetch, basePath override and explicit origin; absent = ambient fetch + inlined basePath + browser origin. |

**Returns:** Resolved config: `restconfOrigin` always present, `restconfRoot` defaults to `/restconf`, `schemaUrl` absent when the file carries none.

### parseYangRuntimeConfig

`@public` · Function

```ts
export declare function parseYangRuntimeConfig(value: unknown): YangRuntimeConfig;
```

Validate and normalize a raw runtime-config object.

| Parameter | Description |
| --- | --- |
| `value` | Raw parsed JSON (any shape) to validate. |

**Returns:** Normalized config: absent keys stay absent; origins canonicalized, roots made absolute and trailing-slash-free, schema URLs routed through `yangAssetUrl`.

### withYangEngine

`@public` · Function

```ts
export declare function withYangEngine(nextConfig?: YangNextConfig | undefined, options?: WithYangEngineOptions): YangNextConfig;
```

Wire a static-export Next.js config for the engine (images unoptimized, basePath propagation).

| Parameter | Description |
| --- | --- |
| `nextConfig` | The caller's Next.js config; copied, never mutated in place. |
| `options` | `basePath` propagation and `trailingSlash` forwarding; absent = no propagation. |

**Returns:** A new config with `output: "export"`, `images.unoptimized: true` and propagated `basePath`/`assetPrefix`/`NEXT_PUBLIC_BASE_PATH`; everything else passes through untouched.

### yangAssetUrl

`@public` · Function

```ts
export declare function yangAssetUrl(path: string, options?: {
    basePath?: string | undefined;
}): string;
```

Stage 8.5 — `yangAssetUrl(path, { basePath? })`: basePath-aware asset URLs for the static export. Fed by `withYangEngine({ basePath })` through the non-secret `NEXT_PUBLIC_BASE_PATH` inline (literal access only — Next.js inlines that exact expression, not bracket access); an explicit `basePath` option overrides the inlined value (tests, non-Next hosts). Takes a path relative to `public/` and returns `<basePath>/<path>` with no scheme or origin — no double slash; an empty basePath gives `/<path>`. An absolute `http(s)://` or protocol-relative URL passes through untouched.

| Parameter | Description |
| --- | --- |
| `path` | Asset path relative to `public/`; absolute `http(s)://` and protocol-relative URLs pass through untouched. |
| `options` | `basePath` override; absent = the inlined `NEXT_PUBLIC_BASE_PATH` (empty off-Next hosts). |

**Returns:** `<basePath>/<path>` with no double slash; absolute URLs returned unchanged.

## Classes

### YangRuntimeConfigError

`@public` · Class

```ts
export declare class YangRuntimeConfigError extends Error
```

Typed error naming the offending runtime-config key.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | (message: string) | Constructs a new instance of the `YangRuntimeConfigError` class |
