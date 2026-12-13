[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfOperationState

# Interface: RestconfOperationState

Defined in: [react/operation.ts:55](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L55)

## Properties

### outcome

> **outcome**: [`RestconfOperationOutcome`](../type-aliases/RestconfOperationOutcome.md) \| `undefined`

Defined in: [react/operation.ts:59](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L59)

***

### output

> **output**: `Record`\<`string`, `unknown`\> \| `undefined`

Defined in: [react/operation.ts:58](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L58)

Read output of the last done invocation (plain data); undefined otherwise.

***

### status

> **status**: `"error"` \| `"done"` \| `"idle"` \| `"sending"`

Defined in: [react/operation.ts:56](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L56)
