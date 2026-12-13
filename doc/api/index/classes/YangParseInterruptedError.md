[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangParseInterruptedError

# Class: YangParseInterruptedError

Defined in: [yang/parser.ts:15](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/parser.ts#L15)

Thrown when a cooperative budget fires mid-parse; distinct from a syntax error.

## Extends

- `Error`

## Constructors

### Constructor

> **new YangParseInterruptedError**(`reason`, `location`): `YangParseInterruptedError`

Defined in: [yang/parser.ts:16](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/parser.ts#L16)

#### Parameters

##### reason

`"cancelled"` \| `"deadline"`

##### location

`SourceLocation`

#### Returns

`YangParseInterruptedError`

#### Overrides

`Error.constructor`

## Properties

### location

> `readonly` **location**: `SourceLocation`

Defined in: [yang/parser.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/parser.ts#L18)

***

### reason

> `readonly` **reason**: `"cancelled"` \| `"deadline"`

Defined in: [yang/parser.ts:17](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/yang/parser.ts#L17)
