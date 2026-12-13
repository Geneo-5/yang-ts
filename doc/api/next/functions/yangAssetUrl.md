[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [next](../README.md) / yangAssetUrl

# Function: yangAssetUrl()

> **yangAssetUrl**(`path`, `options?`): `string`

Defined in: [next/asset-url.ts:12](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/asset-url.ts#L12)

Stage 8.5 — `yangAssetUrl(path, { basePath? })`: basePath-aware asset URLs
for the static export. Fed by `withYangEngine({ basePath })` through the
non-secret `NEXT_PUBLIC_BASE_PATH` inline (literal access only — Next.js
inlines that exact expression, not bracket access); an explicit
`basePath` option overrides the inlined value (tests, non-Next hosts).

Takes a path relative to `public/` and returns `<basePath>/<path>` with no
scheme or origin — no double slash; an empty basePath gives `/<path>`. An
absolute `http(s)://` or protocol-relative URL passes through untouched.

## Parameters

### path

`string`

### options?

#### basePath?

`string`

## Returns

`string`
