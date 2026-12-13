[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / yangJsonToDocument

# Function: yangJsonToDocument()

> **yangJsonToDocument**(`schema`, `json`, `options`): `Document`

Defined in: [restconf/yang-json.ts:109](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-json.ts#L109)

Decode an RFC 7951 JSON body into an XML instance document for the
existing validation/candidate/prefill pipeline. The JSON must carry
exactly one top-level data node (a RESTCONF resource body); validate
resource by resource otherwise. `options.document` supplies the DOM
implementation (the engine ships without one); its documentElement is
replaced by the built root. Throws `YangJsonError` with the JSON path of
the offending member for unknown or malformed shapes.

## Parameters

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### json

`unknown`

### options

[`YangJsonToDocumentOptions`](../interfaces/YangJsonToDocumentOptions.md)

## Returns

`Document`
