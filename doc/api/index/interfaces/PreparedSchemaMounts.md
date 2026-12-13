[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / PreparedSchemaMounts

# Interface: PreparedSchemaMounts

Defined in: [restconf/prepare-mounts.ts:75](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L75)

## Properties

### provider

> **provider**: [`MountedSchemaProvider`](MountedSchemaProvider.md)

Defined in: [restconf/prepare-mounts.ts:77](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L77)

Synchronous provider for `validateDataTree`'s `mounts` option.

***

### report

> **report**: readonly [`PreparedMountInstance`](PreparedMountInstance.md)[]

Defined in: [restconf/prepare-mounts.ts:79](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/prepare-mounts.ts#L79)

Per-instance verdicts, in discovery order.
