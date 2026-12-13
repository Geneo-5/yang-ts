[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangLibraryModuleEntry

# Interface: YangLibraryModuleEntry

Defined in: [restconf/library-loader.ts:4](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L4)

One module row of an ietf-yang-library payload (RFC 7895 / RFC 8525).

## Properties

### conformance?

> `optional` **conformance?**: `"import"` \| `"implement"`

Defined in: [restconf/library-loader.ts:9](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L9)

RFC 7895 conformance-type; `import` modules still load for compilation.

***

### deviations?

> `optional` **deviations?**: readonly `string`[]

Defined in: [restconf/library-loader.ts:17](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L17)

Deviation module names referenced by this entry (RFC 8525 leafrefs / RFC 7895 `{ name, revision? }` rows).

***

### features?

> `optional` **features?**: readonly `string`[]

Defined in: [restconf/library-loader.ts:15](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L15)

Feature names the server supports for this module (RFC 7895/8525 leaf-list); unqualified — the declaring module is the entry's.

***

### location?

> `optional` **location?**: `string` \| readonly `string`[]

Defined in: [restconf/library-loader.ts:11](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L11)

URL for fetching the module's YANG source, if the server advertises one.

***

### name

> **name**: `string`

Defined in: [restconf/library-loader.ts:5](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L5)

***

### namespace?

> `optional` **namespace?**: `string`

Defined in: [restconf/library-loader.ts:7](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L7)

***

### revision?

> `optional` **revision?**: `string`

Defined in: [restconf/library-loader.ts:6](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L6)

***

### schema?

> `optional` **schema?**: `string`

Defined in: [restconf/library-loader.ts:13](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L13)

RFC 7895 `schema` leaf: URL for the XML-format schema resource.
