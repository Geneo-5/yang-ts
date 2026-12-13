[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / useOptimisticEdit

# Function: useOptimisticEdit()

> **useOptimisticEdit**(`options`): `object`

Defined in: [react/optimistic.ts:488](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L488)

## Parameters

### options

[`OptimisticEditOptions`](../interfaces/OptimisticEditOptions.md)

## Returns

`object`

### outcome

> **outcome**: [`OptimisticEditOutcome`](../type-aliases/OptimisticEditOutcome.md) \| `undefined`

### status

> **status**: `"blocked"` \| `"done"` \| `"idle"` \| `"failed"` \| `"sending"`

### submit

> **submit**: (`values`, `submitOptions`) => `Promise`\<[`OptimisticEditOutcome`](../type-aliases/OptimisticEditOutcome.md)\>

#### Parameters

##### values

`FormValues`

##### submitOptions?

[`OptimisticSubmitOptions`](../interfaces/OptimisticSubmitOptions.md) = `{}`

#### Returns

`Promise`\<[`OptimisticEditOutcome`](../type-aliases/OptimisticEditOutcome.md)\>
