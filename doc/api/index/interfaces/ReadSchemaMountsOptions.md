[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / ReadSchemaMountsOptions

# Interface: ReadSchemaMountsOptions

Defined in: [restconf/schema-mounts.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L32)

## Properties

### path?

> `optional` **path?**: `string`

Defined in: [restconf/schema-mounts.ts:39](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L39)

Resource path of the container; defaults to the RFC 8040 data subtree.
Pass an NMDA operational datastore path (e.g.
`/restconf/ds/ietf-datastores:operational/ietf-yang-schema-mount:schema-mounts`)
for servers that expose state there.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/schema-mounts.ts:41](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L41)

Abort signal forwarded to the container request; absent = the client's base signal.
