[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfRetryOptions

# Interface: RestconfRetryOptions

Defined in: [restconf/client.ts:60](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L60)

## Properties

### attempts?

> `optional` **attempts?**: `number`

Defined in: [restconf/client.ts:62](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L62)

Total tries; default 1 (no retry).

***

### backoffMs?

> `optional` **backoffMs?**: `number`

Defined in: [restconf/client.ts:64](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L64)

Base wait between tries, doubling each time; default 0.
