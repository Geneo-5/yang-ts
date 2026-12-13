[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / compileInputsFromInventory

# Function: compileInputsFromInventory()

> **compileInputsFromInventory**(`inventory`): [`InventoryCompileInputs`](../interfaces/InventoryCompileInputs.md)

Defined in: [restconf/library-loader.ts:280](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L280)

Turn a device inventory into the compiler's inputs: the `enabledFeatures`
set (one `module:feature` key per listed feature of each implement entry —
unqualified feature names are attributed to the entry's module, so a
feature defined in an included submodule is keyed by the parent module)
and the deviation module names to load alongside the implement modules.
Loading itself is the host's job: the names are answered, never fetched.

## Parameters

### inventory

[`YangLibraryInventory`](../interfaces/YangLibraryInventory.md)

## Returns

[`InventoryCompileInputs`](../interfaces/InventoryCompileInputs.md)
