[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfErrorFieldTarget

# Interface: RestconfErrorFieldTarget

Defined in: [forms/error-path.ts:15](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/error-path.ts#L15)

## Properties

### fieldPath

> **fieldPath**: `string`

Defined in: [forms/error-path.ts:17](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/error-path.ts#L17)

Bare form-model path of the targeted field (e.g. "/catalog/artist[*]/bio").

***

### listEntries

> **listEntries**: readonly [`RestconfErrorListEntry`](RestconfErrorListEntry.md)[]

Defined in: [forms/error-path.ts:19](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/error-path.ts#L19)

One entry per list descended, in order, with the key predicates the server reported.
