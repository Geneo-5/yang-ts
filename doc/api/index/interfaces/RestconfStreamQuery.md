[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfStreamQuery

# Interface: RestconfStreamQuery

Defined in: [restconf/notifications.ts:34](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L34)

Stream query parameters (RFC 8040 §4.8, §6.3.1 — MAY-supported by the server).

## Properties

### filter?

> `optional` **filter?**: `string`

Defined in: [restconf/notifications.ts:40](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L40)

Boolean notification filter; server-specific syntax, only checked non-empty.

***

### startTime?

> `optional` **startTime?**: `string`

Defined in: [restconf/notifications.ts:36](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L36)

Replay buffer start time (RFC 3339-ish; must parse).

***

### stopTime?

> `optional` **stopTime?**: `string`

Defined in: [restconf/notifications.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L38)

Replay buffer stop time (RFC 3339-ish; must parse).
