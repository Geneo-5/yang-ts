[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangWorkerTransport

# Interface: YangWorkerTransport

Defined in: [react/runner.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L29)

Minimal Worker-like surface (browser `Worker` satisfies it; tests emulate).

## Accessors

### onmessage

#### Set Signature

> **set** **onmessage**(`handler`): `void`

Defined in: [react/runner.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L31)

##### Parameters

###### handler

((`event`) => `void`) \| `null`

##### Returns

`void`

## Methods

### postMessage()

> **postMessage**(`message`): `void`

Defined in: [react/runner.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L30)

#### Parameters

##### message

[`YangWorkerRequest`](../type-aliases/YangWorkerRequest.md)

#### Returns

`void`

***

### terminate()

> **terminate**(): `void`

Defined in: [react/runner.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L32)

#### Returns

`void`
