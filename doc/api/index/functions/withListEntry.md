[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / withListEntry

# Function: withListEntry()

> **withListEntry**(`values`, `listPath`, `index`, `entry`): `FormValues`

Defined in: [forms/binding.ts:121](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/binding.ts#L121)

Replace (or append, when `index === entries.length`) one entry record and
return a NEW values map — the input is never mutated, so React state can
treat the result as the next snapshot.

## Parameters

### values

`FormValues`

### listPath

`string`

### index

`number`

### entry

`FormValues`

## Returns

`FormValues`
