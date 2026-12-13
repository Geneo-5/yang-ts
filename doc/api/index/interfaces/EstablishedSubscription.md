[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / EstablishedSubscription

# Interface: EstablishedSubscription

Defined in: [restconf/subscriptions.ts:163](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L163)

## Properties

### id

> **id**: `number`

Defined in: [restconf/subscriptions.ts:165](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L165)

Subscription identifier (subscription-id, uint32).

***

### replayStartTimeRevision?

> `optional` **replayStartTimeRevision?**: `string`

Defined in: [restconf/subscriptions.ts:169](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L169)

Revised replay start time, when the publisher revised the requested one.

***

### uri

> **uri**: `string`

Defined in: [restconf/subscriptions.ts:167](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L167)

Location of the subscription on the publisher (inet:uri).
