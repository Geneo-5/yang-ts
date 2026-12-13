[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / UseYangRestconfSchemaOptions

# Interface: UseYangRestconfSchemaOptions

Defined in: [react/yang-schema.ts:36](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L36)

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [react/yang-schema.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L38)

Server origin, e.g. `https://host`.

***

### budget?

> `optional` **budget?**: `ModuleSetBudget`

Defined in: [react/yang-schema.ts:68](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L68)

Resolution budget; absent = unlimited — pass explicit values for untrusted servers.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [react/yang-schema.ts:46](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L46)

Fetch implementation; defaults to globalThis.fetch when available.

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

### getSchema?

> `optional` **getSchema?**: `boolean`

Defined in: [react/yang-schema.ts:66](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L66)

Opt in to the RFC 6022 get-schema fallback (forwarded to the loader).

***

### libraryResource?

> `optional` **libraryResource?**: `string`

Defined in: [react/yang-schema.ts:44](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L44)

YANG Library resource; default `"auto"` (10.2.3 detection).

***

### parseXml?

> `optional` **parseXml?**: (`text`) => `Document`

Defined in: [react/yang-schema.ts:48](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L48)

XRD parser for discovery outside the browser.

#### Parameters

##### text

`string`

#### Returns

`Document`

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [react/yang-schema.ts:42](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L42)

Pin the RESTCONF root explicitly; absent = discover it (10.2.2).

***

### rootSource

> **rootSource**: `string`

Defined in: [react/yang-schema.ts:40](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L40)

YANG text of the root module — host-owned.

***

### schemaSource?

> `optional` **schemaSource?**: (`module`) => `string` \| `Promise`\<`string` \| `undefined`\> \| `undefined`

Defined in: [react/yang-schema.ts:50](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L50)

Host-owned schema source, forwarded to the loader (identity — keep stable).

#### Parameters

##### module

###### name

`string`

###### namespace?

`string`

###### revision?

`string`

#### Returns

`string` \| `Promise`\<`string` \| `undefined`\> \| `undefined`

***

### schemaUrlTemplate?

> `optional` **schemaUrlTemplate?**: (`module`) => `string`

Defined in: [react/yang-schema.ts:58](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L58)

Schema source template, forwarded to the loader (identity — keep stable).

#### Parameters

##### module

###### name

`string`

###### namespace?

`string`

###### revision?

`string`

#### Returns

`string`

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [react/yang-schema.ts:70](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L70)

Host signal — aborting stops the run cooperatively; the hook stays in its current state.
