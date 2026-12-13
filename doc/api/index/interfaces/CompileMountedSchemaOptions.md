[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / CompileMountedSchemaOptions

# Interface: CompileMountedSchemaOptions

Defined in: [restconf/mounted-schema.ts:56](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L56)

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [restconf/mounted-schema.ts:58](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L58)

RESTCONF root the inventory was read from; part of the cache key.

***

### cache?

> `optional` **cache?**: [`MountedSchemaCache`](MountedSchemaCache.md)

Defined in: [restconf/mounted-schema.ts:66](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L66)

Host-owned cache; absent = every call compiles.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/mounted-schema.ts:68](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L68)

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

### id?

> `optional` **id?**: `string`

Defined in: [restconf/mounted-schema.ts:62](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L62)

Cache id of rule (c): `content-id` (RFC 8525) or `module-set-id` (RFC 7895); absent = no honest cache.

***

### instancePath?

> `optional` **instancePath?**: readonly [`YangPathSegment`](YangPathSegment.md)[]

Defined in: [restconf/mounted-schema.ts:64](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L64)

Data path of the mount-point instance; required for an honest inline cache key.

***

### kind

> **kind**: `"inline"` \| `"shared-schema"`

Defined in: [restconf/mounted-schema.ts:60](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L60)

Mount kind from `/schema-mounts` — selects the cache-key shape.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/mounted-schema.ts:70](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L70)

Abort signal forwarded to every schema fetch; absent = no signal.
