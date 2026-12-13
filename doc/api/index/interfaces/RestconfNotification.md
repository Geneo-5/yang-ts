[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfNotification

# Interface: RestconfNotification

Defined in: [restconf/notifications.ts:120](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L120)

## Properties

### data

> **data**: `Record`\<`string`, `unknown`\>

Defined in: [restconf/notifications.ts:126](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L126)

The decoded payload (RFC 7951 member values, bare member names).

***

### eventTime

> **eventTime**: `string`

Defined in: [restconf/notifications.ts:122](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L122)

The event time carried by the wrapper (RFC 8040 §6.4).

***

### notification

> **notification**: `string`

Defined in: [restconf/notifications.ts:124](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L124)

Module-qualified notification name, e.g. "example-mod:event".
