[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / activeRequiredValues

# Function: activeRequiredValues()

> **activeRequiredValues**(`model`, `selected?`): `string`[]

Defined in: [forms/binding.ts:63](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/binding.ts#L63)

Required value paths for the current selection: always-required fields
(mandatory, list keys) plus the mandatory leaves of the selected cases'
own `requiredFieldPaths` (RFC 7950 §7.9: only the active case's mandatory
leaves must be present).

## Parameters

### model

`FormModel`

### selected?

`ActiveCases` = `...`

## Returns

`string`[]
