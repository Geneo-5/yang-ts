[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfHeaderSource

# Type Alias: RestconfHeaderSource

> **RestconfHeaderSource** = `Readonly`\<`Record`\<`string`, `string`\>\> \| ((`request`) => `Readonly`\<`Record`\<`string`, `string`\>\> \| `Promise`\<`Readonly`\<`Record`\<`string`, `string`\>\>\>)

Defined in: [restconf/client.ts:26](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L26)

Extra headers: static record or a per-request provider callback.
