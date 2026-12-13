[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / resolveModuleSet

# Function: resolveModuleSet()

> **resolveModuleSet**(`roots`, `loader`, `constraints?`): `Promise`\<[`YangModuleSet`](../interfaces/YangModuleSet.md)\>

Defined in: [yang/module-set.ts:401](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/module-set.ts#L401)

Resolve a transitive module and submodule closure without depending on browser transport APIs.

## Parameters

### roots

readonly [`YangModule`](../interfaces/YangModule.md)[]

### loader

`YangModuleLoader`

### constraints?

[`ModuleSetConstraints`](../interfaces/ModuleSetConstraints.md) = `{}`

## Returns

`Promise`\<[`YangModuleSet`](../interfaces/YangModuleSet.md)\>
