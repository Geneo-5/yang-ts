[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createFormModel

# Function: createFormModel()

> **createFormModel**(`input`, `options?`): `FormModel`

Defined in: [forms/form-model.ts:166](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/form-model.ts#L166)

Build framework-neutral form metadata from a compiled schema (§87) or, for
compatibility, from a parsed module (compiled on the fly with any supplied
`options.modules`). The compiled path carries `uses` expansions, augments,
deviations, rpc AND action operations, choice/case structure and the
compiler's feature knowledge (feature-gated enum/bit options are dropped);
feature-gated nodes survive as `if-feature` pending constraints unless the
schema was compiled with an `enabledFeatures` set.

## Parameters

### input

[`YangModule`](../interfaces/YangModule.md) \| [`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### options?

`FormModelOptions` = `{}`

## Returns

`FormModel`
