[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / DiscoverRestconfRootOptions

# Interface: DiscoverRestconfRootOptions

Defined in: [restconf/root-discovery.ts:16](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/root-discovery.ts#L16)

10.2.2 — RESTCONF root discovery (RFC 8040 §3.1). When first connecting,
a client determines where the RESTCONF API lives by GET-ing
`/.well-known/host-meta` (Accept: application/xrd+xml) and taking the
`<Link rel='restconf'>` href out of the XRD. Exactly one such link is
mandated; zero or an unreadable document fall back to `/restconf`, while
duplicates and cross-origin hrefs are server violations and surface as
errors instead of being guessed at.

CORS caveat: in a browser the host-meta fetch is cross-origin whenever the
page and the server differ, so it is blocked unless the server sends
permissive CORS headers — discovery then falls back to `/restconf`, which
is why hosts behind a custom root should set the root explicitly.

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [restconf/root-discovery.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/root-discovery.ts#L18)

Origin of the server, e.g. `https://host`.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/root-discovery.ts:20](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/root-discovery.ts#L20)

Fetch implementation; required when `globalThis.fetch` is absent.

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

### parseXml?

> `optional` **parseXml?**: (`text`) => `Document`

Defined in: [restconf/root-discovery.ts:22](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/root-discovery.ts#L22)

XRD parser; defaults to the browser `DOMParser`. Required off-browser.

#### Parameters

##### text

`string`

#### Returns

`Document`
