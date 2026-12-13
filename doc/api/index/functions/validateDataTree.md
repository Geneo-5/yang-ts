[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / validateDataTree

# Function: validateDataTree()

> **validateDataTree**(`schema`, `instance`, `options?`): [`InstanceValidationResult`](../interfaces/InstanceValidationResult.md)

Defined in: [validation/validate-instance.ts:145](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L145)

RFC 7950 structural validation over a whole instance document: list keys,
unique, mandatory nodes, min/max-elements, leafref integrity and the
compiled `must`/`when` constraint evaluation with three-valued results.
Elements outside the effective schema are invisible to the pass. Nodes
gated by a `when` whose condition cannot be proven for absent data make the
result indeterminate instead of false positives.

## Parameters

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### instance

`Document`

### options?

`InstanceValidationOptions` = `{}`

## Returns

[`InstanceValidationResult`](../interfaces/InstanceValidationResult.md)
