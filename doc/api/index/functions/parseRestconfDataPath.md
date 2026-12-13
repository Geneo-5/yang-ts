[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / parseRestconfDataPath

# Function: parseRestconfDataPath()

> **parseRestconfDataPath**(`url`, `schema`, `restconfRoot?`): [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

Defined in: [restconf/paths.ts:193](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L193)

Inverse of nodeToRestconfDataPath: turn a RESTCONF data-resource URI back
into path segments. Accepts absolute URLs, bare paths, and the RFC 8527
datastore form (`<root>/ds/<datastore>/data/…`); RPC/action operation paths
are refused. Key values decode conservatively: boolean, integer and decimal
builtins become JS values, everything else stays a string. Output normalizes
like the builder — qualification on the first segment only, module carried
on every segment.

## Parameters

### url

`string` \| `URL`

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### restconfRoot?

`string` = `"/restconf"`

## Returns

[`YangPathSegment`](../interfaces/YangPathSegment.md)[]
