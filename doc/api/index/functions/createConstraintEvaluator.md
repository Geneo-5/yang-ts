[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / createConstraintEvaluator

# Function: createConstraintEvaluator()

> **createConstraintEvaluator**(`schema`, `options?`): [`ConstraintEvaluator`](../interfaces/ConstraintEvaluator.md)

Defined in: [xpath/evaluate-constraints.ts:43](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L43)

Evaluate compiled `must`/`when` constraints against instance data (typically
a tree built with `buildAccessibleTree`). Expressions compile per declaring
module prefix map and evaluate with the RFC 7950 function library; failures
surface as `indeterminate`, never as silently satisfied constraints.

## Parameters

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### options?

#### instanceIdentifierStore?

`Document`

#### virtualRoot?

`Element`

## Returns

[`ConstraintEvaluator`](../interfaces/ConstraintEvaluator.md)
