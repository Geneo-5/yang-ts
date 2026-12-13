[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / ModifySubscriptionOptions

# Interface: ModifySubscriptionOptions

Defined in: [restconf/subscriptions.ts:299](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L299)

## Properties

### filter?

> `optional` **filter?**: [`EstablishSubscriptionFilter`](../type-aliases/EstablishSubscriptionFilter.md)

Defined in: [restconf/subscriptions.ts:303](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L303)

Filter applied to the stream; absent = left unchanged by the publisher.

***

### id

> **id**: `number`

Defined in: [restconf/subscriptions.ts:301](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L301)

Subscription identifier to modify (subscription-id, uint32).

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/subscriptions.ts:307](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L307)

RESTCONF root appended to the client's origin; default `/restconf`.

***

### stopTime?

> `optional` **stopTime?**: `string`

Defined in: [restconf/subscriptions.ts:305](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L305)

New stop time; absent = unchanged.
