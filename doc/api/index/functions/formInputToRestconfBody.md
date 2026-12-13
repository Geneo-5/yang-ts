[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / formInputToRestconfBody

# Function: formInputToRestconfBody()

> **formInputToRestconfBody**(`operation`, `values`): `Record`\<`string`, `unknown`\>

Defined in: [forms/restconf-body.ts:318](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/restconf-body.ts#L318)

Build the RFC 7951 input object for one RPC/action operation (without the
`module:input` wrapper — `createRestconfRpcRequest` / `createRestconfActionRequest` add it).
The prefix follows the operation's full schema path, so nested actions work too.

## Parameters

### operation

[`FormRpcOperation`](../interfaces/FormRpcOperation.md)

### values

`FormValues`

## Returns

`Record`\<`string`, `unknown`\>
