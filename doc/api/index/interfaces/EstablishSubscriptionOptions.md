[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / EstablishSubscriptionOptions

# Interface: EstablishSubscriptionOptions

Defined in: [restconf/subscriptions.ts:148](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L148)

## Properties

### encoding?

> `optional` **encoding?**: `string`

Defined in: [restconf/subscriptions.ts:158](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L158)

Requested encoding identityref (e.g. `encode-json`); absent = the RPC's own encoding.

***

### filter?

> `optional` **filter?**: [`EstablishSubscriptionFilter`](../type-aliases/EstablishSubscriptionFilter.md)

Defined in: [restconf/subscriptions.ts:152](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L152)

Filter applied to the stream; absent = no filter.

***

### replayStartTime?

> `optional` **replayStartTime?**: `string`

Defined in: [restconf/subscriptions.ts:154](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L154)

Replay request: event records at or after this time (must be in the past).

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/subscriptions.ts:160](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L160)

RESTCONF root appended to the client's origin; default `/restconf`.

***

### stopTime?

> `optional` **stopTime?**: `string`

Defined in: [restconf/subscriptions.ts:156](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L156)

Time after which notification messages must not be sent.

***

### stream

> **stream**: `string`

Defined in: [restconf/subscriptions.ts:150](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L150)

Event stream to subscribe against (leafref to `/sn:streams/sn:stream/sn:name`).
