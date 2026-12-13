[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / ValidatedGetBodyState

# Interface: ValidatedGetBodyState

Defined in: [react/validated-body.ts:42](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L42)

## Properties

### error

> **error**: `string` \| `undefined`

Defined in: [react/validated-body.ts:48](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L48)

Failure as text (missing parser, adapter locator, runner error); undefined while healthy.

***

### result

> **result**: [`InstanceValidationResult`](../../index/interfaces/InstanceValidationResult.md) \| `undefined`

Defined in: [react/validated-body.ts:46](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L46)

The validation verdict; undefined while idle/running/cancelled and on error.

***

### status

> **status**: `"cancelled"` \| `"error"` \| `"done"` \| `"idle"` \| `"running"`

Defined in: [react/validated-body.ts:44](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/validated-body.ts#L44)

idle (no body) → running → done (verdict rides in `result`) | error | cancelled.
