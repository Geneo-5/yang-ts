[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / FetchEventSourceOptions

# Interface: FetchEventSourceOptions

Defined in: [restconf/fetch-event-source.ts:23](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L23)

## Properties

### credentials?

> `optional` **credentials?**: `RequestCredentials`

Defined in: [restconf/fetch-event-source.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L29)

Cookie/session credentials forwarded to fetch (e.g. `include`).

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/fetch-event-source.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L33)

Fetch implementation; falls back to `globalThis.fetch` at call time.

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

### headers?

> `optional` **headers?**: [`RestconfHeaderSource`](../type-aliases/RestconfHeaderSource.md)

Defined in: [restconf/fetch-event-source.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L27)

Extra headers: static record or a per-connection provider (same source as `createRestconfClient`).

***

### reconnect?

> `optional` **reconnect?**: `RestconfReconnectOptions`

Defined in: [restconf/fetch-event-source.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L35)

Reconnect pacing (capped exponential, same shape as the stream wrapper).

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/fetch-event-source.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L31)

Base cancellation signal; aborting stops the subscription.

***

### url

> **url**: `string`

Defined in: [restconf/fetch-event-source.ts:25](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/fetch-event-source.ts#L25)

Stream URL (absolute).
