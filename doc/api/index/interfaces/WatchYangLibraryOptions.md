[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / WatchYangLibraryOptions

# Interface: WatchYangLibraryOptions

Defined in: [restconf/library-watch.ts:163](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L163)

## Properties

### initialId?

> `optional` **initialId?**: `string`

Defined in: [restconf/library-watch.ts:171](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L171)

Id the host saw when it compiled; without it the first poll establishes the baseline silently.

***

### intervalMs?

> `optional` **intervalMs?**: `number`

Defined in: [restconf/library-watch.ts:165](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L165)

Poll interval; default 60 000, clamped to at least 1 000.

***

### libraryResource?

> `optional` **libraryResource?**: `string`

Defined in: [restconf/library-watch.ts:167](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L167)

`'auto'` (default) detects the flavour first; an explicit flavour skips detection.

***

### onChange

> **onChange**: (`change`) => `void`

Defined in: [restconf/library-watch.ts:173](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L173)

Fires only on a later difference; `flavour` is the flavour of the new read.

#### Parameters

##### change

###### current

`string`

###### flavour

[`LibraryFlavour`](../type-aliases/LibraryFlavour.md)

###### previous

`string`

#### Returns

`void`

***

### onError?

> `optional` **onError?**: (`error`) => `void`

Defined in: [restconf/library-watch.ts:179](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L179)

Failed polls land here; the baseline is kept and no change is reported.

#### Parameters

##### error

`unknown`

#### Returns

`void`

***

### restconfRoot?

> `optional` **restconfRoot?**: `string`

Defined in: [restconf/library-watch.ts:169](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L169)

RESTCONF root; default `/restconf`.

***

### signal?

> `optional` **signal?**: `AbortSignal`

Defined in: [restconf/library-watch.ts:181](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L181)

Abort to stop polling.

***

### trigger?

> `optional` **trigger?**: `false` \| [`WatchYangLibraryTrigger`](WatchYangLibraryTrigger.md)

Defined in: [restconf/library-watch.ts:183](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/library-watch.ts#L183)

Notification trigger; absent or `false` keeps plain polling, an object opts in.
