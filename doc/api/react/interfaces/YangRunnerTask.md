[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangRunnerTask

# Interface: YangRunnerTask\<T\>

Defined in: [react/runner.ts:43](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L43)

A task promise that can be cancelled (settles as a `YangTaskCancelledError`).

## Extends

- `Promise`\<`T`\>

## Type Parameters

### T

`T`

## Methods

### cancel()

> **cancel**(): `void`

Defined in: [react/runner.ts:44](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L44)

#### Returns

`void`
