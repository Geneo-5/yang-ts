[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / FormRpcOperation

# Interface: FormRpcOperation

Defined in: [forms/form-model.ts:136](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L136)

## Properties

### hasInput

> **hasInput**: `boolean`

Defined in: [forms/form-model.ts:144](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L144)

***

### hasOutput

> **hasOutput**: `boolean`

Defined in: [forms/form-model.ts:145](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L145)

***

### help?

> `optional` **help?**: `string`

Defined in: [forms/form-model.ts:143](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L143)

***

### inputFields

> **inputFields**: [`FormField`](FormField.md)[]

Defined in: [forms/form-model.ts:146](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L146)

***

### kind

> **kind**: `"rpc"` \| `"action"`

Defined in: [forms/form-model.ts:137](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L137)

***

### label

> **label**: `string`

Defined in: [forms/form-model.ts:142](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L142)

***

### module

> **module**: `string`

Defined in: [forms/form-model.ts:139](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L139)

***

### name

> **name**: `string`

Defined in: [forms/form-model.ts:138](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L138)

***

### outputFields

> **outputFields**: [`FormField`](FormField.md)[]

Defined in: [forms/form-model.ts:147](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L147)

***

### parentPath

> **parentPath**: readonly `object`[]

Defined in: [forms/form-model.ts:141](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L141)

Data-node ancestors of an action (empty for RPCs): module + name, no keys — fill keys per instance at invocation.

***

### source

> **source**: [`YangStatement`](YangStatement.md)

Defined in: [forms/form-model.ts:148](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L148)
