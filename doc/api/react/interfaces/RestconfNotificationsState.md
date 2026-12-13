[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfNotificationsState

# Interface: RestconfNotificationsState

Defined in: [react/notifications.ts:28](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/notifications.ts#L28)

## Properties

### error

> **error**: `string` \| `undefined`

Defined in: [react/notifications.ts:34](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/notifications.ts#L34)

Discovery/EventSource failure as text; undefined while healthy.

***

### notifications

> **notifications**: readonly `object`[]

Defined in: [react/notifications.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/notifications.ts#L32)

The last `bufferSize` raw notifications (`{ data }`), oldest first.

***

### state

> **state**: [`RestconfStreamState`](../../index/type-aliases/RestconfStreamState.md)

Defined in: [react/notifications.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/notifications.ts#L30)

The four stream states: connecting → open, reconnecting between retries, closed once.
