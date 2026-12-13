[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangPatchOptions

# Interface: YangPatchOptions

Defined in: [restconf/yang-patch.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L38)

## Properties

### comment?

> `optional` **comment?**: `string`

Defined in: [restconf/yang-patch.ts:41](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L41)

***

### patchId

> **patchId**: `string`

Defined in: [restconf/yang-patch.ts:40](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L40)

Audit identifier echoed back in the status (RFC 8072 §3); required.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/yang-patch.ts:44](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L44)

***

### targetPath?

> `optional` **targetPath?**: readonly [`YangPathSegment`](YangPathSegment.md)[]

Defined in: [restconf/yang-patch.ts:43](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L43)

Configuration-resource path; empty (default) targets the datastore root.
