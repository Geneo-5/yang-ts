[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfSubscriptionHookState

# Interface: RestconfSubscriptionHookState

Defined in: [react/subscription.ts:54](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L54)

## Properties

### error

> **error**: `string` \| `undefined`

Defined in: [react/subscription.ts:62](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L62)

Establish/GET failure as text; cleared on the next open; undefined while healthy.

***

### notifications

> **notifications**: readonly `object`[]

Defined in: [react/subscription.ts:58](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L58)

The last `bufferSize` raw notifications (`{ data }`), oldest first.

***

### state

> **state**: [`RestconfSubscriptionState`](../../index/type-aliases/RestconfSubscriptionState.md)

Defined in: [react/subscription.ts:56](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L56)

The four lifecycle states: connecting → open, reconnecting between lost sessions, closed once.

***

### stateChanges

> **stateChanges**: readonly [`SubscriptionStateChangeNotification`](../../index/interfaces/SubscriptionStateChangeNotification.md)[]

Defined in: [react/subscription.ts:60](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L60)

The last `bufferSize` application state-change notifications (RFC 8639 §2.7), oldest first. Never delivered via `notifications`.

***

### subscriptionId

> **subscriptionId**: `number` \| `undefined`

Defined in: [react/subscription.ts:64](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L64)

Current subscription identifier; undefined before the first establish and while a session is lost.

***

### uri

> **uri**: `string` \| `undefined`

Defined in: [react/subscription.ts:66](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L66)

Current subscription URI; undefined before the first establish and while a session is lost.
