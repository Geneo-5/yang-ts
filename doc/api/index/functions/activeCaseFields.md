[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / activeCaseFields

# Function: activeCaseFields()

> **activeCaseFields**(`model`, `selected?`): [`FormField`](../interfaces/FormField.md)[]

Defined in: [forms/binding.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/binding.ts#L31)

The fields to render for the current case selection: always-on fields plus
the fields of each selected case. An unknown choice path or case name is a
binding bug and throws (fail loudly instead of silently hiding fields).

## Parameters

### model

`FormModel`

### selected?

`ActiveCases` = `...`

## Returns

[`FormField`](../interfaces/FormField.md)[]
