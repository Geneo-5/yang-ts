[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / ConstraintEvaluator

# Interface: ConstraintEvaluator

Defined in: [xpath/evaluate-constraints.ts:32](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L32)

RFC 7950 section 7.5.3: `must` context node is the data node itself;
section 7.21.5: `when` context node is the conditional data node itself
(augment whens were already attached at their target by the compiler).

## Methods

### evaluateNode()

> **evaluateNode**(`element`): [`ConstraintEvaluation`](ConstraintEvaluation.md)[]

Defined in: [xpath/evaluate-constraints.ts:34](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/xpath/evaluate-constraints.ts#L34)

Evaluate every must/when recorded on the element's compiled schema node.

#### Parameters

##### element

`Element`

#### Returns

[`ConstraintEvaluation`](ConstraintEvaluation.md)[]
