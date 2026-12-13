[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangLibraryInventory

# Interface: YangLibraryInventory

Defined in: [restconf/library-loader.ts:166](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L166)

Modules and submodules of an ietf-yang-library payload (RFC 7895 / RFC 8525).

## Properties

### modules

> **modules**: [`YangLibraryModuleEntry`](YangLibraryModuleEntry.md)[]

Defined in: [restconf/library-loader.ts:167](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L167)

***

### submodules

> **submodules**: [`YangLibraryModuleEntry`](YangLibraryModuleEntry.md)[]

Defined in: [restconf/library-loader.ts:169](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L169)

RFC 8525 nested `submodule` lists; empty for RFC 7895 payloads.
