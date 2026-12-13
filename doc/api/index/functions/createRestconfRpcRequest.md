[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfRpcRequest

# Function: createRestconfRpcRequest()

> **createRestconfRpcRequest**(`operation`, `input?`, `restconfRoot?`, `query?`): [`RestconfRpcRequest`](../interfaces/RestconfRpcRequest.md)

Defined in: [restconf/paths.ts:1191](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L1191)

Prepare an RFC 8040 JSON RPC request body; it does not send the request.

## Parameters

### operation

[`FormRpcOperation`](../interfaces/FormRpcOperation.md)

### input?

`Record`\<`string`, `unknown`\>

### restconfRoot?

`string` = `"/restconf"`

### query?

[`RestconfQueryParameters`](../interfaces/RestconfQueryParameters.md)

## Returns

[`RestconfRpcRequest`](../interfaces/RestconfRpcRequest.md)
