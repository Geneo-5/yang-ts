[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfQueryParameters

# Interface: RestconfQueryParameters

Defined in: [restconf/paths.ts:359](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L359)

RESTCONF query parameters (RFC 8040 §4.8), typed so a typo or a parameter on
the wrong method is refused client-side. Vendor parameters must carry an
`x-` prefix (RFC 8040 §4.8 recommends prefixing server extensions).

## Indexable

> \[`vendor`: `` `x-${string}` ``\]: `string` \| `number` \| `boolean`

## Properties

### content?

> `optional` **content?**: `"config"` \| `"nonconfig"` \| `"all"`

Defined in: [restconf/paths.ts:360](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L360)

***

### depth?

> `optional` **depth?**: `number` \| `"unbounded"`

Defined in: [restconf/paths.ts:361](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L361)

***

### fields?

> `optional` **fields?**: `string`

Defined in: [restconf/paths.ts:362](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L362)

***

### filter?

> `optional` **filter?**: `string`

Defined in: [restconf/paths.ts:363](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L363)

***

### insert?

> `optional` **insert?**: `"first"` \| `"last"` \| `"before"` \| `"after"`

Defined in: [restconf/paths.ts:364](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L364)

***

### point?

> `optional` **point?**: `string`

Defined in: [restconf/paths.ts:365](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L365)

***

### start-time?

> `optional` **start-time?**: `string`

Defined in: [restconf/paths.ts:366](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L366)

***

### stop-time?

> `optional` **stop-time?**: `string`

Defined in: [restconf/paths.ts:367](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L367)

***

### with-defaults?

> `optional` **with-defaults?**: `"report-all"` \| `"report-all-tagged"` \| `"trim"` \| `"explicit"`

Defined in: [restconf/paths.ts:368](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L368)

***

### with-origin?

> `optional` **with-origin?**: `boolean`

Defined in: [restconf/paths.ts:369](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L369)
