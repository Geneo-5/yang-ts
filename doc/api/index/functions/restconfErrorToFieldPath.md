[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / restconfErrorToFieldPath

# Function: restconfErrorToFieldPath()

> **restconfErrorToFieldPath**(`model`, `errorPath`): [`RestconfErrorFieldTarget`](../interfaces/RestconfErrorFieldTarget.md) \| `undefined`

Defined in: [forms/error-path.ts:77](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/error-path.ts#L77)

Resolve an RFC 8040 §7 `error-path` to the form field it targets. Returns
the bare `FormField.path` and one `listEntries` entry per list descended
(key predicates as reported by the server, values kept as strings), or
`undefined` when the path cannot be parsed, ends at a non-field node, or
matches no form field. Choice/case segments are transparent, exactly as in
the form model's bare paths.

## Parameters

### model

`FormModel`

### errorPath

`string`

## Returns

[`RestconfErrorFieldTarget`](../interfaces/RestconfErrorFieldTarget.md) \| `undefined`
