[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / readMountedYangLibrary

# Function: readMountedYangLibrary()

> **readMountedYangLibrary**(`client`, `instancePath`, `options?`): `Promise`\<[`MountedYangLibrary`](../interfaces/MountedYangLibrary.md) \| `undefined`\>

Defined in: [restconf/mount-library.ts:102](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-library.ts#L102)

Read the YANG Library copied into one mount-point instance. Answers
`undefined` when the instance carries no library data (every probe 404s —
including a fixed `libraryResource`); any other failure propagates, so the
preparation step can map it to `unavailable` with the reason.

## Parameters

### client

[`RestconfClient`](../interfaces/RestconfClient.md)

### instancePath

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

### options?

[`ReadMountedYangLibraryOptions`](../interfaces/ReadMountedYangLibraryOptions.md) = `{}`

## Returns

`Promise`\<[`MountedYangLibrary`](../interfaces/MountedYangLibrary.md) \| `undefined`\>
