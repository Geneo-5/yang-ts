[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / UseRestconfTreeOptions

# Interface: UseRestconfTreeOptions

Defined in: [react/tree.ts:52](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L52)

## Properties

### client

> **client**: [`RestconfClient`](../../index/interfaces/RestconfClient.md)

Defined in: [react/tree.ts:53](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L53)

***

### content?

> `optional` **content?**: `"config"` \| `"nonconfig"` \| `"all"`

Defined in: [react/tree.ts:59](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L59)

***

### list

> **list**: `string`

Defined in: [react/tree.ts:58](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L58)

Local name of the list to enumerate.

***

### parentPath

> **parentPath**: readonly [`YangPathSegment`](../../index/interfaces/YangPathSegment.md)[]

Defined in: [react/tree.ts:56](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L56)

The container or list entry that holds the list; `[]` for a top-level list (the datastore resource).

***

### query?

> `optional` **query?**: [`RestconfQueryParameters`](../../index/interfaces/RestconfQueryParameters.md)

Defined in: [react/tree.ts:61](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L61)

Host query parameters (depth rides here — the hook does not rely on it). `fields` is refused: the listing read owns it.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [react/tree.ts:62](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L62)

***

### schema

> **schema**: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

Defined in: [react/tree.ts:54](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L54)

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [react/tree.ts:64](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L64)

Host cancellation signal; honored by cancelling the in-flight reads.
