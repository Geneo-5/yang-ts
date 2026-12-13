[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfSetRequest

# Function: createRestconfSetRequest()

> **createRestconfSetRequest**(`path`, `resource`, `restconfRoot?`, `query?`): [`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)

Defined in: [restconf/paths.ts:1074](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L1074)

Create or replace the target data resource using PUT (RFC 8040 §4.5).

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
