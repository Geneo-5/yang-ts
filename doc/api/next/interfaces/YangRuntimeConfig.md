[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [next](../README.md) / YangRuntimeConfig

# Interface: YangRuntimeConfig

Defined in: [next/runtime-config.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L18)

## Properties

### restconfOrigin?

> `optional` **restconfOrigin?**: `string`

Defined in: [next/runtime-config.ts:20](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L20)

Canonical origin (scheme://host[:port]); absent = the page's own origin.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [next/runtime-config.ts:22](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L22)

Absolute path, trailing slash stripped; absent = `/restconf`.

***

### schemaUrl?

> `optional` **schemaUrl?**: `string`

Defined in: [next/runtime-config.ts:24](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L24)

Relative → prefixed through `yangAssetUrl`; absolute → kept as-is (http(s) only).
