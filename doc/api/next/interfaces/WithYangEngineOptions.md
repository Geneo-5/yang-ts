[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [next](../README.md) / WithYangEngineOptions

# Interface: WithYangEngineOptions

Defined in: [next/config.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L27)

Stage 8.5 — the engine's Next.js deployment helpers, under `yang-browser-engine/next`.

## Properties

### basePath?

> `optional` **basePath?**: `string`

Defined in: [next/config.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L33)

The site is served under a sub-path (device or gateway): applied to
`basePath` and, when the caller did not point assets elsewhere, to
`assetPrefix`. Explicit caller values are never overridden.

***

### trailingSlash?

> `optional` **trailingSlash?**: `boolean`

Defined in: [next/config.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/config.ts#L38)

Forwarded only when the caller did not set the key — no implicit default:
an omitted option keeps Next.js's own default (`false`).
