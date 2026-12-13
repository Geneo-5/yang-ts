[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / modifyRestconfSubscription

# Function: modifyRestconfSubscription()

> **modifyRestconfSubscription**(`client`, `options`): `Promise`\<`void`\>

Defined in: [restconf/subscriptions.ts:334](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L334)

§10.3.4.5 — POST `{root}/operations/ietf-subscribed-notifications:modify-subscription`
(RFC 8639 §2.4.3, Figure 4). The input is flattened like establish (`id` plus the
optional filter leaf and `stop-time` directly inside `ietf-subscribed-notifications:input`,
no target wrapper — modify carries no stream leaf). There is no output statement; a
rejection leaves the subscription unchanged and propagates the typed RPC error unchanged.

## Parameters

### client

`SubscriptionRpcClient`

### options

[`ModifySubscriptionOptions`](../interfaces/ModifySubscriptionOptions.md)

## Returns

`Promise`\<`void`\>
