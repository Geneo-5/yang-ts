[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangRestconfSchemaState

# Type Alias: YangRestconfSchemaState

> **YangRestconfSchemaState** = \{ `status`: `"loading"`; \} \| \{ `diagnostics`: readonly [`ModuleSetDiagnostic`](../../index/interfaces/ModuleSetDiagnostic.md)[]; `inventory`: [`YangLibraryInventory`](../../index/interfaces/YangLibraryInventory.md); `mismatches`: [`SchemaRevisionMismatch`](../../index/interfaces/SchemaRevisionMismatch.md)[]; `schema`: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md); `status`: `"ready"`; \} \| \{ `error`: `string`; `status`: `"error"`; \}

Defined in: [react/yang-schema.ts:73](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/yang-schema.ts#L73)

## Union Members

### Type Literal

\{ `status`: `"loading"`; \}

***

### Type Literal

\{ `diagnostics`: readonly [`ModuleSetDiagnostic`](../../index/interfaces/ModuleSetDiagnostic.md)[]; `inventory`: [`YangLibraryInventory`](../../index/interfaces/YangLibraryInventory.md); `mismatches`: [`SchemaRevisionMismatch`](../../index/interfaces/SchemaRevisionMismatch.md)[]; `schema`: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md); `status`: `"ready"`; \}

#### diagnostics

> **diagnostics**: readonly [`ModuleSetDiagnostic`](../../index/interfaces/ModuleSetDiagnostic.md)[]

Resolution diagnostics (loader/parse problems) ride along — inspect them; compile diagnostics stay on `schema.diagnostics`.

#### inventory

> **inventory**: [`YangLibraryInventory`](../../index/interfaces/YangLibraryInventory.md)

#### mismatches

> **mismatches**: [`SchemaRevisionMismatch`](../../index/interfaces/SchemaRevisionMismatch.md)[]

#### schema

> **schema**: [`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

#### status

> **status**: `"ready"`

***

### Type Literal

\{ `error`: `string`; `status`: `"error"`; \}
