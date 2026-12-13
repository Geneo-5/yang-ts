[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / CompiledSchemaNode

# Interface: CompiledSchemaNode

Defined in: [yang/compiler.ts:158](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L158)

## Properties

### children

> **children**: `CompiledSchemaNode`[]

Defined in: [yang/compiler.ts:188](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L188)

***

### config

> **config**: `boolean`

Defined in: [yang/compiler.ts:166](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L166)

***

### declaredIn

> **declaredIn**: `string`

Defined in: [yang/compiler.ts:164](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L164)

Document (module or submodule name) carrying the node's statements (RFC 7950 §5.6.2/§6.4.1).

***

### deviations

> **deviations**: [`YangStatement`](YangStatement.md)[]

Defined in: [yang/compiler.ts:180](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L180)

***

### featureDisabledValues?

> `optional` **featureDisabledValues?**: readonly `string`[]

Defined in: [yang/compiler.ts:184](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L184)

RFC 7950 §9.6.4/§9.7.4: enum/bit values whose own `if-feature` is disabled.

***

### featureRequirements

> **featureRequirements**: readonly `object`[]

Defined in: [yang/compiler.ts:178](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L178)

***

### ifFeatures

> **ifFeatures**: readonly `string`[]

Defined in: [yang/compiler.ts:177](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L177)

***

### keys

> **keys**: `string`[]

Defined in: [yang/compiler.ts:167](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L167)

***

### kind

> **kind**: `SchemaNodeKind`

Defined in: [yang/compiler.ts:159](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L159)

***

### metadata?

> `optional` **metadata?**: `Record`\<`string`, [`YangStatement`](YangStatement.md)[]\>

Defined in: [yang/compiler.ts:182](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L182)

RFC 7952: metadata substatements keyed by substatement keyword (source-linked).

***

### module

> **module**: `string`

Defined in: [yang/compiler.ts:161](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L161)

***

### mountPoint?

> `optional` **mountPoint?**: [`YangStatement`](YangStatement.md)

Defined in: [yang/compiler.ts:186](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L186)

RFC 8528: the `mount-point` extension statement (source-linked), when the node is a mount point.

***

### must

> **must**: readonly [`YangStatement`](YangStatement.md)[]

Defined in: [yang/compiler.ts:173](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L173)

***

### name

> **name**: `string`

Defined in: [yang/compiler.ts:160](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L160)

***

### namespace

> **namespace**: `string`

Defined in: [yang/compiler.ts:162](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L162)

***

### path

> **path**: `string`

Defined in: [yang/compiler.ts:165](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L165)

***

### properties

> **properties**: `Record`\<`string`, [`YangStatement`](YangStatement.md)[]\>

Defined in: [yang/compiler.ts:179](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L179)

***

### resolvedType?

> `optional` **resolvedType?**: `string`

Defined in: [yang/compiler.ts:169](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L169)

***

### source

> **source**: [`YangStatement`](YangStatement.md)

Defined in: [yang/compiler.ts:187](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L187)

***

### type?

> `optional` **type?**: [`YangStatement`](YangStatement.md)

Defined in: [yang/compiler.ts:168](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L168)

***

### typedefChain

> **typedefChain**: readonly [`YangStatement`](YangStatement.md)[]

Defined in: [yang/compiler.ts:170](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L170)

***

### typedefChainModules

> **typedefChainModules**: readonly `string`[]

Defined in: [yang/compiler.ts:172](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L172)

Module declaring each typedef of typedefChain, in the same order.

***

### whenConstraints

> **whenConstraints**: readonly [`YangStatement`](YangStatement.md)[]

Defined in: [yang/compiler.ts:174](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L174)

***

### whenHolders

> **whenHolders**: readonly `string`[]

Defined in: [yang/compiler.ts:176](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/compiler.ts#L176)

Schema path of the node each whenConstraints entry applies to (same order).
