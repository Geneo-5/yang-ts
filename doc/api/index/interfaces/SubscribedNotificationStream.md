[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / SubscribedNotificationStream

# Interface: SubscribedNotificationStream

Defined in: [restconf/subscriptions.ts:11](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L11)

One stream offered by the server (RFC 8639 §4 — leaves of the `stream` list).

## Properties

### description?

> `optional` **description?**: `string`

Defined in: [restconf/subscriptions.ts:15](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L15)

Human-readable description, when the server carries one.

***

### name

> **name**: `string`

Defined in: [restconf/subscriptions.ts:13](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L13)

Stream name (list key).

***

### replayLogAgedTime?

> `optional` **replayLogAgedTime?**: `string`

Defined in: [restconf/subscriptions.ts:21](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L21)

Replay log aged time (RFC 3339-ish), when the server carries one.

***

### replayLogCreationTime?

> `optional` **replayLogCreationTime?**: `string`

Defined in: [restconf/subscriptions.ts:19](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L19)

Replay log creation time (RFC 3339-ish), when the server carries one.

***

### replaySupport?

> `optional` **replaySupport?**: `boolean`

Defined in: [restconf/subscriptions.ts:17](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L17)

Server offers replay support (leaf present and not `false`).
