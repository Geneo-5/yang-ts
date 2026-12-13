[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / CompiledYangSchema

# Interface: CompiledYangSchema

Defined in: [yang/compiler.ts:244](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L244)

## Properties

### diagnostics

> **diagnostics**: `CompilerDiagnostic`[]

Defined in: [yang/compiler.ts:248](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L248)

***

### identities

> **identities**: readonly `CompiledIdentity`[]

Defined in: [yang/compiler.ts:247](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L247)

***

### modules

> **modules**: readonly [`YangModule`](YangModule.md)[]

Defined in: [yang/compiler.ts:249](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L249)

***

### mountPoints

> **mountPoints**: `Readonly`\<`Record`\<`string`, readonly [`CompiledSchemaNode`](CompiledSchemaNode.md)[]\>\>

Defined in: [yang/compiler.ts:252](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L252)

RFC 8528 §3.3: mount-point index keyed by `module:label` (the module where a grouping is USED binds the label).

***

### operations

> **operations**: `CompiledOperation`[]

Defined in: [yang/compiler.ts:246](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L246)

***

### roots

> **roots**: [`CompiledSchemaNode`](CompiledSchemaNode.md)[]

Defined in: [yang/compiler.ts:245](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L245)

***

### submodules

> **submodules**: readonly [`YangModule`](YangModule.md)[]

Defined in: [yang/compiler.ts:250](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L250)
