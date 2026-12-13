[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfSendOptions

# Interface: RestconfSendOptions

Defined in: [restconf/client.ts:111](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L111)

Per-call sending overrides: conditional headers (`If-Match`, …), a signal replacing the base one, and a timeout (§203).

## Properties

### headers?

> `optional` **headers?**: `Readonly`\<`Record`\<`string`, `string`\>\>

Defined in: [restconf/client.ts:112](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L112)

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/client.ts:113](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L113)

***

### timeoutMs?

> `optional` **timeoutMs?**: `number`

Defined in: [restconf/client.ts:115](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L115)

Per-call request timeout in milliseconds; exceeding it rejects with a `TimeoutError` (and retries idempotent requests while attempts remain).
