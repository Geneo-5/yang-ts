[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / SubscriptionUriInUseError

# Class: SubscriptionUriInUseError

Defined in: [restconf/subscriptions.ts:426](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L426)

Thrown/surfaced when the publisher answers a subscription GET with 409 (RFC 8650 §3.4: another GET is active on the same URI). Never retried.

## Extends

- `Error`

## Constructors

### Constructor

> **new SubscriptionUriInUseError**(`uri`): `SubscriptionUriInUseError`

Defined in: [restconf/subscriptions.ts:427](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L427)

#### Parameters

##### uri

`string`

#### Returns

`SubscriptionUriInUseError`

#### Overrides

`Error.constructor`

## Properties

### uri

> `readonly` **uri**: `string`

Defined in: [restconf/subscriptions.ts:427](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L427)
