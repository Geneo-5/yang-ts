[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / readSchemaMounts

# Function: readSchemaMounts()

> **readSchemaMounts**(`client`, `options?`): `Promise`\<[`SchemaMountsResult`](../interfaces/SchemaMountsResult.md)\>

Defined in: [restconf/schema-mounts.ts:220](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mounts.ts#L220)

Read and type /schema-mounts through a RESTCONF client. A missing container
(404) answers with no mounts; any other failure propagates. Malformed
payloads throw — a helper must not invent entries.

## Parameters

### client

[`RestconfClient`](../interfaces/RestconfClient.md)

### options?

[`ReadSchemaMountsOptions`](../interfaces/ReadSchemaMountsOptions.md) = `{}`

## Returns

`Promise`\<[`SchemaMountsResult`](../interfaces/SchemaMountsResult.md)\>
