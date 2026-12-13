[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / useYangField

# Function: useYangField()

> **useYangField**(`model`, `path`, `options?`): [`YangFieldSpec`](../../index/interfaces/YangFieldSpec.md) \| `undefined`

Defined in: [react/field.ts:42](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/field.ts#L42)

The auto-widget decision as a hook: memoized over (model, path, radioThreshold) so a fresh options literal does not recompile.

## Parameters

### model

`FormModel` \| `undefined`

### path

`string` \| `undefined`

### options?

[`YangFieldSpecOptions`](../../index/interfaces/YangFieldSpecOptions.md)

## Returns

[`YangFieldSpec`](../../index/interfaces/YangFieldSpec.md) \| `undefined`
