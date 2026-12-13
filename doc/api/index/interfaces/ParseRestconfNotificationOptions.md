[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / ParseRestconfNotificationOptions

# Interface: ParseRestconfNotificationOptions

Defined in: [restconf/notifications.ts:129](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L129)

## Properties

### document?

> `optional` **document?**: `Document`

Defined in: [restconf/notifications.ts:133](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L133)

Almost-empty Document used for the validation conversion; required with `schema`.

***

### schema?

> `optional` **schema?**: [`CompiledYangSchema`](CompiledYangSchema.md)

Defined in: [restconf/notifications.ts:131](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L131)

Compiled schema; when given, the body is validated against the matching notification.
