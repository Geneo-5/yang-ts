[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / formPathToYangPathSegments

# Function: formPathToYangPathSegments()

> **formPathToYangPathSegments**(`path`, `module`, `options?`): readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]

Defined in: [forms/restconf-body.ts:343](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/restconf-body.ts#L343)

Map a form path (`/top/items[*]/v`, the `FormField.path` shape) to
`YangPathSegment[]` for the RESTCONF request builders; every step is
module-qualified with the given module (form models are single-module).

## Parameters

### path

`string`

### module

`string`

### options?

`FormPathOptions` = `{}`

## Returns

readonly [`YangPathSegment`](../interfaces/YangPathSegment.md)[]
