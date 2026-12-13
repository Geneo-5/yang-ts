[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / CompiledYangXPath

# Interface: CompiledYangXPath

Defined in: [xpath/xpath.ts:49](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L49)

## Properties

### qualifiedSource

> `readonly` **qualifiedSource**: `string`

Defined in: [xpath/xpath.ts:51](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L51)

***

### source

> `readonly` **source**: `string`

Defined in: [xpath/xpath.ts:50](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L50)

## Methods

### evaluate()

> **evaluate**(`options`): `XPathResult`

Defined in: [xpath/xpath.ts:52](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L52)

#### Parameters

##### options

`YangXPathEvaluationOptions`

#### Returns

`XPathResult`

***

### evaluateBoolean()

> **evaluateBoolean**(`options`): `boolean`

Defined in: [xpath/xpath.ts:53](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L53)

#### Parameters

##### options

`YangXPathEvaluationOptions`

#### Returns

`boolean`

***

### evaluateNumber()

> **evaluateNumber**(`options`): `number`

Defined in: [xpath/xpath.ts:54](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L54)

#### Parameters

##### options

`YangXPathEvaluationOptions`

#### Returns

`number`

***

### evaluateString()

> **evaluateString**(`options`): `string`

Defined in: [xpath/xpath.ts:55](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L55)

#### Parameters

##### options

`YangXPathEvaluationOptions`

#### Returns

`string`

***

### select()

> **select**(`options`): `Node`[]

Defined in: [xpath/xpath.ts:56](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/xpath.ts#L56)

#### Parameters

##### options

`YangXPathEvaluationOptions`

#### Returns

`Node`[]
