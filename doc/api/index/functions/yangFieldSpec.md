[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / yangFieldSpec

# Function: yangFieldSpec()

> **yangFieldSpec**(`model`, `path`, `options?`): [`YangFieldSpec`](../interfaces/YangFieldSpec.md) \| `undefined`

Defined in: [forms/widget-spec.ts:365](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L365)

The auto-widget decision for one node addressable by path. A path naming a
`FormModel.choices` entry yields the CASE-SELECTOR spec; a path naming a
`FormField` yields the field spec; anything else returns `undefined` —
never a guessed verdict.

## Parameters

### model

`FormModel`

### path

`string`

### options?

[`YangFieldSpecOptions`](../interfaces/YangFieldSpecOptions.md) = `{}`

## Returns

[`YangFieldSpec`](../interfaces/YangFieldSpec.md) \| `undefined`
