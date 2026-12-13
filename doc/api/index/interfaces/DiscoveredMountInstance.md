[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / DiscoveredMountInstance

# Interface: DiscoveredMountInstance

Defined in: [restconf/mount-instances.ts:21](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-instances.ts#L21)

## Properties

### key

> **key**: `string`

Defined in: [restconf/mount-instances.ts:23](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-instances.ts#L23)

`module:label` — the /schema-mounts entry key.

***

### mountPoint

> **mountPoint**: [`CompiledSchemaNode`](CompiledSchemaNode.md)

Defined in: [restconf/mount-instances.ts:25](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-instances.ts#L25)

The compiled mount-point node (from the schema's `mountPoints` index).

***

### path?

> `optional` **path?**: readonly [`YangPathSegment`](YangPathSegment.md)[]

Defined in: [restconf/mount-instances.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-instances.ts#L30)

RESTCONF data path with list keys; `undefined` when a key leaf is missing
— the path cannot be built honestly, so it is reported, never invented.

***

### reason?

> `optional` **reason?**: `string`

Defined in: [restconf/mount-instances.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-instances.ts#L32)

Why the path is undefined (e.g. a missing key leaf).
