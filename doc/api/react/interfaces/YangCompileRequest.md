[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [react](../README.md) / YangCompileRequest

# Interface: YangCompileRequest

Defined in: [react/worker-protocol.ts:5](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L5)

Compile raw module/submodule sources into one compiled schema.

## Properties

### enabledFeatures?

> `optional` **enabledFeatures?**: readonly `string`[]

Defined in: [react/worker-protocol.ts:11](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L11)

Compiler options minus anything non-cloneable (budget kept; loaders cannot cross the boundary).

***

### id

> **id**: `number`

Defined in: [react/worker-protocol.ts:7](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L7)

***

### kind

> **kind**: `"compile"`

Defined in: [react/worker-protocol.ts:6](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L6)

***

### maxSchemaNodes?

> `optional` **maxSchemaNodes?**: `number`

Defined in: [react/worker-protocol.ts:12](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L12)

***

### sources

> **sources**: readonly `string`[]

Defined in: [react/worker-protocol.ts:9](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/react/worker-protocol.ts#L9)

Complete source texts; the worker parses each and resolves the closure (no loader: pass everything inline).
