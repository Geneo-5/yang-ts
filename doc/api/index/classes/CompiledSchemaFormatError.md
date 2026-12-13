[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / CompiledSchemaFormatError

# Class: CompiledSchemaFormatError

Defined in: [yang/serialization.ts:28](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/serialization.ts#L28)

## Extends

- `Error`

## Constructors

### Constructor

> **new CompiledSchemaFormatError**(`code`, `message`): `CompiledSchemaFormatError`

Defined in: [yang/serialization.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/serialization.ts#L29)

#### Parameters

##### code

`"format"` \| `"version"` \| `"structure"` \| `"unsupported-value"`

##### message

`string`

#### Returns

`CompiledSchemaFormatError`

#### Overrides

`Error.constructor`

## Properties

### code

> `readonly` **code**: `"format"` \| `"version"` \| `"structure"` \| `"unsupported-value"`

Defined in: [yang/serialization.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/serialization.ts#L30)
