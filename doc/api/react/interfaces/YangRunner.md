[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangRunner

# Interface: YangRunner

Defined in: [react/runner.ts:48](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L48)

One long-lived runner; reuse it across tasks.

## Methods

### cancelAll()

> **cancelAll**(): `void`

Defined in: [react/runner.ts:71](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L71)

Reject everything still pending (shutdown); the transport itself is left alone.

#### Returns

`void`

***

### candidates()

> **candidates**(`schema`, `instanceXml`, `path`): [`YangRunnerTask`](YangRunnerTask.md)\<`CandidateResult`\>

Defined in: [react/runner.ts:58](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L58)

#### Parameters

##### schema

[`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

##### instanceXml

`string`

##### path

`string`

#### Returns

[`YangRunnerTask`](YangRunnerTask.md)\<`CandidateResult`\>

***

### compile()

> **compile**(`sources`, `options?`): [`YangRunnerTask`](YangRunnerTask.md)\<[`YangCompileResult`](YangCompileResult.md)\>

Defined in: [react/runner.ts:49](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L49)

#### Parameters

##### sources

readonly `string`[]

##### options?

###### enabledFeatures?

readonly `string`[]

###### maxSchemaNodes?

`number`

#### Returns

[`YangRunnerTask`](YangRunnerTask.md)\<[`YangCompileResult`](YangCompileResult.md)\>

***

### formModel()

> **formModel**(`schema`): [`YangRunnerTask`](YangRunnerTask.md)\<`FormModel`\>

Defined in: [react/runner.ts:63](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L63)

#### Parameters

##### schema

[`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

#### Returns

[`YangRunnerTask`](YangRunnerTask.md)\<`FormModel`\>

***

### validate()

> **validate**(`schema`, `instanceXml`, `options?`): [`YangRunnerTask`](YangRunnerTask.md)\<[`InstanceValidationResult`](../../index/interfaces/InstanceValidationResult.md)\>

Defined in: [react/runner.ts:53](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L53)

#### Parameters

##### schema

[`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

##### instanceXml

`string`

##### options?

###### deadlineMs?

`number`

###### includeState?

`boolean`

#### Returns

[`YangRunnerTask`](YangRunnerTask.md)\<[`InstanceValidationResult`](../../index/interfaces/InstanceValidationResult.md)\>

***

### validateJson()

> **validateJson**(`schema`, `json`, `options?`): [`YangRunnerTask`](YangRunnerTask.md)\<[`InstanceValidationResult`](../../index/interfaces/InstanceValidationResult.md)\>

Defined in: [react/runner.ts:65](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/runner.ts#L65)

Validate an RFC 7951 JSON body: the task turns it into a document and validates it.

#### Parameters

##### schema

[`CompiledYangSchema`](../../index/interfaces/CompiledYangSchema.md)

##### json

`unknown`

##### options?

###### deadlineMs?

`number`

###### includeState?

`boolean`

#### Returns

[`YangRunnerTask`](YangRunnerTask.md)\<[`InstanceValidationResult`](../../index/interfaces/InstanceValidationResult.md)\>
