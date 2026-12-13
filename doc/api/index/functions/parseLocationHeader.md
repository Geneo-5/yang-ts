[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / parseLocationHeader

# Function: parseLocationHeader()

> **parseLocationHeader**(`location`, `schema`, `restconfRoot?`): [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

Defined in: [restconf/paths.ts:309](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L309)

Parse a POST/PUT `Location` header back into path segments (RFC 8040 §4.4.1).

## Parameters

### location

`string`

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### restconfRoot?

`string` = `"/restconf"`

## Returns

[`YangPathSegment`](../interfaces/YangPathSegment.md)[]
