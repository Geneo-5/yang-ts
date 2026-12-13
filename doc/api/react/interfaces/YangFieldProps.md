[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangFieldProps

# Interface: YangFieldProps

Defined in: [react/field.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L29)

## Properties

### className?

> `optional` **className?**: `string`

Defined in: [react/field.ts:37](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L37)

Single styling passthrough: applied to the emitted control (input/select), or to the fieldset for group widgets.

***

### model

> **model**: `FormModel` \| `undefined`

Defined in: [react/field.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L30)

***

### name?

> `optional` **name?**: `string`

Defined in: [react/field.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L35)

Radio/fieldset name; defaults to the addressed path (leaf-list entries pass their own discriminator).

***

### onChange

> **onChange**: (`value`) => `void`

Defined in: [react/field.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L33)

#### Parameters

##### value

[`YangFieldValue`](../type-aliases/YangFieldValue.md)

#### Returns

`void`

***

### options?

> `optional` **options?**: [`YangFieldSpecOptions`](../../index/interfaces/YangFieldSpecOptions.md)

Defined in: [react/field.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L38)

***

### path

> **path**: `string` \| `undefined`

Defined in: [react/field.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L31)

***

### value

> **value**: [`YangFieldValue`](../type-aliases/YangFieldValue.md)

Defined in: [react/field.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L32)
