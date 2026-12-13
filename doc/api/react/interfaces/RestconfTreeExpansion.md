[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfTreeExpansion

# Interface: RestconfTreeExpansion

Defined in: [react/tree.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L29)

## Properties

### data?

> `optional` **data?**: `unknown`

Defined in: [react/tree.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L33)

Parsed expansion body; present while the entry is expanded (or was, while collapsed).

***

### error?

> `optional` **error?**: `unknown`

Defined in: [react/tree.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L38)

The failure that ended the read; retained for "error" and "gone".

***

### etag?

> `optional` **etag?**: `string`

Defined in: [react/tree.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L35)

Cached conditional-request headers; cleared by refreshList, replaced by refresh.

***

### lastModified?

> `optional` **lastModified?**: `string`

Defined in: [react/tree.ts:36](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L36)

***

### status

> **status**: `"error"` \| `"loading"` \| `"collapsed"` \| `"expanded"` \| `"gone"`

Defined in: [react/tree.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/tree.ts#L31)

"collapsed" keeps the cached data; "loading" is an in-flight read; "expanded" carries it; "error"/"gone" retain the failure.
