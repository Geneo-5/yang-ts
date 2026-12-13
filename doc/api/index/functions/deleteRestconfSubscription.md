[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / deleteRestconfSubscription

# Function: deleteRestconfSubscription()

> **deleteRestconfSubscription**(`client`, `options`): `Promise`\<`void`\>

Defined in: [restconf/subscriptions.ts:367](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L367)

§10.3.4.5 — POST `{root}/operations/ietf-subscribed-notifications:delete-subscription`
(RFC 8639 §4). The input carries only the mandatory `id` leaf; there is no output
statement. Errors propagate unchanged — the caller decides (`close()` swallows only
an idempotent `no-such-subscription`).

## Parameters

### client

`SubscriptionRpcClient`

### options

[`DeleteSubscriptionOptions`](../interfaces/DeleteSubscriptionOptions.md)

## Returns

`Promise`\<`void`\>
