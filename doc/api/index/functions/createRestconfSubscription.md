[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createRestconfSubscription

# Function: createRestconfSubscription()

> **createRestconfSubscription**(`options`): [`RestconfSubscription`](../interfaces/RestconfSubscription.md)

Defined in: [restconf/subscriptions.ts:492](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L492)

§10.3.4.4 — a dynamic subscription: establish (10.3.4.3), then ONE GET on
the returned URI through the shared SSE layer (pacing + frame parsing, not
the transport). A lost session — transport failure, torn stream, or a 404 —
means a NEW establish-subscription (a dynamic subscription ends with its
transport session); every attempt goes through the paced scheduler. A 409 on
the GET surfaces as `SubscriptionUriInUseError` and is never retried.
`close()` aborts the GET and calls delete-subscription; a `no-such-subscription`
answer counts as success (the publisher may already have dropped it), any
other delete error goes to `onError`.

## Parameters

### options

[`RestconfSubscriptionOptions`](../interfaces/RestconfSubscriptionOptions.md)

## Returns

[`RestconfSubscription`](../interfaces/RestconfSubscription.md)
