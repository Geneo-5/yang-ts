[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / MountedSchemaCache

# Interface: MountedSchemaCache

Defined in: [restconf/mounted-schema.ts:36](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L36)

Host-owned cache of compiled schemas, keyed by rule (c).

## Methods

### get()

> **get**(`key`): [`CompiledYangSchema`](CompiledYangSchema.md) \| `undefined`

Defined in: [restconf/mounted-schema.ts:37](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L37)

#### Parameters

##### key

`string`

#### Returns

[`CompiledYangSchema`](CompiledYangSchema.md) \| `undefined`

***

### set()

> **set**(`key`, `schema`): `void`

Defined in: [restconf/mounted-schema.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mounted-schema.ts#L38)

#### Parameters

##### key

`string`

##### schema

[`CompiledYangSchema`](CompiledYangSchema.md)

#### Returns

`void`
