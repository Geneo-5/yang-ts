[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / OptimisticEditOptions

# Interface: OptimisticEditOptions

Defined in: [react/optimistic.ts:196](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L196)

## Properties

### client

> **client**: [`RestconfClient`](../../index/interfaces/RestconfClient.md) \| `undefined`

Defined in: [react/optimistic.ts:197](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L197)

***

### method?

> `optional` **method?**: `"POST"` \| `"PUT"` \| `"PATCH"` \| `"DELETE"`

Defined in: [react/optimistic.ts:205](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L205)

PATCH (merge, 204) by default; PUT replaces (201 created / 204 replaced); POST creates (201 + Location); DELETE removes (204).

***

### model

> **model**: `FormModel`

Defined in: [react/optimistic.ts:199](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L199)

The form model converts values to the RFC 7951 body (§195 contract).

***

### onIndeterminate?

> `optional` **onIndeterminate?**: `"submit"` \| `"block"`

Defined in: [react/optimistic.ts:215](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L215)

`invalid` (default) and `empty-body` always block; `indeterminate` submits
with its pending reasons visible so the server stays the authority.

***

### path?

> `optional` **path?**: readonly [`YangPathSegment`](../../index/interfaces/YangPathSegment.md)[]

Defined in: [react/optimistic.ts:203](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L203)

RESTCONF path segments to the resource (keys / leaf-list values included); default = the top-level resource itself.

***

### read?

> `optional` **read?**: [`OptimisticReadContext`](OptimisticReadContext.md)

Defined in: [react/optimistic.ts:209](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L209)

The last read of the edit target — fills `If-Match` when its path IS the target (validators belong to one resource).

***

### resource

> **resource**: `object`

Defined in: [react/optimistic.ts:201](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L201)

Target resource (module-qualified at the last step by the request builders).

#### module

> **module**: `string`

#### name

> **name**: `string`

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [react/optimistic.ts:210](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L210)

***

### schema?

> `optional` **schema?**: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

Defined in: [react/optimistic.ts:207](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L207)

Compiled schema — parses the create outcome's `Location` header back into segments (omit: location stays unparsed).
