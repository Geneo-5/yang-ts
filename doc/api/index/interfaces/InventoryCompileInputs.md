[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / InventoryCompileInputs

# Interface: InventoryCompileInputs

Defined in: [restconf/library-loader.ts:265](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L265)

## Properties

### deviationModules

> **deviationModules**: readonly `string`[]

Defined in: [restconf/library-loader.ts:269](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L269)

Deviation module names referenced by implement entries, deduped in first-seen order (self-references kept — the compiler judges them).

***

### enabledFeatures

> **enabledFeatures**: `ReadonlySet`\<`string`\>

Defined in: [restconf/library-loader.ts:267](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L267)

Flat `module:feature` set for `compileYangModules` — implement entries only (import-only carries none).
