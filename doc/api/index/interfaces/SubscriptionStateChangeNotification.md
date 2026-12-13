[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / SubscriptionStateChangeNotification

# Interface: SubscriptionStateChangeNotification

Defined in: [restconf/subscriptions.ts:399](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L399)

An application state-change notification surfaced by `createRestconfSubscription`.

## Properties

### data

> **data**: `Record`\<`string`, `unknown`\>

Defined in: [restconf/subscriptions.ts:405](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L405)

The decoded payload (bare member names).

***

### eventTime

> **eventTime**: `string`

Defined in: [restconf/subscriptions.ts:403](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L403)

Event time carried by the wrapper.

***

### type

> **type**: `"subscription-started"` \| `"subscription-modified"` \| `"subscription-terminated"` \| `"subscription-suspended"` \| `"subscription-resumed"` \| `"subscription-completed"` \| `"replay-completed"`

Defined in: [restconf/subscriptions.ts:401](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L401)

The state-change kind, derived from the module-qualified payload member.
