[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangPatchEdit

# Interface: YangPatchEdit

Defined in: [restconf/yang-patch.ts:24](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L24)

## Properties

### editId

> **editId**: `string`

Defined in: [restconf/yang-patch.ts:26](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L26)

Unique within the patch (RFC 8072 §3).

***

### operation

> **operation**: [`YangPatchOperation`](../type-aliases/YangPatchOperation.md)

Defined in: [restconf/yang-patch.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L27)

***

### point?

> `optional` **point?**: `string`

Defined in: [restconf/yang-patch.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L31)

Required for insert|move with where before|after; refused otherwise.

***

### target

> **target**: `string`

Defined in: [restconf/yang-patch.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L29)

Absolute (datastore) or child-relative (configuration) target path expression.

***

### value?

> `optional` **value?**: `Record`\<`string`, `unknown`\>

Defined in: [restconf/yang-patch.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L35)

Required for create|merge|replace|insert; refused for delete|move|remove.

***

### where?

> `optional` **where?**: [`YangPatchWhere`](../type-aliases/YangPatchWhere.md)

Defined in: [restconf/yang-patch.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-patch.ts#L33)

Only for insert|move; defaults to last on the wire when omitted.
