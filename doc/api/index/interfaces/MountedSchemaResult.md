[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / MountedSchemaResult

# Interface: MountedSchemaResult

Defined in: [validation/validate-instance.ts:61](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L61)

RFC 8528 §3.3: the mounted schema as resolved by the host-injected provider.
The `config` flag is the "config" leaf of the corresponding /schema-mounts
list entry; when it is false (or the mount point itself is config false),
every node in the mounted schema is forced read-only (config false).

## Properties

### config?

> `optional` **config?**: `boolean`

Defined in: [validation/validate-instance.ts:65](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L65)

RFC 8528 §3.3: the "config" leaf of the corresponding /schema-mounts list entry. Absent = true.

***

### parentReferenceNamespaces?

> `optional` **parentReferenceNamespaces?**: `Readonly`\<`Record`\<`string`, `string`\>\>

Defined in: [validation/validate-instance.ts:79](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L79)

RFC 8528 §4: prefix → URI map from the "namespace" list under
/schema-mounts, used to evaluate the parent-reference expressions.

***

### parentReferences?

> `optional` **parentReferences?**: readonly `string`[]

Defined in: [validation/validate-instance.ts:74](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L74)

RFC 8528 §4 (shared-schema case): XPath 1.0 expressions from the
"parent-reference" leaf-list of the /schema-mounts entry. Each expression
is evaluated with the node of the parent data tree where the mount point
is defined as the context node; the union of the resulting node-sets
(together with their ancestors) is added to the mounted accessible tree
for XPath evaluation only. Absent or empty = no graft.

***

### schema

> **schema**: [`CompiledYangSchema`](CompiledYangSchema.md)

Defined in: [validation/validate-instance.ts:63](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L63)

The compiled mounted schema.
