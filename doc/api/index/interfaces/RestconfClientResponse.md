[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfClientResponse

# Interface: RestconfClientResponse

Defined in: [restconf/client.ts:68](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L68)

Minimal header lookup the caller uses for `Location`/`ETag`/`Last-Modified`.

## Properties

### headers

> **headers**: `object`

Defined in: [restconf/client.ts:70](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L70)

#### get()

> **get**(`name`): `string` \| `null`

##### Parameters

###### name

`string`

##### Returns

`string` \| `null`

***

### status

> `readonly` **status**: `number`

Defined in: [restconf/client.ts:69](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L69)

## Methods

### json()

> **json**(): `Promise`\<`unknown`\>

Defined in: [restconf/client.ts:72](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/client.ts#L72)

Parsed JSON body; `undefined` for 204 (and bodies the server left empty).

#### Returns

`Promise`\<`unknown`\>
