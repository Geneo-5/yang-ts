[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangWorkerSchemaPayload

# Interface: YangWorkerSchemaPayload

Defined in: [react/worker-protocol.ts:28](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L28)

## Properties

### deadlineMs?

> `optional` **deadlineMs?**: `number`

Defined in: [react/worker-protocol.ts:39](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L39)

***

### id

> **id**: `number`

Defined in: [react/worker-protocol.ts:29](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L29)

***

### includeState?

> `optional` **includeState?**: `boolean`

Defined in: [react/worker-protocol.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L38)

validateDataTree options (plain subset: includeState, deadlineMs).

***

### instance?

> `optional` **instance?**: `string`

Defined in: [react/worker-protocol.ts:34](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L34)

Instance XML text — parsed inside the task handler with the host's parser.

***

### kind

> **kind**: `"validate"` \| `"candidates"` \| `"form-model"`

Defined in: [react/worker-protocol.ts:30](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L30)

***

### path?

> `optional` **path?**: `string`

Defined in: [react/worker-protocol.ts:36](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L36)

Candidate path (schema-node path, e.g. `/interfaces/interface/speed`).

***

### schema

> **schema**: `unknown`

Defined in: [react/worker-protocol.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L32)

The compiled schema is plain data and clones natively through postMessage.
