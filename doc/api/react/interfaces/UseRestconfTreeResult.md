[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / UseRestconfTreeResult

# Interface: UseRestconfTreeResult

Defined in: [react/tree.ts:67](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L67)

## Properties

### collapse

> **collapse**: (`id`) => `void`

Defined in: [react/tree.ts:75](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L75)

Mark the entry collapsed while keeping the cached data; nothing to collapse is a no-op.

#### Parameters

##### id

`string`

#### Returns

`void`

***

### entries

> **entries**: readonly [`RestconfTreeEntry`](RestconfTreeEntry.md)[]

Defined in: [react/tree.ts:70](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L70)

***

### error?

> `optional` **error?**: `unknown`

Defined in: [react/tree.ts:69](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L69)

***

### expand

> **expand**: (`id`) => `void`

Defined in: [react/tree.ts:73](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L73)

Read the entry fresh and cache it; unknown or incomplete ids are a no-op.

#### Parameters

##### id

`string`

#### Returns

`void`

***

### refresh

> **refresh**: (`id`) => `void`

Defined in: [react/tree.ts:77](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L77)

Re-read the entry and replace the cache (same read as expand).

#### Parameters

##### id

`string`

#### Returns

`void`

***

### refreshList

> **refreshList**: () => `void`

Defined in: [react/tree.ts:71](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L71)

#### Returns

`void`

***

### status

> **status**: `"error"` \| `"loading"` \| `"ready"` \| `"idle"`

Defined in: [react/tree.ts:68](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L68)
