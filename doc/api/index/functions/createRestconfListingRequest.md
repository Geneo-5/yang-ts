[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfListingRequest

# Function: createRestconfListingRequest()

> **createRestconfListingRequest**(`parentPath`, `list`, `schema`, `options?`): [`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)

Defined in: [restconf/paths.ts:884](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L884)

## Parameters

### parentPath

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

### list

`string`

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### options?

[`RestconfListingRequestOptions`](../interfaces/RestconfListingRequestOptions.md) = `{}`

## Returns

[`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)
