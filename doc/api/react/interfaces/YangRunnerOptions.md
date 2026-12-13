[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangRunnerOptions

# Interface: YangRunnerOptions

Defined in: [react/runner.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L35)

## Properties

### worker?

> `optional` **worker?**: [`YangWorkerTransport`](YangWorkerTransport.md)

Defined in: [react/runner.ts:37](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L37)

Worker to delegate to; absent → tasks run on the main thread (fallback).

## Methods

### parseXml()

> **parseXml**(`text`): `Document`

Defined in: [react/runner.ts:39](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L39)

Parser for instance XML (main-thread fallback and worker host glue both need one).

#### Parameters

##### text

`string`

#### Returns

`Document`
