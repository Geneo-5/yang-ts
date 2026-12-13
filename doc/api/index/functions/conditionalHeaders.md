[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / conditionalHeaders

# Function: conditionalHeaders()

> **conditionalHeaders**(`response`): `Record`\<`string`, `string`\>

Defined in: [restconf/conditional.ts:6](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/conditional.ts#L6)

10.1.6 — turn a GET response's ETag/Last-Modified into the conditional
edit headers (If-Match / If-Unmodified-Since) that make an edit fail
loudly (412) when the resource moved underneath the reader.

## Parameters

### response

#### headers

\{ `get`(`name`): `string` \| `null`; \}

#### headers.get

(`name`) => `string` \| `null`

## Returns

`Record`\<`string`, `string`\>
