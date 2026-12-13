[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / FormField

# Interface: FormField

Defined in: [forms/form-model.ts:79](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L79)

## Properties

### caseName?

> `optional` **caseName?**: `string`

Defined in: [forms/form-model.ts:104](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L104)

Name of the immediate `case` holding the field (absent outside choices).

***

### casePath?

> `optional` **casePath?**: `string`

Defined in: [forms/form-model.ts:102](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L102)

Schema path of the `choice` the field belongs to through a `case` (absent outside choices).

***

### constraints

> **constraints**: `FormConstraint`[]

Defined in: [forms/form-model.ts:97](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L97)

***

### control

> **control**: [`FormControlKind`](../type-aliases/FormControlKind.md)

Defined in: [forms/form-model.ts:84](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L84)

***

### defaultValue?

> `optional` **defaultValue?**: `string`

Defined in: [forms/form-model.ts:89](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L89)

***

### help?

> `optional` **help?**: `string`

Defined in: [forms/form-model.ts:87](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L87)

***

### label

> **label**: `string`

Defined in: [forms/form-model.ts:86](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L86)

***

### maxElements?

> `optional` **maxElements?**: `number`

Defined in: [forms/form-model.ts:94](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L94)

***

### minElements?

> `optional` **minElements?**: `number`

Defined in: [forms/form-model.ts:93](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L93)

***

### module

> **module**: `string`

Defined in: [forms/form-model.ts:82](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L82)

***

### multiple

> **multiple**: `boolean`

Defined in: [forms/form-model.ts:92](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L92)

***

### name

> **name**: `string`

Defined in: [forms/form-model.ts:80](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L80)

***

### options

> **options**: `FormOption`[]

Defined in: [forms/form-model.ts:95](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L95)

***

### path

> **path**: `string`

Defined in: [forms/form-model.ts:81](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L81)

***

### readOnly

> **readOnly**: `boolean`

Defined in: [forms/form-model.ts:91](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L91)

***

### required

> **required**: `boolean`

Defined in: [forms/form-model.ts:90](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L90)

***

### restrictions

> **restrictions**: `FormFieldRestrictions`

Defined in: [forms/form-model.ts:96](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L96)

***

### scope

> **scope**: `"data"` \| `"rpc-input"` \| `"rpc-output"` \| `"action-input"` \| `"action-output"`

Defined in: [forms/form-model.ts:83](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L83)

***

### source

> **source**: [`YangStatement`](YangStatement.md)

Defined in: [forms/form-model.ts:98](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L98)

***

### units?

> `optional` **units?**: `string`

Defined in: [forms/form-model.ts:88](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L88)

***

### unresolvedType

> **unresolvedType**: `boolean`

Defined in: [forms/form-model.ts:100](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L100)

True when the field type/typedef chain could not be resolved from the supplied modules.

***

### yangType

> **yangType**: `string`

Defined in: [forms/form-model.ts:85](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L85)
