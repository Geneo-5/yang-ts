[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / restconfRpcPath

# Function: restconfRpcPath()

> **restconfRpcPath**(`operation`, `restconfRoot?`): `string`

Defined in: [restconf/paths.ts:337](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L337)

RFC 8040 operation resource for a YANG rpc statement.

## Parameters

### operation

`Pick`\<[`FormRpcOperation`](../interfaces/FormRpcOperation.md), `"module"` \| `"name"`\>

### restconfRoot?

`string` = `"/restconf"`

## Returns

`string`
