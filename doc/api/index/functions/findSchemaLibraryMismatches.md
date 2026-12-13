[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / findSchemaLibraryMismatches

# Function: findSchemaLibraryMismatches()

> **findSchemaLibraryMismatches**(`schema`, `inventory`): [`SchemaRevisionMismatch`](../interfaces/SchemaRevisionMismatch.md)[]

Defined in: [restconf/schema-mismatch.ts:84](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/schema-mismatch.ts#L84)

Compare a precompiled schema (or any `CompiledYangSchema`) with the
module inventory a device reports (RFC 7895/8525 payloads parsed by
`yangLibraryInventory`). Returns one entry per actionable difference:
a revision the device serves that the bundle does not carry
(`different-revision`), a module the device dropped
(`only-in-schema`), or an `implement` module the precompiled bundle
lacks (`only-in-library` — forms cannot be built for it). Device modules
with `conformance: import` are never reported: the bundle already
decided what it needs, and imports constrain form building nothing.
The page decides what to do — switch to the discovered-schema loader
path, warn, or refuse.

## Parameters

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### inventory

[`YangLibraryInventory`](../interfaces/YangLibraryInventory.md)

## Returns

[`SchemaRevisionMismatch`](../interfaces/SchemaRevisionMismatch.md)[]
