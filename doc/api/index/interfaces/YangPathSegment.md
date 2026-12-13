[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangPathSegment

# Interface: YangPathSegment

Defined in: [restconf/paths.ts:14](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L14)

## Properties

### keys?

> `optional` **keys?**: readonly [`YangPathKey`](YangPathKey.md)[]

Defined in: [restconf/paths.ts:20](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L20)

List keys in the order declared by the YANG key statement.

***

### leafListValue?

> `optional` **leafListValue?**: [`RestconfScalar`](../type-aliases/RestconfScalar.md)

Defined in: [restconf/paths.ts:22](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L22)

Leaf-list instance value, when this segment identifies one instance.

***

### module

> **module**: `string`

Defined in: [restconf/paths.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L18)

Module that defines this data node.

***

### name

> **name**: `string`

Defined in: [restconf/paths.ts:16](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L16)

YANG identifier.
