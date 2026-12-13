[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfRequestError

# Class: RestconfRequestError

Defined in: [restconf/client.ts:151](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L151)

A request that failed (non-2xx). When the body carried an RFC 8040 §7
`ietf-restconf:errors` payload, the first error entry's fields populate
`errorType`/`errorTag`/`errorPath` and `errorMessages` lists every entry's
message; other bodies keep only the status and the raw complaint.

## Extends

- `Error`

## Extended by

- [`RestconfListingUnsupportedError`](RestconfListingUnsupportedError.md)

## Constructors

### Constructor

> **new RestconfRequestError**(`status`, `message`, `details?`): `RestconfRequestError`

Defined in: [restconf/client.ts:161](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L161)

#### Parameters

##### status

`number`

##### message

`string`

##### details?

###### errorAppTag?

`string`

###### errorMessages?

readonly `string`[]

###### errorPath?

`string`

###### errorTag?

`string`

###### errorType?

`string`

#### Returns

`RestconfRequestError`

#### Overrides

`Error.constructor`

## Properties

### errorAppTag

> `readonly` **errorAppTag**: `string` \| `undefined`

Defined in: [restconf/client.ts:156](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L156)

***

### errorMessages

> `readonly` **errorMessages**: readonly `string`[]

Defined in: [restconf/client.ts:159](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L159)

***

### errorPath

> `readonly` **errorPath**: `string` \| `undefined`

Defined in: [restconf/client.ts:155](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L155)

***

### errorTag

> `readonly` **errorTag**: `string` \| `undefined`

Defined in: [restconf/client.ts:154](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L154)

***

### errorType

> `readonly` **errorType**: `string` \| `undefined`

Defined in: [restconf/client.ts:153](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L153)

***

### status

> `readonly` **status**: `number`

Defined in: [restconf/client.ts:152](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L152)

***

### subscriptionError

> `readonly` **subscriptionError**: [`SubscribedNotificationError`](../type-aliases/SubscribedNotificationError.md) \| `undefined`

Defined in: [restconf/client.ts:158](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L158)

RFC 8650 §3.3 typed identity when the `error-app-tag` is a Table 1 subscription identity.
