[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfNetworkError

# Class: RestconfNetworkError

Defined in: [restconf/client.ts:132](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L132)

§205: a request that never got an HTTP response (browser `TypeError` —
CORS, DNS, offline). Because browsers hide the status and headers of
blocked responses, the message carries the checklist hint instead of the
generic "Failed to fetch"; the original error stays reachable as `cause`.

## Extends

- `Error`

## Constructors

### Constructor

> **new RestconfNetworkError**(`cause`): `RestconfNetworkError`

Defined in: [restconf/client.ts:133](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L133)

#### Parameters

##### cause

`unknown`

#### Returns

`RestconfNetworkError`

#### Overrides

`Error.constructor`
