[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfSubscription

# Interface: RestconfSubscription

Defined in: [restconf/subscriptions.ts:470](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L470)

## Properties

### ready

> `readonly` **ready**: `Promise`\<`void`\>

Defined in: [restconf/subscriptions.ts:472](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L472)

Resolves on the first open; rejects on an establish/GET failure of the first attempt; resolves on close before the first open.

***

### subscriptionId

> `readonly` **subscriptionId**: `number` \| `undefined`

Defined in: [restconf/subscriptions.ts:474](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L474)

Current subscription identifier; undefined before the first establish.

***

### uri

> `readonly` **uri**: `string` \| `undefined`

Defined in: [restconf/subscriptions.ts:476](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L476)

Current subscription URI; undefined before the first establish.

## Methods

### close()

> **close**(): `void`

Defined in: [restconf/subscriptions.ts:478](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L478)

Stop the subscription (idempotent): aborts the GET and calls delete-subscription.

#### Returns

`void`
