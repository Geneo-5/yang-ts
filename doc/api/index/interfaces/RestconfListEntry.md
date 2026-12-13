[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfListEntry

# Interface: RestconfListEntry

Defined in: [restconf/paths.ts:925](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L925)

10.4.9.5 — decode the listing read's response into per-entry key values.
The body is the parent resource encoded per RFC 7951 (§5.4: a list instance
is a name/array pair; member order inside an entry is arbitrary). An empty
array and an absent member both mean no entries; the §B.3.2 depth shape
(member present but not an array) means the server returned no entries —
the decoder never invents keys. An entry missing a key leaf is returned as
`incomplete` with `undefined` in its place, never repaired.

## Properties

### keys

> **keys**: readonly `unknown`[]

Defined in: [restconf/paths.ts:927](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L927)

Key values aligned with the list's key-statement order; `undefined` for a key leaf the entry omits.

***

### status

> **status**: `"complete"` \| `"incomplete"`

Defined in: [restconf/paths.ts:929](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L929)

"incomplete" when one or more key leaves are absent — never repaired.
