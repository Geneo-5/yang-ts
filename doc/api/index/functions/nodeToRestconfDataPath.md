[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / nodeToRestconfDataPath

# Function: nodeToRestconfDataPath()

> **nodeToRestconfDataPath**(`path`, `restconfRoot?`): `string`

Defined in: [restconf/paths.ts:108](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L108)

Convert schema/data path segments to an RFC 8040 data resource URI path.
This is a RESTCONF URI, not an XPath expression.

## Parameters

### path

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

### restconfRoot?

`string` = `"/restconf"`

## Returns

`string`
