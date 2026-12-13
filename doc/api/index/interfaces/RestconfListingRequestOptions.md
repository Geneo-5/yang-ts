[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfListingRequestOptions

# Interface: RestconfListingRequestOptions

Defined in: [restconf/paths.ts:810](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L810)

## Properties

### content?

> `optional` **content?**: `"config"` \| `"nonconfig"` \| `"all"`

Defined in: [restconf/paths.ts:812](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L812)

***

### query?

> `optional` **query?**: [`RestconfQueryParameters`](RestconfQueryParameters.md)

Defined in: [restconf/paths.ts:814](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L814)

Host query parameters (depth rides here — the hook does not rely on it). `fields` is refused: the listing read owns it.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/paths.ts:811](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/paths.ts#L811)
