[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfResourceState

# Interface: RestconfResourceState

Defined in: [react/hooks.ts:111](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L111)

Plain serializable RESTCONF resource state (§208): data stays raw JSON.

## Properties

### data

> **data**: `unknown`

Defined in: [react/hooks.ts:113](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L113)

***

### error

> **error**: `string` \| `undefined`

Defined in: [react/hooks.ts:115](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L115)

Error message text (RFC 8040 §7 messages included when the body carried them).

***

### etag

> **etag**: `string` \| `undefined`

Defined in: [react/hooks.ts:119](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L119)

ETag of the ready read (undefined while loading or on error).

***

### httpStatus

> **httpStatus**: `number` \| `undefined`

Defined in: [react/hooks.ts:117](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L117)

HTTP status when the server answered (undefined for transport errors).

***

### lastModified

> **lastModified**: `string` \| `undefined`

Defined in: [react/hooks.ts:121](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L121)

Last-Modified of the ready read (undefined while loading or on error).

***

### status

> **status**: `"error"` \| `"loading"` \| `"ready"`

Defined in: [react/hooks.ts:112](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L112)
