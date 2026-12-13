[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / SchemaRevisionMismatch

# Interface: SchemaRevisionMismatch

Defined in: [restconf/schema-mismatch.ts:9](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mismatch.ts#L9)

## Properties

### kind

> **kind**: `"different-revision"` \| `"only-in-schema"` \| `"only-in-library"`

Defined in: [restconf/schema-mismatch.ts:11](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mismatch.ts#L11)

***

### libraryRevision?

> `optional` **libraryRevision?**: `string`

Defined in: [restconf/schema-mismatch.ts:15](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mismatch.ts#L15)

Revision the device's YANG Library reports, if any.

***

### name

> **name**: `string`

Defined in: [restconf/schema-mismatch.ts:10](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mismatch.ts#L10)

***

### schemaRevision?

> `optional` **schemaRevision?**: `string`

Defined in: [restconf/schema-mismatch.ts:13](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mismatch.ts#L13)

Revision the precompiled bundle carries, if any.
