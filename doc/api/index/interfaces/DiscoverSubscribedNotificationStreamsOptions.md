[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / DiscoverSubscribedNotificationStreamsOptions

# Interface: DiscoverSubscribedNotificationStreamsOptions

Defined in: [restconf/subscriptions.ts:24](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L24)

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [restconf/subscriptions.ts:26](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L26)

Server origin, e.g. `https://host`.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/subscriptions.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L30)

Fetch implementation; defaults to `globalThis.fetch` at call time.

#### Call Signature

> (`input`, `init?`): `Promise`\<`Response`\>

[MDN Reference](https://developer.mozilla.org/docs/Web/API/Window/fetch)

##### Parameters

###### input

`URL` \| `RequestInfo`

###### init?

`RequestInit`

##### Returns

`Promise`\<`Response`\>

#### Call Signature

> (`input`, `init?`): `Promise`\<`Response`\>

[MDN Reference](https://developer.mozilla.org/docs/Web/API/Window/fetch)

##### Parameters

###### input

`string` \| `URL` \| `Request`

###### init?

`RequestInit`

##### Returns

`Promise`\<`Response`\>

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/subscriptions.ts:28](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L28)

RESTCONF root appended to the origin; default `/restconf`.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/subscriptions.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L32)

Abort signal forwarded to the discovery request.
