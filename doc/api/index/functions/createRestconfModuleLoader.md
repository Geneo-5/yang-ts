[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfModuleLoader

# Function: createRestconfModuleLoader()

> **createRestconfModuleLoader**(`options`): `YangModuleLoader` & `object`

Defined in: [restconf/library-loader.ts:507](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L507)

A YangModuleLoader that discovers the module set from an ietf-yang-library
RESTCONF resource and fetches YANG schema sources from each entry's
`location` URL or a supplied template. It is a pure adapter: it hands
document text to `resolveModuleSet` and never touches the compiler core.
The returned object also exposes `inventory()` — the same cached promise
`loadModule` uses — so hosts that need features, deviations or revision
mismatches (10.2.1, 10.2.2) share one request instead of fetching the
library a second time.

## Parameters

### options

[`RestconfLoaderOptions`](../interfaces/RestconfLoaderOptions.md)

## Returns

`YangModuleLoader` & `object`
