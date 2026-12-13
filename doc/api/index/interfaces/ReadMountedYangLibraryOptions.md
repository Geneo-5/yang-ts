[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / ReadMountedYangLibraryOptions

# Interface: ReadMountedYangLibraryOptions

Defined in: [restconf/mount-library.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L35)

## Properties

### datastore?

> `optional` **datastore?**: [`RestconfDatastore`](../type-aliases/RestconfDatastore.md)

Defined in: [restconf/mount-library.ts:39](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L39)

NMDA datastore to read the library from; absent = the RFC 8040 `/data/` subtree.

***

### libraryResource?

> `optional` **libraryResource?**: `string`

Defined in: [restconf/mount-library.ts:37](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L37)

Fixed YANG Library resource leaf to probe; overrides the (e) order.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/mount-library.ts:41](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L41)

Abort signal forwarded to every probe; absent = the client's base signal.
