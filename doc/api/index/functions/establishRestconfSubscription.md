[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / establishRestconfSubscription

# Function: establishRestconfSubscription()

> **establishRestconfSubscription**(`client`, `options`): `Promise`\<[`EstablishedSubscription`](../interfaces/EstablishedSubscription.md)\>

Defined in: [restconf/subscriptions.ts:261](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L261)

## Parameters

### client

#### send

(`request`) => `Promise`\<\{ `status`: `number`; `json`(): `Promise`\<`unknown`\>; \}\>

### options

[`EstablishSubscriptionOptions`](../interfaces/EstablishSubscriptionOptions.md)

## Returns

`Promise`\<[`EstablishedSubscription`](../interfaces/EstablishedSubscription.md)\>
