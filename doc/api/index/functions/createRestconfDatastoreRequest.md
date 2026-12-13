[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfDatastoreRequest

# Function: createRestconfDatastoreRequest()

> **createRestconfDatastoreRequest**(`method`, `datastore`, `path?`, `resource?`, `query?`, `restconfRoot?`): [`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)

Defined in: [restconf/paths.ts:667](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L667)

Prepare RFC 8527 datastore operations. HEAD is useful for NMDA capability probing.

## Parameters

### method

`"POST"` \| `"GET"` \| `"HEAD"` \| `"PUT"` \| `"PATCH"` \| `"DELETE"`

### datastore

[`RestconfDatastore`](../type-aliases/RestconfDatastore.md)

### path?

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[] = `[]`

### resource?

#### data

`Record`\<`string`, `unknown`\>

#### module

`string`

#### name

`string`

### query?

[`RestconfQueryParameters`](../interfaces/RestconfQueryParameters.md)

### restconfRoot?

`string` = `"/restconf"`

## Returns

[`RestconfDataRequest`](../interfaces/RestconfDataRequest.md)
