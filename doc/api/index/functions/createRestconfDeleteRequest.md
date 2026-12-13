[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfDeleteRequest

# Function: createRestconfDeleteRequest()

> **createRestconfDeleteRequest**(`path`, `restconfRoot?`, `query?`): [`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)

Defined in: [restconf/paths.ts:1056](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L1056)

Delete the target data resource (RFC 8040 §4.7).

## Parameters

### path

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

### restconfRoot?

`string` = `"/restconf"`

### query?

[`RestconfQueryParameters`](../interfaces/RestconfQueryParameters.md)

## Returns

[`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)
