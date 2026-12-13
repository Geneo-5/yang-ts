[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / documentToYangJson

# Function: documentToYangJson()

> **documentToYangJson**(`schema`, `doc`): `Record`\<`string`, `unknown`\>

Defined in: [restconf/yang-json.ts:659](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-json.ts#L659)

Encode an XML instance document as an RFC 7951 JSON body: one top-level
member for the document root (always module-qualified), the §4–§6 rules in
reverse. Elements without a schema node raise `YangJsonError` — encode
what the schema knows, never guess.

## Parameters

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### doc

`Document`

## Returns

`Record`\<`string`, `unknown`\>
