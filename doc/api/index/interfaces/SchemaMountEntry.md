[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / SchemaMountEntry

# Interface: SchemaMountEntry

Defined in: [restconf/schema-mounts.ts:12](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L12)

One /schema-mounts "mount-point" entry, keyed `module:label` in the result.

## Properties

### config?

> `optional` **config?**: `boolean`

Defined in: [restconf/schema-mounts.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L18)

RFC 8528 §3.2 "config" leaf; absent = true (consumed by the provider).

***

### kind

> **kind**: `"inline"` \| `"shared-schema"`

Defined in: [restconf/schema-mounts.ts:20](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L20)

`inline` | `shared-schema` — exactly one, per the choice in the model.

***

### label

> **label**: `string`

Defined in: [restconf/schema-mounts.ts:16](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L16)

YANG identifier of the mount point label.

***

### module

> **module**: `string`

Defined in: [restconf/schema-mounts.ts:14](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L14)

YANG identifier of the module that defines the mount point.

***

### parentReferences?

> `optional` **parentReferences?**: readonly `string`[]

Defined in: [restconf/schema-mounts.ts:22](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L22)

RFC 8528 §4: XPath 1.0 expressions, shared-schema only; absent = no graft.
