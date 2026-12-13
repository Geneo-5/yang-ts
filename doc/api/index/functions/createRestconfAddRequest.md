[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfAddRequest

# Function: createRestconfAddRequest()

> **createRestconfAddRequest**(`parentPath`, `resource`, `restconfRoot?`, `query?`): [`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)

Defined in: [restconf/paths.ts:1039](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L1039)

Create a child resource by POSTing it to its parent resource (RFC 8040 §4.4.1).

## Parameters

### parentPath

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

### resource

#### data

`RestconfResourceData`

#### module

`string`

#### name

`string`

### restconfRoot?

`string` = `"/restconf"`

### query?

[`RestconfQueryParameters`](../interfaces/RestconfQueryParameters.md)

## Returns

[`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)
