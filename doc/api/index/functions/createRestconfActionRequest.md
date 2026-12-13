[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfActionRequest

# Function: createRestconfActionRequest()

> **createRestconfActionRequest**(`operation`, `parentPath`, `input?`, `restconfRoot?`, `query?`): [`RestconfRpcRequest`](../interfaces/RestconfRpcRequest.md)

Defined in: [restconf/paths.ts:1155](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L1155)

## Parameters

### operation

[`FormRpcOperation`](../interfaces/FormRpcOperation.md)

### parentPath

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

### input?

`Record`\<`string`, `unknown`\>

### restconfRoot?

`string` = `"/restconf"`

### query?

[`RestconfQueryParameters`](../interfaces/RestconfQueryParameters.md)

## Returns

[`RestconfRpcRequest`](../interfaces/RestconfRpcRequest.md)
