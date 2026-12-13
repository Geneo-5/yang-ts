[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfDataRequest

# Interface: RestconfDataRequest

Defined in: [restconf/paths.ts:654](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L654)

## Properties

### body?

> `optional` **body?**: `Record`\<`string`, `unknown`\>

Defined in: [restconf/paths.ts:661](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L661)

***

### headers

> **headers**: `object`

Defined in: [restconf/paths.ts:657](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L657)

#### Accept

> **Accept**: `"application/yang-data+json"`

#### Content-Type?

> `optional` **Content-Type?**: `"application/yang-data+json"`

***

### listing?

> `optional` **listing?**: `object`

Defined in: [restconf/paths.ts:663](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L663)

Present on listing reads (10.4.9.4): marks the request as a listing read and names the query parameter it owns.

#### parameter

> **parameter**: `string`

***

### method

> **method**: `"POST"` \| `"GET"` \| `"HEAD"` \| `"PUT"` \| `"PATCH"` \| `"DELETE"`

Defined in: [restconf/paths.ts:655](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L655)

***

### path

> **path**: `string`

Defined in: [restconf/paths.ts:656](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L656)
