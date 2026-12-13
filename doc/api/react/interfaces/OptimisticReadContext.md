[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / OptimisticReadContext

# Interface: OptimisticReadContext

Defined in: [react/optimistic.ts:219](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L219)

The last read of the edit target — fills `If-Match` when its path IS the target.

## Properties

### etag

> **etag**: `string` \| `undefined`

Defined in: [react/optimistic.ts:223](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L223)

ETag of that read (from the ready state); undefined → no header.

***

### path

> **path**: readonly [`YangPathSegment`](../../index/interfaces/YangPathSegment.md)[]

Defined in: [react/optimistic.ts:221](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L221)

The data-resource path the host read (exactly what `useRestconfResource` was pointed at).
