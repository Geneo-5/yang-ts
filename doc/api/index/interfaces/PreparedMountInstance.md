[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / PreparedMountInstance

# Interface: PreparedMountInstance

Defined in: [restconf/prepare-mounts.ts:64](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L64)

## Properties

### key

> **key**: `string`

Defined in: [restconf/prepare-mounts.ts:66](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L66)

`module:label` — the /schema-mounts entry key.

***

### mountPoint

> **mountPoint**: [`CompiledSchemaNode`](CompiledSchemaNode.md)

Defined in: [restconf/prepare-mounts.ts:68](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L68)

The compiled mount-point node.

***

### reason?

> `optional` **reason?**: `string`

Defined in: [restconf/prepare-mounts.ts:72](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L72)

Why the instance is not compiled (absent for compiled).

***

### status

> **status**: [`PreparedInstanceStatus`](../type-aliases/PreparedInstanceStatus.md)

Defined in: [restconf/prepare-mounts.ts:70](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L70)

What the jail will do with this instance.
