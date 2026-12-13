[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / YangFieldSpec

# Interface: YangFieldSpec

Defined in: [forms/widget-spec.ts:38](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L38)

## Properties

### choice?

> `optional` **choice?**: `FormChoice`

Defined in: [forms/widget-spec.ts:67](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L67)

Choice only: the §7.9 metadata (cases, required, defaultCase).

***

### help?

> `optional` **help?**: `string`

Defined in: [forms/widget-spec.ts:45](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L45)

***

### inputmode?

> `optional` **inputmode?**: `"decimal"` \| `"numeric"`

Defined in: [forms/widget-spec.ts:60](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L60)

Field only (text): numeric for int64/uint64, decimal for decimal64.

***

### label

> **label**: `string`

Defined in: [forms/widget-spec.ts:44](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L44)

***

### max?

> `optional` **max?**: `number`

Defined in: [forms/widget-spec.ts:56](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L56)

***

### maxLength?

> `optional` **maxLength?**: `number`

Defined in: [forms/widget-spec.ts:65](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L65)

***

### min?

> `optional` **min?**: `number`

Defined in: [forms/widget-spec.ts:55](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L55)

Field only (number): effective min/max — intersection of every single-interval range layer, clamped to the builtin bounds. Omitted when any layer is multi-interval, unparsable or inverted.

***

### minLength?

> `optional` **minLength?**: `number`

Defined in: [forms/widget-spec.ts:64](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L64)

Field only (text, string): effective single-interval length intersection. Omitted when any layer is multi-interval, unparsable or a bound exceeds 2^53. Binary carries none — its length unit is octets, not characters.

***

### multiple?

> `optional` **multiple?**: `boolean`

Defined in: [forms/widget-spec.ts:49](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L49)

Field only: a leaf-list (one value per instance; the host mounts one balise per entry).

***

### offersNone?

> `optional` **offersNone?**: `boolean`

Defined in: [forms/widget-spec.ts:69](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L69)

Choice only: a non-required choice offers an explicit "none" (deselect); a required one does not.

***

### options?

> `optional` **options?**: readonly `FormOption`[]

Defined in: [forms/widget-spec.ts:53](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L53)

Field only: enum/bit options (radio-group / select / checkbox-group), bits ordered by RFC 6991 position.

***

### path

> **path**: `string`

Defined in: [forms/widget-spec.ts:40](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L40)

The addressed path — a FormField.path or a FormModel.choices[].path.

***

### pattern?

> `optional` **pattern?**: `string`

Defined in: [forms/widget-spec.ts:62](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L62)

Field only (text): the TRANSLATED JS regex — set only with exactly one non-inverted, translatable pattern. The authoritative check stays `validateFormValue`.

***

### readOnly

> **readOnly**: `boolean`

Defined in: [forms/widget-spec.ts:47](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L47)

***

### reason?

> `optional` **reason?**: `string`

Defined in: [forms/widget-spec.ts:71](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L71)

Unsupported only: why the spec cannot render.

***

### required

> **required**: `boolean`

Defined in: [forms/widget-spec.ts:46](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L46)

***

### step?

> `optional` **step?**: `number`

Defined in: [forms/widget-spec.ts:58](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L58)

Field only (number): always 1.

***

### target

> **target**: `"choice"` \| `"field"`

Defined in: [forms/widget-spec.ts:42](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L42)

"field" = a leaf/leaf-list; "choice" = a choice registry entry.

***

### widget

> **widget**: [`YangWidget`](../type-aliases/YangWidget.md)

Defined in: [forms/widget-spec.ts:43](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L43)

***

### yangType?

> `optional` **yangType?**: `string`

Defined in: [forms/widget-spec.ts:51](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/forms/widget-spec.ts#L51)

Field only: the resolved YANG type.
