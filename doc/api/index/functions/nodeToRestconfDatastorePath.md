[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / nodeToRestconfDatastorePath

# Function: nodeToRestconfDatastorePath()

> **nodeToRestconfDatastorePath**(`datastore`, `path?`, `restconfRoot?`): `string`

Defined in: [restconf/paths.ts:318](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L318)

Build a RFC 8527 datastore resource path, optionally followed by a data-node path.

## Parameters

### datastore

[`RestconfDatastore`](../type-aliases/RestconfDatastore.md)

### path?

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[] = `[]`

### restconfRoot?

`string` = `"/restconf"`

## Returns

`string`
