[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangSchemaState

# Type Alias: YangSchemaState

> **YangSchemaState** = \{ `status`: `"loading"`; \} \| \{ `schema`: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md); `status`: `"ready"`; \} \| \{ `error`: `string`; `status`: `"error"`; \}

Defined in: [react/provider.ts:19](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/provider.ts#L19)

Plain serializable state: the compiled schema renders fine, errors become
text (never Error objects) so `JSON.stringify`/debuggers show honest values.
