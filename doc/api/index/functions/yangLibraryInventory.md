[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / yangLibraryInventory

# Function: yangLibraryInventory()

> **yangLibraryInventory**(`payload`): [`YangLibraryInventory`](../interfaces/YangLibraryInventory.md)

Defined in: [restconf/library-loader.ts:183](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L183)

Modules and submodules of an ietf-yang-library payload. Accepts the RFC 7895
`modules-state` shape and the RFC 8525 `yang-library`/`module-set` shape,
with or without the `ietf-yang-library` prefix, or an already-unwrapped
module list.

RFC 7895 section 5.2 and RFC 8525 (2019-01-04) nest the `submodule` list
inside each `module` — and RFC 8525 also inside each `import-only-module`
— row, and RFC 8525 lists import-only modules under their own
`import-only-module` list; both are flattened into the inventory.

## Parameters

### payload

`unknown`

## Returns

[`YangLibraryInventory`](../interfaces/YangLibraryInventory.md)
