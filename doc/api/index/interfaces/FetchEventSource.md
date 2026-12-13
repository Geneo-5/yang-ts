[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / FetchEventSource

# Interface: FetchEventSource

Defined in: [restconf/fetch-event-source.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L38)

## Properties

### lastEventId

> `readonly` **lastEventId**: `string` \| `undefined`

Defined in: [restconf/fetch-event-source.ts:43](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L43)

The last `id` the server sent (persists across frames without one).

***

### onerror

> **onerror**: (() => `void`) \| `null`

Defined in: [restconf/fetch-event-source.ts:41](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L41)

***

### onmessage

> **onmessage**: ((`message`) => `void`) \| `null`

Defined in: [restconf/fetch-event-source.ts:40](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L40)

***

### onopen

> **onopen**: (() => `void`) \| `null`

Defined in: [restconf/fetch-event-source.ts:39](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L39)

## Methods

### close()

> **close**(): `void`

Defined in: [restconf/fetch-event-source.ts:45](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L45)

Stop the subscription (idempotent); later frames are ignored.

#### Returns

`void`
