[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / SchemaMountsResult

# Interface: SchemaMountsResult

Defined in: [restconf/schema-mounts.ts:25](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L25)

## Properties

### entries

> **entries**: `Readonly`\<`Record`\<`string`, [`SchemaMountEntry`](SchemaMountEntry.md)\>\>

Defined in: [restconf/schema-mounts.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L29)

Entries keyed `module:label` (the list's key).

***

### namespaces

> **namespaces**: `Readonly`\<`Record`\<`string`, `string`\>\>

Defined in: [restconf/schema-mounts.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L27)

Prefix → URI from the /schema-mounts "namespace" list (complete pairs only).
