[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / UseRestconfNotificationsOptions

# Interface: UseRestconfNotificationsOptions

Defined in: [react/notifications.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/notifications.ts#L18)

## Extends

- `Omit`\<`RestconfNotificationStreamOptions`, `"onNotification"` \| `"onStateChange"` \| `"signal"`\>

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [restconf/notifications.ts:45](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L45)

Origin of the server, e.g. `https://host`.

#### Inherited from

`Omit.baseUrl`

***

### bufferSize?

> `optional` **bufferSize?**: `number`

Defined in: [react/notifications.ts:23](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/notifications.ts#L23)

How many recent notifications to keep; default 50. Display concern — never re-opens the stream.

***

### createEventSource?

> `optional` **createEventSource?**: (`url`) => `EventSource`

Defined in: [restconf/notifications.ts:55](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L55)

EventSource factory; defaults to the browser global when present.

#### Parameters

##### url

`string`

#### Returns

`EventSource`

#### Inherited from

`Omit.createEventSource`

***

### encoding?

> `optional` **encoding?**: `"json"` \| `"xml"`

Defined in: [restconf/notifications.ts:53](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L53)

Requested encoding of the stream access entry; default `json`.

#### Inherited from

`Omit.encoding`

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/notifications.ts:49](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L49)

Fetch implementation used for the stream discovery; falls back to `globalThis.fetch` at call time.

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

#### Inherited from

`Omit.fetchImpl`

***

### query?

> `optional` **query?**: [`RestconfStreamQuery`](../../index/interfaces/RestconfStreamQuery.md)

Defined in: [restconf/notifications.ts:65](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L65)

Appended to the discovered stream location; validated synchronously.

#### Inherited from

`Omit.query`

***

### reconnect?

> `optional` **reconnect?**: `RestconfReconnectOptions`

Defined in: [restconf/notifications.ts:63](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L63)

Reconnect pacing (capped exponential).

#### Inherited from

`Omit.reconnect`

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/notifications.ts:47](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L47)

RESTCONF root appended to the origin for discovery; default `/restconf`.

#### Inherited from

`Omit.restconfRoot`

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [react/notifications.ts:25](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/notifications.ts#L25)

Host signal — aborting closes the stream.

***

### stream?

> `optional` **stream?**: `string`

Defined in: [restconf/notifications.ts:51](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L51)

Stream name from `ietf-restconf-monitoring`; default `NETCONF`.

#### Inherited from

`Omit.stream`

***

### withCredentials?

> `optional` **withCredentials?**: `boolean`

Defined in: [restconf/notifications.ts:67](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/notifications.ts#L67)

Forwarded to the default browser `EventSource` factory (cookie sessions); hosts providing `createEventSource` control it themselves.

#### Inherited from

`Omit.withCredentials`
