[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangProviderProps

# Interface: YangProviderProps

Defined in: [react/provider.ts:24](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/provider.ts#L24)

§208 — the engine's React layer, published under the `yang-browser-engine/react` sub-path.

## Properties

### children?

> `optional` **children?**: `ReactNode`

Defined in: [react/provider.ts:36](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/provider.ts#L36)

***

### compile?

> `optional` **compile?**: () => `Promise`\<[`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)\>

Defined in: [react/provider.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/provider.ts#L35)

Compilation to run in an effect on mount (§209): the first render shows a
loading state and the result hydrates without mismatch. Re-runs when the
factory identity changes; results of stale runs are dropped.

#### Returns

`Promise`\<[`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)\>

***

### schema?

> `optional` **schema?**: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

Defined in: [react/provider.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/provider.ts#L29)

An already-compiled schema: the provider exposes it from the first render
(server render and hydration match — §209). Takes precedence over `compile`.
