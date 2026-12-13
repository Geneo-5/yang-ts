[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / serializeCompiledSchema

# Function: serializeCompiledSchema()

> **serializeCompiledSchema**(`schema`): [`CompiledSchemaJson`](../interfaces/CompiledSchemaJson.md)

Defined in: [yang/serialization.ts:170](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/serialization.ts#L170)

Serialize a compiled schema as the versioned JSON envelope. Throws
`CompiledSchemaFormatError` with code `unsupported-value` when the schema
carries anything a JSON file cannot (functions, DOM nodes, symbols,
non-finite numbers) rather than silently dropping it.

## Parameters

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

## Returns

[`CompiledSchemaJson`](../interfaces/CompiledSchemaJson.md)
