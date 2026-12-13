[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / PrepareSchemaMountsOptions

# Interface: PrepareSchemaMountsOptions

Defined in: [restconf/prepare-mounts.ts:82](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L82)

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [restconf/prepare-mounts.ts:94](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L94)

RESTCONF root the libraries were read from; part of the compile cache key.

***

### cache?

> `optional` **cache?**: [`MountedSchemaCache`](MountedSchemaCache.md)

Defined in: [restconf/prepare-mounts.ts:96](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L96)

Host-owned compile cache; one is created when absent and shared across instances.

***

### client

> **client**: [`RestconfClient`](RestconfClient.md)

Defined in: [restconf/prepare-mounts.ts:84](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L84)

RESTCONF client driving /schema-mounts and the per-instance libraries.

***

### datastore?

> `optional` **datastore?**: [`RestconfDatastore`](../type-aliases/RestconfDatastore.md)

Defined in: [restconf/prepare-mounts.ts:90](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L90)

NMDA datastore for /schema-mounts AND the per-instance libraries; absent = the RFC 8040 `/data/` subtree.

***

### document

> **document**: `Document`

Defined in: [restconf/prepare-mounts.ts:88](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L88)

Loaded operational document to discover instances in.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/prepare-mounts.ts:98](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L98)

Fetch implementation; forwarded to `compileMountedSchema`.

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

### libraryResource?

> `optional` **libraryResource?**: `string`

Defined in: [restconf/prepare-mounts.ts:92](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L92)

Fixed YANG Library resource leaf; forwarded to `readMountedYangLibrary`.

***

### maxInstances?

> `optional` **maxInstances?**: `number`

Defined in: [restconf/prepare-mounts.ts:102](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L102)

Maximum number of YANG Library reads performed; void and path-less instances never consume it.

***

### schema

> **schema**: [`CompiledYangSchema`](CompiledYangSchema.md)

Defined in: [restconf/prepare-mounts.ts:86](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L86)

Compiled parent schema carrying the mountPoints index.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/prepare-mounts.ts:100](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L100)

One abort signal for the whole preparation; rejects promptly when aborted.
