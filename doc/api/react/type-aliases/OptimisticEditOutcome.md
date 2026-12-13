[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / OptimisticEditOutcome

# Type Alias: OptimisticEditOutcome

> **OptimisticEditOutcome** = \{ `kind`: `"blocked"`; `reason`: `"invalid"` \| `"on-indeterminate"` \| `"empty-body"`; `verdict`: [`OptimisticLocalVerdict`](../interfaces/OptimisticLocalVerdict.md); \} \| \{ `etag`: `string` \| `undefined`; `kind`: `"done"`; `location?`: readonly [`YangPathSegment`](../../index/interfaces/YangPathSegment.md)[]; `status`: `number`; `verdict`: [`OptimisticLocalVerdict`](../interfaces/OptimisticLocalVerdict.md); \} \| \{ `kind`: `"cancelled"`; \} \| \{ `kind`: `"failed"`; `server`: [`OptimisticServerFailure`](../interfaces/OptimisticServerFailure.md); `verdict`: [`OptimisticLocalVerdict`](../interfaces/OptimisticLocalVerdict.md); \}

Defined in: [react/optimistic.ts:164](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/optimistic.ts#L164)

Outcome of one submit — plain data throughout (§211's reconcile shape).
