[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / UseRestconfSubscriptionOptions

# Interface: UseRestconfSubscriptionOptions

Defined in: [react/subscription.ts:25](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L25)

## Properties

### bufferSize?

> `optional` **bufferSize?**: `number`

Defined in: [react/subscription.ts:47](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L47)

How many recent notifications and state-change notifications to keep; default 50. Display concern — never re-opens the subscription.

***

### client

> **client**: [`RestconfClient`](../../index/interfaces/RestconfClient.md)

Defined in: [react/subscription.ts:27](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L27)

Client used for establish-subscription and delete-subscription (identity — keep stable).

***

### credentials?

> `optional` **credentials?**: `RequestCredentials`

Defined in: [react/subscription.ts:43](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L43)

Cookie/session credentials forwarded to the subscription GET.

***

### encoding?

> `optional` **encoding?**: `string`

Defined in: [react/subscription.ts:37](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L37)

Requested encoding identityref; absent = the RPC's own encoding.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [react/subscription.ts:45](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L45)

Fetch implementation for the subscription GET; falls back to globalThis.fetch.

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

### filter?

> `optional` **filter?**: [`EstablishSubscriptionFilter`](../../index/type-aliases/EstablishSubscriptionFilter.md)

Defined in: [react/subscription.ts:31](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L31)

Filter applied to the stream; absent = no filter.

***

### headers?

> `optional` **headers?**: [`RestconfHeaderSource`](../../index/type-aliases/RestconfHeaderSource.md)

Defined in: [react/subscription.ts:41](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L41)

Extra headers for the subscription GET: static record or per-connection provider.

***

### reconnect?

> `optional` **reconnect?**: `object`

Defined in: [react/subscription.ts:49](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L49)

Reconnect pacing (capped exponential) for lost sessions.

#### delayMs?

> `optional` **delayMs?**: `number`

#### maxDelayMs?

> `optional` **maxDelayMs?**: `number`

***

### replayStartTime?

> `optional` **replayStartTime?**: `string`

Defined in: [react/subscription.ts:33](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L33)

Replay request: event records at or after this time.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [react/subscription.ts:39](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L39)

RESTCONF root for the RPCs; default `/restconf`.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [react/subscription.ts:51](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L51)

Host signal — aborting runs the full cleanup (GET abort + delete-subscription).

***

### stopTime?

> `optional` **stopTime?**: `string`

Defined in: [react/subscription.ts:35](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L35)

Time after which notification messages must not be sent.

***

### stream

> **stream**: `string`

Defined in: [react/subscription.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/subscription.ts#L29)

Event stream to subscribe against.
