[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [next](../README.md) / YangNextConfig

# Interface: YangNextConfig

Defined in: [next/config.ts:17](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L17)

Stage 8.5 — `withYangEngine(nextConfig)`: the Next.js configuration helper
for a static-export site that runs the whole YANG engine in the browser.

A build-time object transform with no `next` import (the helper stays a
plain function the config file can call from any version of Next.js):
it sets the export-only defaults the engine's deployment story needs,
refuses configs that contradict them (a conflicting setting would produce
an `out/` that silently requires a Node server), and passes everything
else through untouched — including `basePath`/`assetPrefix` the caller set.

The precompiled schema (`yang-browser-engine precompile`) and the module
worker (`spawnYangWorker`) need no further configuration: `public/` assets
and `new Worker(new URL(…))` are handled by the bundler — see doc/NEXTJS.md.

## Indexable

> \[`key`: `string`\]: `unknown`

Any Next.js config key passes through unchanged.

## Properties

### assetPrefix?

> `optional` **assetPrefix?**: `string`

Defined in: [next/config.ts:22](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L22)

***

### basePath?

> `optional` **basePath?**: `string`

Defined in: [next/config.ts:21](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L21)

***

### env?

> `optional` **env?**: `object`

Defined in: [next/config.ts:24](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L24)

#### Index Signature

\[`key`: `string`\]: `unknown`

***

### images?

> `optional` **images?**: `object`

Defined in: [next/config.ts:23](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L23)

#### Index Signature

\[`key`: `string`\]: `unknown`

#### unoptimized?

> `optional` **unoptimized?**: `boolean`

***

### output?

> `optional` **output?**: `string`

Defined in: [next/config.ts:20](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L20)
