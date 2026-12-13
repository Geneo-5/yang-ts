[**yang-browser-engine API**](../../README.md)

***

[yang-browser-engine API](../../README.md) / [index](../README.md) / discoverMountPointInstances

# Function: discoverMountPointInstances()

> **discoverMountPointInstances**(`schema`, `document`): [`DiscoveredMountInstance`](../interfaces/DiscoveredMountInstance.md)[]

Defined in: [restconf/mount-instances.ts:129](https://github.com/Geneo-5/yang-ts/blob/2d8bdb72df26e91f391928229dad8d186036d912/src/restconf/mount-instances.ts#L129)

Walk the document in parallel with the schema and collect every mount-point
instance. The document element may BE the root (single-root datastores) or a
transport wrapper carrying root-shaped children — the wrapper is excluded
from the path either way. Choice/case nodes carry no XML element: their
members are matched directly, exactly like the jail's subtree stripper.

`segments` is `undefined` once an ancestor's keys could not be read: every
descendant is still discovered, but its path stays undefined with the
ancestor's reason — never a guessed one.

## Parameters

### schema

[`CompiledYangSchema`](../interfaces/CompiledYangSchema.md)

### document

`Document`

## Returns

[`DiscoveredMountInstance`](../interfaces/DiscoveredMountInstance.md)[]
