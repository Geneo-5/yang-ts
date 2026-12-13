[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / MountedYangLibrary

# Interface: MountedYangLibrary

Defined in: [restconf/mount-library.ts:26](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L26)

## Properties

### flavour

> **flavour**: [`MountedLibraryFlavour`](../type-aliases/MountedLibraryFlavour.md)

Defined in: [restconf/mount-library.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L32)

Which resource answered — the cache id's meaning depends on it.

***

### id?

> `optional` **id?**: `string`

Defined in: [restconf/mount-library.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L30)

`content-id` (RFC 8525) or `module-set-id` (RFC 7895); absent when the payload carries neither.

***

### inventory

> **inventory**: [`YangLibraryInventory`](YangLibraryInventory.md)

Defined in: [restconf/mount-library.ts:28](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L28)

Flattened modules/submodules of the instance's YANG Library.
