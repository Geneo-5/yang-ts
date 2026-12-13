[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / ConstraintEvaluation

# Interface: ConstraintEvaluation

Defined in: [xpath/evaluate-constraints.ts:18](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L18)

## Properties

### expression

> **expression**: `string`

Defined in: [xpath/evaluate-constraints.ts:20](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L20)

***

### kind

> **kind**: `"when"` \| `"must"`

Defined in: [xpath/evaluate-constraints.ts:19](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L19)

***

### pending?

> `optional` **pending?**: `object`

Defined in: [xpath/evaluate-constraints.ts:24](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L24)

RFC 8528 §4 (decision (c)): the expression steps into a mount point — pending.schema-mount-boundary.

#### code

> **code**: `"pending.schema-mount-boundary"`

#### message

> **message**: `string`

***

### source

> **source**: [`YangStatement`](YangStatement.md)

Defined in: [xpath/evaluate-constraints.ts:22](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L22)

***

### status

> **status**: `ConstraintStatus`

Defined in: [xpath/evaluate-constraints.ts:21](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L21)
