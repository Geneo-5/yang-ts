[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / RestconfOperationOutcome

# Type Alias: RestconfOperationOutcome

> **RestconfOperationOutcome** = \{ `kind`: `"done"`; `output`: `Record`\<`string`, `unknown`\> \| `undefined`; `status`: `number`; \} \| \{ `kind`: `"cancelled"`; \} \| \{ `errorMessages`: readonly `string`[]; `errorTag`: `string` \| `undefined`; `errorType`: `string` \| `undefined`; `httpStatus`: `number` \| `undefined`; `kind`: `"failed"`; `message`: `string`; `name`: `string`; \}

Defined in: [react/operation.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/operation.ts#L38)
