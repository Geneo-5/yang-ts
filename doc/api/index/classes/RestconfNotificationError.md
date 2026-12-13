[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfNotificationError

# Class: RestconfNotificationError

Defined in: [restconf/notifications.ts:109](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L109)

## Extends

- `Error`

## Constructors

### Constructor

> **new RestconfNotificationError**(`message`, `code`, `issues?`): `RestconfNotificationError`

Defined in: [restconf/notifications.ts:110](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L110)

#### Parameters

##### message

`string`

##### code

[`RestconfNotificationErrorCode`](../type-aliases/RestconfNotificationErrorCode.md)

##### issues?

readonly [`ValidationIssue`](../interfaces/ValidationIssue.md)[]

#### Returns

`RestconfNotificationError`

#### Overrides

`Error.constructor`

## Properties

### code

> `readonly` **code**: [`RestconfNotificationErrorCode`](../type-aliases/RestconfNotificationErrorCode.md)

Defined in: [restconf/notifications.ts:112](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L112)

***

### issues?

> `readonly` `optional` **issues?**: readonly [`ValidationIssue`](../interfaces/ValidationIssue.md)[]

Defined in: [restconf/notifications.ts:113](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L113)
