[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [next](../README.md) / YangRuntimeConfigOptions

# Interface: YangRuntimeConfigOptions

Defined in: [next/runtime-config.ts:115](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L115)

## Properties

### basePath?

> `optional` **basePath?**: `string`

Defined in: [next/runtime-config.ts:119](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L119)

Drives the default file URL; absent = the inlined `NEXT_PUBLIC_BASE_PATH`.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [next/runtime-config.ts:117](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L117)

Injected fetch (tests, custom transports); defaults to the ambient one.

#### Call Signature

> (`input`, `init?`): `Promise`\<`Response`\>

[MDN Reference](https://developer.mozilla.org/docs/Web/API/Window/fetch)

##### Parameters

###### input

`URL` \| `RequestInfo`

###### init?

`RequestInit`

##### Returns

`Promise`\<`Response`\>

#### Call Signature

> (`input`, `init?`): `Promise`\<`Response`\>

[MDN Reference](https://developer.mozilla.org/docs/Web/API/Window/fetch)

##### Parameters

###### input

`string` \| `URL` \| `Request`

###### init?

`RequestInit`

##### Returns

`Promise`\<`Response`\>

***

### origin?

> `optional` **origin?**: `string`

Defined in: [next/runtime-config.ts:121](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/next/runtime-config.ts#L121)

Explicit origin — wins over the file, which wins over `location.origin`.
