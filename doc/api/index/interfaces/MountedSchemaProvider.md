[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / MountedSchemaProvider

# Interface: MountedSchemaProvider

Defined in: [validation/validate-instance.ts:82](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L82)

## Methods

### resolveMountedSchema()

> **resolveMountedSchema**(`mountPoint`, `instance`): [`MountedSchemaResult`](MountedSchemaResult.md) \| `Promise`\<[`MountedSchemaResult`](MountedSchemaResult.md) \| `undefined`\> \| `undefined`

Defined in: [validation/validate-instance.ts:89](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/validation/validate-instance.ts#L89)

Resolve the mounted schema for a mount point. The `mountPoint` is the
compiled schema node carrying the `mount-point` statement; the `instance`
is the document being validated. Returns the mounted schema result, or
`undefined` when the mount point is void (§3.3).

#### Parameters

##### mountPoint

[`CompiledSchemaNode`](CompiledSchemaNode.md)

##### instance

`Document`

#### Returns

[`MountedSchemaResult`](MountedSchemaResult.md) \| `Promise`\<[`MountedSchemaResult`](MountedSchemaResult.md) \| `undefined`\> \| `undefined`
