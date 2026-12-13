[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfUpdateRequest

# Function: createRestconfUpdateRequest()

> **createRestconfUpdateRequest**(`path`, `resource`, `restconfRoot?`, `query?`): [`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)

Defined in: [restconf/paths.ts:1097](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L1097)

Merge supplied nodes into an existing data resource using plain PATCH.
RESTCONF POST creates a child resource; PATCH is the partial update method.

## Parameters

### path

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
