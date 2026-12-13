[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfTreeEntry

# Interface: RestconfTreeEntry

Defined in: [react/tree.ts:41](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L41)

## Properties

### expansion

> **expansion**: [`RestconfTreeExpansion`](RestconfTreeExpansion.md)

Defined in: [react/tree.ts:49](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L49)

Per-entry expansion state; defaults to `{ status: "collapsed" }`.

***

### id

> **id**: `string` \| `undefined`

Defined in: [react/tree.ts:47](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L47)

Canonical entry URI (`<parent>/<list>=<key1>,<key2>`); undefined for an incomplete entry.

***

### keys

> **keys**: readonly `unknown`[]

Defined in: [react/tree.ts:43](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L43)

Key values aligned with the list's key-statement order.

***

### status

> **status**: `"complete"` \| `"incomplete"`

Defined in: [react/tree.ts:45](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L45)

"incomplete" when one or more key leaves are absent — never repaired.
