[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / WatchYangLibraryTrigger

# Interface: WatchYangLibraryTrigger

Defined in: [restconf/library-watch.ts:193](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L193)

Opt-in notification trigger: subscribe through `createRestconfNotificationStream`
to the NETCONF stream and re-read the id at once when a library notification
arrives. The payload is never trusted — every matching notification triggers a
fresh read and the usual compare runs. Discovery failure degrades to plain
polling silently; `false` disables the trigger explicitly.

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [restconf/library-watch.ts:195](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L195)

Origin of the server, e.g. `https://host`.

***

### createEventSource?

> `optional` **createEventSource?**: (`url`) => `EventSource`

Defined in: [restconf/library-watch.ts:201](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L201)

EventSource factory; defaults to the browser global when present.

#### Parameters

##### url

`string`

#### Returns

`EventSource`

***

### encoding?

> `optional` **encoding?**: `"json"` \| `"xml"`

Defined in: [restconf/library-watch.ts:203](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L203)

Requested encoding of the stream access entry; default `json`.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/library-watch.ts:199](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L199)

Fetch implementation used for stream discovery; falls back to `globalThis.fetch` at call time.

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

### notifications?

> `optional` **notifications?**: readonly `string`[]

Defined in: [restconf/library-watch.ts:205](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L205)

Bare notification names to react to; default both library notifications.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/library-watch.ts:197](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L197)

RESTCONF root appended to the origin for discovery; default `/restconf`.
