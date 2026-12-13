[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / watchYangLibrary

# Function: watchYangLibrary()

> **watchYangLibrary**(`client`, `options`): () => `void`

Defined in: [restconf/library-watch.ts:209](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L209)

Start polling; returns a stop function (also bound to `signal`).

## Parameters

### client

[`RestconfClient`](../interfaces/RestconfClient.md)

### options

[`WatchYangLibraryOptions`](../interfaces/WatchYangLibraryOptions.md)

## Returns

() => `void`
