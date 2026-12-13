[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfSubscriptionOptions

# Interface: RestconfSubscriptionOptions

Defined in: [restconf/subscriptions.ts:433](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L433)

## Properties

### client

> **client**: [`RestconfClient`](RestconfClient.md)

Defined in: [restconf/subscriptions.ts:435](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L435)

Client used for establish-subscription and delete-subscription.

***

### credentials?

> `optional` **credentials?**: `RequestCredentials`

Defined in: [restconf/subscriptions.ts:451](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L451)

Cookie/session credentials forwarded to the subscription GET.

***

### encoding?

> `optional` **encoding?**: `string`

Defined in: [restconf/subscriptions.ts:445](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L445)

Requested encoding identityref; absent = the RPC's own encoding.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/subscriptions.ts:453](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L453)

Fetch implementation for the subscription GET; falls back to `globalThis.fetch`.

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

> `optional` **filter?**: [`EstablishSubscriptionFilter`](../type-aliases/EstablishSubscriptionFilter.md)

Defined in: [restconf/subscriptions.ts:439](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L439)

Filter applied to the stream; absent = no filter.

***

### headers?

> `optional` **headers?**: [`RestconfHeaderSource`](../type-aliases/RestconfHeaderSource.md)

Defined in: [restconf/subscriptions.ts:449](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L449)

Extra headers for the subscription GET: static record or per-connection provider.

***

### onError?

> `optional` **onError?**: (`error`) => `void`

Defined in: [restconf/subscriptions.ts:463](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L463)

Errors surfaced here: establish failures, 409 conflicts, delete failures (except an idempotent no-such-subscription).

#### Parameters

##### error

`unknown`

#### Returns

`void`

***

### onNotification?

> `optional` **onNotification?**: (`notification`) => `void`

Defined in: [restconf/subscriptions.ts:455](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L455)

One callback per SSE frame; the payload stays the raw `data` text.

#### Parameters

##### notification

###### data

`string`

#### Returns

`void`

***

### onStateChange?

> `optional` **onStateChange?**: (`state`) => `void`

Defined in: [restconf/subscriptions.ts:461](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L461)

Lifecycle states: connecting → open, reconnecting between lost sessions, closed once.

#### Parameters

##### state

[`RestconfSubscriptionState`](../type-aliases/RestconfSubscriptionState.md)

#### Returns

`void`

***

### onStateChangeNotification?

> `optional` **onStateChangeNotification?**: (`notification`) => `void`

Defined in: [restconf/subscriptions.ts:457](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L457)

Application state-change notifications (RFC 8639 §2.7) surfaced separately from raw event records; never delivered via `onNotification`.

#### Parameters

##### notification

[`SubscriptionStateChangeNotification`](SubscriptionStateChangeNotification.md)

#### Returns

`void`

***

### reconnect?

> `optional` **reconnect?**: `object`

Defined in: [restconf/subscriptions.ts:467](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L467)

Reconnect pacing (capped exponential) for lost sessions.

#### delayMs?

> `optional` **delayMs?**: `number`

#### maxDelayMs?

> `optional` **maxDelayMs?**: `number`

***

### replayStartTime?

> `optional` **replayStartTime?**: `string`

Defined in: [restconf/subscriptions.ts:441](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L441)

Replay request: event records at or after this time.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/subscriptions.ts:447](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L447)

RESTCONF root for the RPCs; default `/restconf`.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/subscriptions.ts:465](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L465)

Aborting runs the full cleanup (GET abort + delete-subscription).

***

### stopTime?

> `optional` **stopTime?**: `string`

Defined in: [restconf/subscriptions.ts:443](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L443)

Time after which notification messages must not be sent.

***

### stream

> **stream**: `string`

Defined in: [restconf/subscriptions.ts:437](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/subscriptions.ts#L437)

Event stream to subscribe against.
