[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfListingUnsupportedError

# Class: RestconfListingUnsupportedError

Defined in: [restconf/client.ts:191](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L191)

10.4.9.6 — a 400 `invalid-value` (RFC 8040 §4.8) on a listing read: the
server does not support the `fields` parameter, an optional capability
(§5.1). Typed separately from the generic request error so the hook can
report "listing unsupported" instead of a request failure; `parameter`
names the rejected query parameter.

## Extends

- [`RestconfRequestError`](RestconfRequestError.md)

## Constructors

### Constructor

> **new RestconfListingUnsupportedError**(`status`, `parameter`, `details?`): `RestconfListingUnsupportedError`

Defined in: [restconf/client.ts:194](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L194)

#### Parameters

##### status

`number`

##### parameter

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

`RestconfListingUnsupportedError`

#### Overrides

[`RestconfRequestError`](RestconfRequestError.md).[`constructor`](RestconfRequestError.md#constructor)

## Properties

### errorAppTag

> `readonly` **errorAppTag**: `string` \| `undefined`

Defined in: [restconf/client.ts:156](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L156)

#### Inherited from

[`RestconfRequestError`](RestconfRequestError.md).[`errorAppTag`](RestconfRequestError.md#errorapptag)

***

### errorMessages

> `readonly` **errorMessages**: readonly `string`[]

Defined in: [restconf/client.ts:159](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L159)

#### Inherited from

[`RestconfRequestError`](RestconfRequestError.md).[`errorMessages`](RestconfRequestError.md#errormessages)

***

### errorPath

> `readonly` **errorPath**: `string` \| `undefined`

Defined in: [restconf/client.ts:155](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L155)

#### Inherited from

[`RestconfRequestError`](RestconfRequestError.md).[`errorPath`](RestconfRequestError.md#errorpath)

***

### errorTag

> `readonly` **errorTag**: `string` \| `undefined`

Defined in: [restconf/client.ts:154](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L154)

#### Inherited from

[`RestconfRequestError`](RestconfRequestError.md).[`errorTag`](RestconfRequestError.md#errortag)

***

### errorType

> `readonly` **errorType**: `string` \| `undefined`

Defined in: [restconf/client.ts:153](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L153)

#### Inherited from

[`RestconfRequestError`](RestconfRequestError.md).[`errorType`](RestconfRequestError.md#errortype)

***

### parameter

> `readonly` **parameter**: `string`

Defined in: [restconf/client.ts:192](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L192)

***

### status

> `readonly` **status**: `number`

Defined in: [restconf/client.ts:152](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L152)

#### Inherited from

[`RestconfRequestError`](RestconfRequestError.md).[`status`](RestconfRequestError.md#status)

***

### subscriptionError

> `readonly` **subscriptionError**: [`SubscribedNotificationError`](../type-aliases/SubscribedNotificationError.md) \| `undefined`

Defined in: [restconf/client.ts:158](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L158)

RFC 8650 §3.3 typed identity when the `error-app-tag` is a Table 1 subscription identity.

#### Inherited from

[`RestconfRequestError`](RestconfRequestError.md).[`subscriptionError`](RestconfRequestError.md#subscriptionerror)
