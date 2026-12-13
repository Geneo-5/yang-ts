[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangJsonError

# Class: YangJsonError

Defined in: [restconf/yang-json.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-json.ts#L27)

RFC 7951 (JSON encoding of YANG data) ↔ XML instance trees.

RESTCONF speaks RFC 7951 (`application/yang-data+json`) while the engine's
validation, candidate evaluation and constraint evaluation run on XML
instance documents. This adapter bridges the two so a JSON response can be
decoded into a document, validated/prefilled, and written back.

Encoding rules implemented (RFC 7951 §4–§6): member names are
module-qualified only at namespace changes (the document root is always
qualified), int64/uint64/decimal64 stay strings, `empty` is `[null]`,
`bits` are space-separated strings, identityref values are qualified with
the module that defines the identity, and instance-identifier strings are
encoded with namespace declarations derived from RFC 7951 module-name
prefixes; `anydata`/`anyxml` content converts
structurally, without schema knowledge (best effort).

## Extends

- `Error`

## Constructors

### Constructor

> **new YangJsonError**(`message`, `path`): `YangJsonError`

Defined in: [restconf/yang-json.ts:28](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-json.ts#L28)

#### Parameters

##### message

`string`

##### path

`string`

#### Returns

`YangJsonError`

#### Overrides

`Error.constructor`

## Properties

### path

> `readonly` **path**: `string`

Defined in: [restconf/yang-json.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/yang-json.ts#L30)
