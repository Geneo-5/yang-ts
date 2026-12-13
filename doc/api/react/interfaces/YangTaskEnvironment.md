[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangTaskEnvironment

# Interface: YangTaskEnvironment

Defined in: [react/worker-core.ts:26](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-core.ts#L26)

The host supplies the DOM parser (browser `DOMParser`, xmldom in tests/SSR).

## Properties

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [react/worker-core.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-core.ts#L29)

Optional cooperative cancellation for `validate` (checked at every element visit).

## Methods

### parseXml()

> **parseXml**(`text`): `Document`

Defined in: [react/worker-core.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-core.ts#L27)

#### Parameters

##### text

`string`

#### Returns

`Document`
