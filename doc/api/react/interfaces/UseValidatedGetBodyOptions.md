[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / UseValidatedGetBodyOptions

# Interface: UseValidatedGetBodyOptions

Defined in: [react/validated-body.ts:25](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L25)

## Properties

### body?

> `optional` **body?**: `unknown`

Defined in: [react/validated-body.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L29)

RFC 7951 JSON body (one top-level data node); absent → the hook stays idle.

***

### deadlineMs?

> `optional` **deadlineMs?**: `number`

Defined in: [react/validated-body.ts:37](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L37)

Wall-clock budget in milliseconds over the whole validation.

***

### includeState?

> `optional` **includeState?**: `boolean`

Defined in: [react/validated-body.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L35)

validateDataTree option: state `config false` data participates. Default true.

***

### parseXml?

> `optional` **parseXml?**: (`text`) => `Document`

Defined in: [react/validated-body.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L33)

Parser for the almost-empty placeholder document; defaults to the browser `DOMParser`. Required off-browser.

#### Parameters

##### text

`string`

#### Returns

`Document`

***

### schema

> **schema**: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

Defined in: [react/validated-body.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L27)

Compiled schema to validate against (identity — keep stable).

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [react/validated-body.ts:39](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L39)

Host signal — aborting cancels the task and surfaces `cancelled`.

***

### worker?

> `optional` **worker?**: [`YangWorkerTransport`](YangWorkerTransport.md)

Defined in: [react/validated-body.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L31)

Worker to delegate to; absent → tasks run on the main thread (fallback).
