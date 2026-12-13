[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfClient

# Interface: RestconfClient

Defined in: [restconf/client.ts:118](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L118)

## Methods

### send()

> **send**(`request`, `extras?`): `Promise`\<[`RestconfClientResponse`](RestconfClientResponse.md)\>

Defined in: [restconf/client.ts:120](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L120)

Execute one builder-produced request through the injected fetch.

#### Parameters

##### request

[`RestconfExecutableRequest`](../type-aliases/RestconfExecutableRequest.md)

##### extras?

[`RestconfSendOptions`](RestconfSendOptions.md)

#### Returns

`Promise`\<[`RestconfClientResponse`](RestconfClientResponse.md)\>
