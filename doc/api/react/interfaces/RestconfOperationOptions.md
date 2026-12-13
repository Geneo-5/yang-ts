[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfOperationOptions

# Interface: RestconfOperationOptions

Defined in: [react/operation.ts:26](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L26)

## Properties

### headers?

> `optional` **headers?**: `Readonly`\<`Record`\<`string`, `string`\>\>

Defined in: [react/operation.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L31)

Static headers forwarded to every invocation.

***

### path?

> `optional` **path?**: readonly [`YangPathSegment`](../../index/interfaces/YangPathSegment.md)[]

Defined in: [react/operation.ts:28](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L28)

Parent path for ACTIONS (keys included) — required for actions, ignored for RPCs.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [react/operation.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L29)

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [react/operation.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L35)

Host signal — aborting it cancels the in-flight invocation.

***

### timeoutMs?

> `optional` **timeoutMs?**: `number`

Defined in: [react/operation.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L33)

Per-invocation request timeout in milliseconds.
