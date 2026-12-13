[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / RestconfLoaderOptions

# Interface: RestconfLoaderOptions

Defined in: [restconf/library-loader.ts:314](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L314)

## Properties

### baseUrl

> **baseUrl**: `string`

Defined in: [restconf/library-loader.ts:320](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L320)

Server origin, e.g. `https://host`. A value that already ends with the
RESTCONF root keeps working until the next major (one-time deprecation
note): it is treated as origin + root.

***

### fetchImpl?

> `optional` **fetchImpl?**: \{(`input`, `init?`): `Promise`\<`Response`\>; (`input`, `init?`): `Promise`\<`Response`\>; \}

Defined in: [restconf/library-loader.ts:324](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L324)

Fetch implementation; defaults to globalThis.fetch when available.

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

### getSchema?

> `optional` **getSchema?**: `boolean`

Defined in: [restconf/library-loader.ts:365](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L365)

Opt in to the RFC 6022 `get-schema` fallback (after `schemaUrlTemplate`,
before the `yang?module=` probe): POST
`{root}/operations/ietf-netconf-monitoring:get-schema` with `identifier`,
`version` and `format: "yang"` and read the schema text from the anyxml
`data` output. Requires the library to list `ietf-netconf-monitoring` as
implemented (conformance other than `import`); detection comes from the
library, never from a flag alone. A 404/405/501 or an unreadable output
makes the source unavailable — the module is not loaded and the diagnostic
names get-schema — never an exception.

***

### libraryPayload?

> `optional` **libraryPayload?**: `unknown`

Defined in: [restconf/library-loader.ts:367](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L367)

Supply the library payload directly, e.g. pre-fetched or embedded.

***

### libraryResource?

> `optional` **libraryResource?**: `string`

Defined in: [restconf/library-loader.ts:336](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L336)

Datastore resource path of the YANG Library payload; defaults to
`ietf-yang-library:modules-state`, requested under the RFC 8040 `/data/`
subtree. A pre-qualified path (`data/…`, `operations/…`) or an absolute
URL is used unchanged. Pass `ietf-yang-library:yang-library` for servers
exposing the RFC 8525 datastore only. Pass `'auto'` to detect the flavour
first: read `{root}/yang-library-version` (RFC 8040 §3.3.3) and choose
`yang-library` (revision >= 2019-01-04, RFC 8525) or `modules-state`
(anything older, RFC 7895); a 404 falls back to `modules-state`, other
detection failures throw.

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/library-loader.ts:322](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L322)

RESTCONF root appended to the origin; default `/restconf`.

***

### schemaSource?

> `optional` **schemaSource?**: (`module`) => `string` \| `Promise`\<`string` \| `undefined`\> \| `undefined`

Defined in: [restconf/library-loader.ts:343](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L343)

Host-owned schema source, consulted after the server-advertised
`location`/`schema` and before the `yang?module=` probe. Return the YANG
text, or `undefined` to fall through. A throw surfaces as a module-set
diagnostic, never a crash. The host owns authentication and caching.

#### Parameters

##### module

###### name

`string`

###### namespace?

`string`

###### revision?

`string`

#### Returns

`string` \| `Promise`\<`string` \| `undefined`\> \| `undefined`

***

### schemaUrlTemplate?

> `optional` **schemaUrlTemplate?**: (`module`) => `string`

Defined in: [restconf/library-loader.ts:349](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L349)

Schema source template used when an entry carries no `location` URL.

#### Parameters

##### module

###### name

`string`

###### namespace?

`string`

###### revision?

`string`

#### Returns

`string`

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/library-loader.ts:369](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-loader.ts#L369)

Abort signal forwarded to every schema/library request.
