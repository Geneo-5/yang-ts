[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / FetchEventSourceMessage

# Interface: FetchEventSourceMessage

Defined in: [restconf/fetch-event-source.ts:16](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L16)

## Properties

### data

> **data**: `string`

Defined in: [restconf/fetch-event-source.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L18)

The accumulated `data` of one frame (lines joined with a newline).

***

### id?

> `optional` **id?**: `string`

Defined in: [restconf/fetch-event-source.ts:20](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L20)

The persistent `id` of the stream (the last one the server sent).
