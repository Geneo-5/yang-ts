[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfResourceOptions

# Interface: RestconfResourceOptions

Defined in: [react/hooks.ts:124](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L124)

## Properties

### query?

> `optional` **query?**: [`RestconfQueryParameters`](../../index/interfaces/RestconfQueryParameters.md)

Defined in: [react/hooks.ts:134](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L134)

GET query parameters (`depth`, `content`, `with-defaults`, `fields`, …).

***

### resource?

> `optional` **resource?**: `object`

Defined in: [react/hooks.ts:126](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L126)

Extract the module-qualified node from the GET body (readRestconfData).

#### module

> **module**: `string`

#### name

> **name**: `string`

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [react/hooks.ts:132](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L132)

RESTCONF root for the GET (default `/restconf`).

***

### select?

> `optional` **select?**: (`body`) => `unknown`

Defined in: [react/hooks.ts:130](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L130)

Extract the data from the parsed JSON body; defaults to readRestconfData or the raw body.

#### Parameters

##### body

`unknown`

#### Returns

`unknown`

***

### send?

> `optional` **send?**: [`RestconfSendOptions`](../../index/interfaces/RestconfSendOptions.md)

Defined in: [react/hooks.ts:128](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/hooks.ts#L128)

Extra send options (headers, signal, timeout) per request.
