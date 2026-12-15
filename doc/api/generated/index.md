# Core API — `yang-ts`

The published public API: exactly the surface documented in README.md and exercised by `tests/public-api.test.ts` and `tests/bundle-smoke.test.ts`. Internal helpers stay reachable through `./internal.ts` only.

_Reference page generated from the commented sources by `scripts/build-api-docs.mjs` (via `npm run docs:generated`). Narratives: [index.md](../index.md). Contract report: see `doc/api/`._

## Interfaces

### AccessibleTree

`@public` · Interface

```ts
export interface AccessibleTree
```

An RFC 7950 section 6.4.1 accessible tree: the synthetic document plus its context node, ready for `must`/`when` evaluation.

| Member | Type | Description |
| --- | --- | --- |
| `contextNode` | Node | RFC 7950 section 6.4.1 context node for the requested context: the datastore document for datastore contexts, the operation/notification node otherwise. |
| `document` | Document | Synthetic accessible-tree document. |

### AccessibleTreeOptions

`@public` · Interface

```ts
export interface AccessibleTreeOptions
```

Options for `buildAccessibleTree`: the RFC 7950 section 6.4.1 context to build, plus the operation or notification name for non-datastore contexts.

| Member | Type | Description |
| --- | --- | --- |
| `context` | AccessibleTreeContext | Datastore or operation/notification context to build the tree for. |
| `operation?` | string | Operation or notification name for non-datastore contexts, optionally `module:name`. |

### CandidateEvaluation

`@public` · Interface

```ts
export interface CandidateEvaluation
```

The verdict for a single candidate value, with every reason attached.

| Member | Type | Description |
| --- | --- | --- |
| `reasons` | CandidateReason[] | Machine-readable reasons attached to a verdict that is not cleanly allowed. |
| `status` | CandidateStatus | allowed / blocked / indeterminate. |
| `value` | string | The candidate value itself. |

### CandidateOptions

`@public` · Interface

```ts
export interface CandidateOptions
```

Options for `evaluateCandidates`: bits base selection, cooperative cancellation and a wall-clock budget.

| Member | Type | Description |
| --- | --- | --- |
| `bitsSelection?` | readonly string[] | Base selection for `bits` domains: each candidate bit is toggled into this selection before the constraints are evaluated against the resulting value. |
| `deadlineMs?` | number | Wall-clock budget over the whole evaluation; exceeded, every remaining candidate turns indeterminate. |
| `signal?` | AbortSignal | Cooperative cancellation: an aborted signal leaves every candidate `indeterminate` with a `constraint-indeterminate` reason instead of evaluating constraints on a stopped consumer's behalf. |

### CandidateReason

`@public` · Interface

```ts
export interface CandidateReason
```

One machine-readable reason a candidate is not cleanly allowed (must/when unmet, or constraint unevaluable).

| Member | Type | Description |
| --- | --- | --- |
| `code` | "must-unmet" \| "when-unmet" \| "constraint-indeterminate" | Machine-readable reason code (must-unmet / when-unmet / constraint-indeterminate). |
| `message` | string | Human-readable reason message. |
| `source` | YangStatement | The must/when statement that produced this reason. |

### CandidateResult

`@public` · Interface

```ts
export interface CandidateResult
```

The outcome for one schema node: its bare path, domain and evaluated candidates.

| Member | Type | Description |
| --- | --- | --- |
| `candidates` | CandidateEvaluation[] | Per-candidate evaluations in domain order. |
| `domain` | CandidateDomain | Finite domain kind (enum / bits / boolean / none). |
| `path` | string | Bare schema path of the evaluated node. |

### CompiledIdentity

`@public` · Interface

```ts
export interface CompiledIdentity
```

A compiled identity: its bases, namespace and declaring statement.

| Member | Type | Description |
| --- | --- | --- |
| `bases` | readonly string[] | Base identity names, in declaration order. |
| `module` | string | Module the identity was declared in. |
| `name` | string | Identity identifier as declared (matched against instance identity claims). |
| `namespace` | string | Namespace of the declaring module. |
| `source` | YangStatement | The declaring statement. |

### CompiledOperation

`@public` · Interface

```ts
export interface CompiledOperation
```

A compiled RPC, action or notification, with its input/output data nodes and schema path.

| Member | Type | Description |
| --- | --- | --- |
| `data` | CompiledSchemaNode[] | Data nodes carried by the operation (notifications). |
| `input` | CompiledSchemaNode[] | Input data nodes (RPCs/actions). |
| `kind` | "rpc" \| "action" \| "notification" | `rpc`, `action` or `notification`. |
| `metadata?` | Record<string, YangStatement[]> | RFC 7952: metadata substatements keyed by substatement keyword (source-linked). |
| `module` | string | Module the operation was declared in. |
| `name` | string | Operation identifier as declared (used as the invocation target). |
| `output` | CompiledSchemaNode[] | Output data nodes (RPCs/actions). |
| `parentSchemaPath` | readonly { module: string; name: string; }[] | Data-node ancestors of an action (empty for RPC/notification). |
| `path` | string | Schema path to an RPC/action/notification; actions include their data-node ancestors. |
| `schemaPath` | readonly { module: string; name: string; }[] | Schema path segments to the operation (module + name). |
| `source` | YangStatement | The declaring statement. |

### CompiledSchemaJson

`@public` · Interface

```ts
export interface CompiledSchemaJson
```

Versioned JSON envelope wrapping a compiled schema — the build-time artifact the browser loads.

| Member | Type | Description |
| --- | --- | --- |
| `format` | string | Envelope format identifier (`yang-ts/compiled-schema`). |
| `schema` | CompiledYangSchema | The compiled schema payload. |
| `version` | number | Envelope format version (1). |

### CompiledSchemaNode

`@public` · Interface

```ts
export interface CompiledSchemaNode
```

A fully-resolved data node: type chain, constraints, deviations, metadata and children, all source-linked.

| Member | Type | Description |
| --- | --- | --- |
| `children` | CompiledSchemaNode[] | Child nodes in declaration order. |
| `config` | boolean | True when the node is configurable (RFC 7950 §7.3.1). |
| `declaredIn` | string | Document (module or submodule name) carrying the node's statements (RFC 7950 §5.6.2/§6.4.1). |
| `deviations` | YangStatement[] | `deviation` statements attached to the node. |
| `featureDisabledValues?` | readonly string[] | Enum/bit values whose own `if-feature` is disabled (RFC 7950 §9.6.4/§9.7.4). |
| `featureRequirements` | readonly { module: string; expression: string; }[] | `if-feature` requirements lifted from the node's type chain (module + expression). |
| `ifFeatures` | readonly string[] | `if-feature` expressions attached to the node. |
| `keys` | string[] | Key leaf names of a list (empty otherwise). |
| `kind` | SchemaNodeKind | Node kind (container, list, leaf, leaf-list, choice, case, anydata, anyxml). |
| `metadata?` | Record<string, YangStatement[]> | RFC 7952: metadata substatements keyed by substatement keyword (source-linked). |
| `module` | string | Module the node was declared in. |
| `mountPoint?` | YangStatement | The `mount-point` extension statement, when the node is a mount point (RFC 8528). |
| `must` | readonly YangStatement[] | `must` constraint statements attached to the node. |
| `name` | string | Node name as declared. |
| `namespace` | string | Namespace of the declaring module. |
| `path` | string | Schema path of the node (container names accumulated). |
| `properties` | Record<string, YangStatement[]> | Statement properties keyed by keyword (e.g. default, units), each a source-linked list. |
| `resolvedType?` | string | Name of the fully-resolved typedef chain head (absent when unresolved). |
| `source` | YangStatement | The declaring statement. |
| `type?` | YangStatement | The `type` statement as declared, when present. |
| `typedefChain` | readonly YangStatement[] | The typedef statements forming the resolution chain, outermost first. |
| `typedefChainModules` | readonly string[] | Module declaring each typedef of typedefChain, in the same order. |
| `whenConstraints` | readonly YangStatement[] | `when` constraint statements attached to the node. |
| `whenHolders` | readonly string[] | Schema path of the node each whenConstraints entry applies to (same order). |

### CompiledYangSchema

`@public` · Interface

```ts
export interface CompiledYangSchema
```

The compiler output: roots, operations, identities, diagnostics, modules and the RFC 8528 mount-point index.

| Member | Type | Description |
| --- | --- | --- |
| `diagnostics` | CompilerDiagnostic[] | Non-fatal compiler findings (budget trips included). |
| `identities` | readonly CompiledIdentity[] | Identity declarations with their bases and declaring statement. |
| `modules` | readonly YangModule[] | Primary modules of the set. |
| `mountPoints` | Readonly<Record<string, readonly CompiledSchemaNode[]>> | RFC 8528 §3.3: mount-point index keyed by `module:label` (the module where a grouping is USED binds the label). |
| `operations` | CompiledOperation[] | Compiled RPCs, actions and notifications. |
| `roots` | CompiledSchemaNode[] | Top-level data nodes in declaration order. |
| `submodules` | readonly YangModule[] | Submodules of the set. |

### CompiledYangXPath

`@public` · Interface

```ts
export interface CompiledYangXPath
```

A compiled RFC 7950 XPath expression bound to its qualification rules.

| Member | Type | Description |
| --- | --- | --- |
| `evaluate(options` | YangXPathEvaluationOptions): XPathResult | Evaluate the expression; returns the XPath result. |
| `evaluateBoolean(options` | YangXPathEvaluationOptions): boolean | Evaluate as boolean. |
| `evaluateNumber(options` | YangXPathEvaluationOptions): number | Evaluate as number. |
| `evaluateString(options` | YangXPathEvaluationOptions): string | Evaluate as string. |
| `readonly qualifiedSource` | string | Qualified expression actually evaluated. |
| `select(options` | YangXPathEvaluationOptions): Node[] | Select matching nodes. |
| `readonly source` | string | Original (unqualified) expression. |

### CompileMountedSchemaOptions

`@public` · Interface

```ts
export interface CompileMountedSchemaOptions
```

Options for {@link compileMountedSchema} — base URL, mount kind, honest cache id and fetch injection.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | RESTCONF root the inventory was read from; part of the cache key. |
| `cache?` | MountedSchemaCache | Host-owned cache; absent = every call compiles. |
| `fetchImpl?` | typeof fetch | Fetch implementation; defaults to globalThis.fetch when available. |
| `id?` | string | Cache id of rule (c): `content-id` (RFC 8525) or `module-set-id` (RFC 7895); absent = no honest cache. |
| `instancePath?` | readonly YangPathSegment[] | Data path of the mount-point instance; required for an honest inline cache key. |
| `kind` | "inline" \| "shared-schema" | Mount kind from `/schema-mounts` — selects the cache-key shape. |
| `signal?` | AbortSignal | Abort signal forwarded to every schema fetch; absent = no signal. |

### CompilerDiagnostic

`@public` · Interface

```ts
export interface CompilerDiagnostic
```

A non-fatal compiler finding: machine-readable code, human message, declaring module and source statement.

| Member | Type | Description |
| --- | --- | --- |
| `code` | "duplicate-node" \| "unresolved-prefix" \| "unresolved-augment" \| "unresolved-grouping" \| "uses-cycle" \| "augment-conflict" \| "invalid-key" \| "unresolved-type" \| "typedef-cycle" \| "unresolved-feature" \| "invalid-feature-expression" \| "unresolved-deviation" \| "invalid-deviation" \| "unresolved-refine" \| "invalid-refine" \| "unresolved-identity" \| "identity-cycle" \| "invalid-augment-target" \| "invalid-augment-child" \| "invalid-statement-cardinality" \| "invalid-type-restriction" \| "budget-exceeded" \| "invalid-metadata" \| "invalid-schema-mount" \| "pending-pattern" | Machine-readable finding code. |
| `message` | string | Human-readable finding message. |
| `module` | string | Module the finding was lifted from. |
| `source` | YangStatement | The declaring statement. |

### ConstraintEvaluation

`@public` · Interface

```ts
export interface ConstraintEvaluation
```

Outcome of evaluating one `must`/`when` constraint against a node.

| Member | Type | Description |
| --- | --- | --- |
| `expression` | string | The evaluated constraint expression. |
| `kind` | "must" \| "when" | `must` or `when`. |
| `pending?` | { code: "pending.schema-mount-boundary"; message: string; } | RFC 8528 §4 (decision (c)): the expression steps into a mount point — pending.schema-mount-boundary. |
| `source` | YangStatement | The constraint statement that produced this evaluation. |
| `status` | ConstraintStatus | Verdict: met, unmet or indeterminate. |

### ConstraintEvaluator

`@public` · Interface

```ts
export interface ConstraintEvaluator
```

RFC 7950 section 7.5.3: `must` context node is the data node itself; section 7.21.5: `when` context node is the conditional data node itself (augment whens were already attached at their target by the compiler).

| Member | Type | Description |
| --- | --- | --- |
| `evaluateNode(element` | Element): ConstraintEvaluation[] | Evaluate every must/when recorded on the element's compiled schema node. |

### DeleteSubscriptionOptions

`@public` · Interface

```ts
export interface DeleteSubscriptionOptions
```

Options for {@link deleteRestconfSubscription} — subscription id and RESTCONF root.

| Member | Type | Description |
| --- | --- | --- |
| `id` | number | Subscription identifier to delete (subscription-id, uint32). |
| `restconfRoot?` | string | RESTCONF root appended to the client's origin; default `/restconf`. |

### DiscoveredMountInstance

`@public` · Interface

```ts
export interface DiscoveredMountInstance
```

One discovered mount-point instance and its honest path (or why none can be built).

| Member | Type | Description |
| --- | --- | --- |
| `key` | string | `module:label` — the /schema-mounts entry key. |
| `mountPoint` | CompiledSchemaNode | The compiled mount-point node (from the schema's `mountPoints` index). |
| `path?` | readonly YangPathSegment[] | RESTCONF data path with list keys; `undefined` when a key leaf is missing — the path cannot be built honestly, so it is reported, never invented. |
| `reason?` | string | Why the path is undefined (e.g. a missing key leaf). |

### DiscoverRestconfRootOptions

`@public` · Interface

```ts
export interface DiscoverRestconfRootOptions
```

Options for {@link discoverRestconfRoot} — server origin, fetch injection and XML parser.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | Origin of the server, e.g. `https://host`. |
| `fetchImpl?` | typeof fetch | Fetch implementation; required when `globalThis.fetch` is absent. |
| `parseXml?` | (text: string) => Document | XRD parser; defaults to the browser `DOMParser`. Required off-browser. |

### DiscoverSubscribedNotificationStreamsOptions

`@public` · Interface

```ts
export interface DiscoverSubscribedNotificationStreamsOptions
```

Options for {@link discoverSubscribedNotificationStreams} — origin, RESTCONF root, fetch and XML parser.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | Server origin, e.g. `https://host`. |
| `fetchImpl?` | typeof fetch | Fetch implementation; defaults to `globalThis.fetch` at call time. |
| `restconfRoot?` | string | RESTCONF root appended to the origin; default `/restconf`. |
| `signal?` | AbortSignal | Abort signal forwarded to the discovery request. |

### EngineCapabilities

`@public` · Interface

```ts
export interface EngineCapabilities
```

Feature-gated behavior of the shipped engine, kept honest with the docs.

| Member | Type | Description |
| --- | --- | --- |
| `browserOnlyRuntime` | true | True: the engine runs in the browser only (no Node runtime). |
| `moduleResolution` | "implemented" | Whether imports and submodules resolve (always "implemented" today). |
| `parser` | "implemented" | Whether the YANG parser ships and runs (always "implemented" today). |
| `validation` | "partial" | Instance-validation coverage — currently "partial". |
| `xpath` | "implemented" | Whether XPath evaluation ships (always "implemented" today). |

### EstablishedSubscription

`@public` · Interface

```ts
export interface EstablishedSubscription
```

The publisher's answer to establish-subscription: id, URI and any revised replay start time.

| Member | Type | Description |
| --- | --- | --- |
| `id` | number | Subscription identifier (subscription-id, uint32). |
| `replayStartTimeRevision?` | string | Revised replay start time, when the publisher revised the requested one. |
| `uri` | string | Location of the subscription on the publisher (inet:uri). |

### EstablishSubscriptionOptions

`@public` · Interface

```ts
export interface EstablishSubscriptionOptions
```

Options for {@link establishRestconfSubscription} — stream, filter, replay/stop times, encoding and RESTCONF root.

| Member | Type | Description |
| --- | --- | --- |
| `encoding?` | string | Requested encoding identityref (e.g. `encode-json`); absent = the RPC's own encoding. |
| `filter?` | EstablishSubscriptionFilter | Filter applied to the stream; absent = no filter. |
| `replayStartTime?` | string | Replay request: event records at or after this time (must be in the past). |
| `restconfRoot?` | string | RESTCONF root appended to the client's origin; default `/restconf`. |
| `stopTime?` | string | Time after which notification messages must not be sent. |
| `stream` | string | Event stream to subscribe against (leafref to `/sn:streams/sn:stream/sn:name`). |

### FetchEventSource

`@public` · Interface

```ts
export interface FetchEventSource
```

A fetch-based EventSource stand-in: `onopen`/`onmessage`/`onerror` handlers, `lastEventId` and an idempotent `close()`.

| Member | Type | Description |
| --- | --- | --- |
| `close()` | void | Stop the subscription (idempotent); later frames are ignored. |
| `readonly lastEventId` | string \| undefined | The last `id` the server sent (persists across frames without one). |
| `onerror` | (() => void) \| null | Fires when the stream errors (transport failure, torn stream). |
| `onmessage` | ((message: FetchEventSourceMessage) => void) \| null | Fires per SSE frame with the accumulated message. |
| `onopen` | (() => void) \| null | Fires when the stream opens. |

### FetchEventSourceMessage

`@public` · Interface

```ts
export interface FetchEventSourceMessage
```

One decoded SSE frame: the accumulated `data` and the persistent stream `id`.

| Member | Type | Description |
| --- | --- | --- |
| `data` | string | The accumulated `data` of one frame (lines joined with a newline). |
| `id?` | string | The persistent `id` of the stream (the last one the server sent). |

### FetchEventSourceOptions

`@public` · Interface

```ts
export interface FetchEventSourceOptions
```

Options for {@link createFetchEventSource} — URL, headers, credentials, signal, fetch injection and reconnect pacing.

| Member | Type | Description |
| --- | --- | --- |
| `credentials?` | RequestCredentials | Cookie/session credentials forwarded to fetch (e.g. `include`). |
| `fetchImpl?` | typeof fetch | Fetch implementation; falls back to `globalThis.fetch` at call time. |
| `headers?` | RestconfHeaderSource | Extra headers: static record or a per-connection provider (same source as `createRestconfClient`). |
| `reconnect?` | RestconfReconnectOptions | Reconnect pacing (capped exponential, same shape as the stream wrapper). |
| `signal?` | AbortSignal | Base cancellation signal; aborting stops the subscription. |
| `url` | string | Stream URL (absolute). |

### FormBitRestriction

`@public` · Interface

```ts
export interface FormBitRestriction
```

One named bit of a `bits` restriction: its bit name and position.

| Member | Type | Description |
| --- | --- | --- |
| `name` | string | The bit name as declared in the bits type. |
| `position` | number | The bit position (RFC 7950 §9.7.6), explicit or declaration order. |

### FormChoice

`@public` · Interface

```ts
export interface FormChoice
```

RFC 7950 §7.9 choice metadata: at most one case of a choice is active, so a mandatory leaf of a case is required only when its case is the active one. UIs and validators use the cases' `requiredFieldPaths` with the active-case state instead of the fields' own `required` flags (those stay `false` inside a case).

| Member | Type | Description |
| --- | --- | --- |
| `cases` | readonly FormChoiceCase[] | The cases of the choice, in declaration order. |
| `defaultCase?` | string | Declared default case (absent = none). |
| `name` | string | Choice identifier as declared (used to key mandatory-leaf resolution). |
| `path` | string | Schema path of the choice. |
| `required` | boolean | True when the choice itself is mandatory. |
| `source` | YangStatement | Source statement the choice was lifted from. |

### FormChoiceCase

`@public` · Interface

```ts
export interface FormChoiceCase
```

One `case` of a choice: the mandatory values a submitted entry must carry when the case is the active one.

| Member | Type | Description |
| --- | --- | --- |
| `name` | string | Case identifier within the choice (used to detect the active case). |
| `requiredFieldPaths` | readonly string[] | Mandatory value paths a submitted entry must carry when this case is active. |

### FormConstraint

`@public` · Interface

```ts
export interface FormConstraint
```

A pending YANG constraint surfaced on a form field — `must`/`when`/feature-gate/unsupported — with its expression and source link.

| Member | Type | Description |
| --- | --- | --- |
| `errorMessage?` | string | Optional declared error message for the constraint. |
| `expression` | string | The raw constraint expression as declared. |
| `kind` | "must" \| "when" \| "if-feature" \| "unsupported" | Which pending constraint this is: `must`, `when`, `if-feature` or `unsupported`. |
| `source` | YangStatement | Source statement the constraint was lifted from. |

### FormCrossReference

`@public` · Interface

```ts
export interface FormCrossReference
```

Compiled context that lets form validation check cross-reference types in place of reporting them as pending: `leafref` values are resolved against the anchor element's document with the declared path, and `identityref` values are checked against the schema's identity derivation. Without a context these types remain indeterminate with an explicit pending reason.

| Member | Type | Description |
| --- | --- | --- |
| `anchor?` | Element | Instance element the leafref path is evaluated from — normally the field's own data node (or a probe in its parent list entry) so relative paths such as `../route/name` resolve against real sibling data. |
| `schema` | CompiledYangSchema | Compiled schema the leafref paths are evaluated against. |

### FormError

`@public` · Interface

```ts
export interface FormError
```

A hard validation error: machine-readable code, human message and optional source link.

| Member | Type | Description |
| --- | --- | --- |
| `code` | string | Machine-readable error code. |
| `message` | string | Human-readable error message. |
| `source?` | YangStatement | Optional source statement the error was lifted from. |

### FormField

`@public` · Interface

```ts
export interface FormField
```

One form field: its control, type restrictions, constraints and source link — the unit the React layer renders.

| Member | Type | Description |
| --- | --- | --- |
| `caseName?` | string | Name of the immediate `case` holding the field (absent outside choices). |
| `casePath?` | string | Schema path of the `choice` the field belongs to through a `case` (absent outside choices). |
| `constraints` | FormConstraint[] | Pending YANG constraints surfaced on the field. |
| `control` | FormControlKind | The native control the field maps to. |
| `defaultValue?` | string | Optional declared default value. |
| `help?` | string | Optional longer help text (from the node description). |
| `label` | string | Human-readable label (currently the field name). |
| `maxElements?` | number | Maximum instance count (list; absent = unbounded). |
| `minElements?` | number | Minimum instance count (list). |
| `module` | string | Module the field was declared in. |
| `multiple` | boolean | True when the field is a list (multiple instances). |
| `name` | string | Field name (leaf/choice name as declared). |
| `options` | FormOption[] | Selectable values (enum/bits/union members); empty otherwise. |
| `path` | string | Schema path of the field (container names accumulated). |
| `readOnly` | boolean | True when the field is read-only (config false / state). |
| `required` | boolean | True when the field must be present (mandatory, list key). |
| `restrictions` | FormFieldRestrictions | Serializable type restrictions carried on the field. |
| `scope` | "data" \| "rpc-input" \| "rpc-output" \| "action-input" \| "action-output" | Where the field lives: data, rpc-input, rpc-output, action-input or action-output. |
| `source` | YangStatement | Source statement the field was lifted from. |
| `units?` | string | Optional units hint from the leaf. |
| `unresolvedType` | boolean | True when the field type/typedef chain could not be resolved from the supplied modules. |
| `yangType` | string | Declared YANG type (or typedef chain head) of the field. |

### FormFieldRestrictions

`@public` · Interface

```ts
export interface FormFieldRestrictions
```

Serializable type restrictions carried on the field itself, so copies, clones and reactive proxies keep validating.

| Member | Type | Description |
| --- | --- | --- |
| `bases` | string[] | identityref base arguments in declaration order (raw; resolved against the schema at validation). |
| `bits` | FormBitRestriction[] | bits with RFC 7950 §9.7.6 positions: explicit or declaration order in the base bits type. |
| `fractionDigits?` | number | decimal64 fraction digits from the first layer that declares one. |
| `lengths` | string[] | length expressions in layer order (declared `type` first). |
| `patterns` | FormPatternRestriction[] | patterns in declaration order with their per-pattern modifier (RFC 7950 §9.4.6.2). |
| `ranges` | string[] | range expressions in layer order (declared `type` first). |
| `unionMembers?` | FormUnionMember[] | union member descriptors when the field's type is a union. |

### FormModel

`@public` · Interface

```ts
export interface FormModel
```

Framework-neutral form metadata for a compiled schema: module, fields, operations, choice structure and an honest completeness marker.

| Member | Type | Description |
| --- | --- | --- |
| `choices` | readonly FormChoice[] | Choice structure (RFC 7950 §7.9) with per-case required paths. |
| `completeness` | "type-validation-with-pending-yang-constraints" | Module-level limitations are explicit; callers should not imply full YANG validation. |
| `fields` | FormField[] | Flat list of form fields in declaration order. |
| `module` | string | Module the model was built for. |
| `operations` | FormRpcOperation[] | RPCs and actions exposed by the model. |
| `topModules?` | Readonly<Record<string, string>> | Per top-level node module map (`name` → module): qualifiers for RESTCONF JSON bodies of multi-module schemas. |

### FormModelOptions

`@public` · Interface

```ts
export interface FormModelOptions
```

Options for `createFormModel`: imported modules for raw-module compilation and the module to model in a compiled multi-module schema.

| Member | Type | Description |
| --- | --- | --- |
| `module?` | string | When a compiled multi-module schema is supplied: model only this module's top-level trees (default: all roots). |
| `modules?` | readonly YangModule[] | Imported modules available for typedef resolution when a raw module is supplied. Include the complete import closure. |

### FormOption

`@public` · Interface

```ts
export interface FormOption
```

One selectable value of a constrained leaf: its value, label and optional description.

| Member | Type | Description |
| --- | --- | --- |
| `description?` | string | Optional longer description rendered alongside the label. |
| `label` | string | Human-readable label rendered for the option. |
| `value` | string | The raw value this option selects. |

### FormPathOptions

`@public` · Interface

```ts
export interface FormPathOptions
```

Options for `formPathToYangPathSegments`.

| Member | Type | Description |
| --- | --- | --- |
| `leafListValue?` | string | Value that selects one `leaf-list` instance (applies to the last step). |
| `listKeys?` | readonly Readonly<Record<string, string>>[] | Key records for the `[*]` list steps along the path, in path order; each record's entries become one segment's `keys` — pass them in the key statement order, RESTCONF joins key values positionally. |

### FormPatternRestriction

`@public` · Interface

```ts
export interface FormPatternRestriction
```

A `pattern` restriction carried on a field: the regex expression and whether the match is inverted.

| Member | Type | Description |
| --- | --- | --- |
| `expression` | string | The regex expression from the `pattern` statement. |
| `invertMatch` | boolean | True when the `invert-match` modifier inverts the match. |

### FormRpcOperation

`@public` · Interface

```ts
export interface FormRpcOperation
```

One RPC or action exposed by the model: its label, input/output fields and source link.

| Member | Type | Description |
| --- | --- | --- |
| `hasInput` | boolean | True when the operation declares input. |
| `hasOutput` | boolean | True when the operation declares output. |
| `help?` | string | Optional longer help text. |
| `inputFields` | FormField[] | Form fields for the operation input. |
| `kind` | "rpc" \| "action" | `rpc` or `action`. |
| `label` | string | Human-readable label (currently the operation name). |
| `module` | string | Module the operation was declared in. |
| `name` | string | Operation identifier as declared (used as the RPC/action target). |
| `outputFields` | FormField[] | Form fields for the operation output. |
| `parentPath` | readonly { module: string; name: string; }[] | Data-node ancestors of an action (empty for RPCs): module + name, no keys — fill keys per instance at invocation. |
| `source` | YangStatement | Source statement the operation was lifted from. |

### FormUnionMember

`@public` · Interface

```ts
export interface FormUnionMember
```

One member of a union: its name, control, options, unresolved flag and restrictions.

| Member | Type | Description |
| --- | --- | --- |
| `control` | FormControlKind | The native control the member maps to. |
| `name` | string | Identifier of the member within its union (used to select the active member). |
| `options` | FormOption[] | Selectable values carried by the member (enum/bits members). |
| `restrictions` | FormFieldRestrictions | Type restrictions carried by the member. |
| `unresolved` | boolean | True when the member's type could not be resolved. |

### FormValidationResult

`@public` · Interface

```ts
export interface FormValidationResult
```

The verdict of {@link validateFormValue}: status, hard errors and pending constraints.

| Member | Type | Description |
| --- | --- | --- |
| `errors` | FormError[] | Hard validation errors (never silently passed). |
| `pending` | FormConstraint[] | YANG constraints left pending — unevaluable at type-validation time. |
| `status` | FormValidationStatus | Overall verdict: valid, invalid or indeterminate. |

### InstanceValidationOptions

`@public` · Interface

```ts
export interface InstanceValidationOptions
```

Options for `validateDataTree`: state participation, a host-injected mount provider, cooperative cancellation and a wall-clock budget.

| Member | Type | Description |
| --- | --- | --- |
| `deadlineAt?` | number | Internal recursion plumbing for nested mounts: the absolute wall-clock budget shared across the whole recursion. Callers must not set this; it is computed once per top-level call and threaded into the recursive calls. |
| `deadlineMs?` | number | Wall-clock budget in milliseconds over the whole validation (RFC 7950 evaluation boundary, not mid-XPath — see `signal`). Exceeding it behaves exactly like an aborted signal: the run stops at the next element and the verdict becomes `indeterminate` with a `cancelled` issue. |
| `includeState?` | boolean | Default true: state `config false` data participates in validation. |
| `mountChain?` | readonly CompiledSchemaNode[] | Internal recursion plumbing for nested mounts (RFC 8528 §3.4): the mount points on the current ancestor chain. Callers must not set this; it is threaded by the validator so a cycle stops the recursion instead of re-entering the same mount point forever. |
| `mounts?` | MountedSchemaProvider | RFC 8528 §3.3: host-injected provider for mounted schemas. Absent = no mount-point resolution. |
| `parentReferenceGraft?` | Element | Internal recursion plumbing for parent-reference grafts (RFC 8528 §4). A synthetic element wrapping the grafted top-level nodes, injected into the accessible tree for XPath evaluation only. Callers must not set this; it is threaded by the validator. |
| `signal?` | AbortSignal | Cooperative cancellation: checked at every element visit; an aborted signal yields a `cancelled` issue and an `indeterminate` status instead of a partial verdict. Interrupting a single XPath mid-expression is not possible in the synchronous evaluator — combine with worker isolation. |

### InstanceValidationResult

`@public` · Interface

```ts
export interface InstanceValidationResult
```

Outcome of validating an instance tree against a compiled schema.

| Member | Type | Description |
| --- | --- | --- |
| `issues` | ValidationIssue[] | Findings (empty when valid). |
| `status` | "valid" \| "invalid" \| "indeterminate" | Verdict: valid, invalid or indeterminate. |

### InventoryCompileInputs

`@public` · Interface

```ts
export interface InventoryCompileInputs
```

Compiler inputs derived from a YANG Library inventory.

| Member | Type | Description |
| --- | --- | --- |
| `deviationModules` | readonly string[] | Deviation module names referenced by implement entries, deduped in first-seen order (self-references kept — the compiler judges them). |
| `enabledFeatures` | ReadonlySet<string> | Flat `module:feature` set for `compileYangModules` — implement entries only (import-only carries none). |

### ModifySubscriptionOptions

`@public` · Interface

```ts
export interface ModifySubscriptionOptions
```

Options for {@link modifyRestconfSubscription} — subscription id, filter and stop time.

| Member | Type | Description |
| --- | --- | --- |
| `filter?` | EstablishSubscriptionFilter | Filter applied to the stream; absent = left unchanged by the publisher. |
| `id` | number | Subscription identifier to modify (subscription-id, uint32). |
| `restconfRoot?` | string | RESTCONF root appended to the client's origin; default `/restconf`. |
| `stopTime?` | string | New stop time; absent = unchanged. |

### ModuleSetBudget

`@public` · Interface

```ts
export interface ModuleSetBudget
```

Resource budget for `resolveModuleSet`: module counts, chain depth and a source-character ceiling.

| Member | Type | Description |
| --- | --- | --- |
| `deadlineMs?` | number | Wall-clock budget in milliseconds over the whole resolution. |
| `maxDepth?` | number | Maximum import/include chain depth below the roots. |
| `maxModules?` | number | Maximum number of modules fetched through the loader. Roots arrive pre-parsed from the caller and do not count against this limit. |
| `maxSourceCharacters?` | number | Total characters of text documents handed over by the loader. Payloads supplied as parsed ASTs cannot be measured before parsing and are not counted. |
| `maxSubmodules?` | number | Maximum number of submodules fetched through the loader. |

### ModuleSetConstraints

`@public` · Interface

```ts
export interface ModuleSetConstraints
```

Host-owned constraints for {@link resolveModuleSet} — a resource budget and a cancellation signal.

| Member | Type | Description |
| --- | --- | --- |
| `budget?` | ModuleSetBudget | Resource budget for `resolveModuleSet` (module counts, chain depth, source-character ceiling, wall clock). |
| `signal?` | AbortSignal | Host-owned cancellation (AbortController.signal in the browser). |

### ModuleSetDiagnostic

`@public` · Interface

```ts
export interface ModuleSetDiagnostic
```

A non-fatal resolution finding: machine-readable code, human message, declaring module and source location.

| Member | Type | Description |
| --- | --- | --- |
| `code` | "missing-module" \| "missing-submodule" \| "ambiguous-revision" \| "duplicate-revision" \| "invalid-document" \| "unexpected-document" \| "missing-revision" \| "include-cycle" \| "import-cycle" \| "invalid-belongs-to" \| "cancelled" \| "budget-exceeded" | Machine-readable resolution finding code. |
| `message` | string | Human-readable finding message. |
| `sourceLocation` | YangStatement["location"] | Source location of the finding. |
| `sourceModule` | string | Module the finding was lifted from. |

### MountedSchemaCache

`@public` · Interface

```ts
export interface MountedSchemaCache
```

Host-owned cache of compiled schemas, keyed by rule (c).

| Member | Type | Description |
| --- | --- | --- |
| `get(key` | string): CompiledYangSchema \| undefined | Look up a compiled schema by cache key. |
| `set(key` | string, schema: CompiledYangSchema): void | Store a compiled schema under a cache key. |

### MountedSchemaProvider

`@public` · Interface

```ts
export interface MountedSchemaProvider
```

Host-injected provider that resolves the mounted schema for a mount point (RFC 8528 §3.3).

| Member | Type | Description |
| --- | --- | --- |
| `resolveMountedSchema(mountPoint` | CompiledSchemaNode, instance: Document): Promise<MountedSchemaResult \| undefined> \| MountedSchemaResult \| undefined | Resolve the mounted schema for a mount point. The `mountPoint` is the compiled schema node carrying the `mount-point` statement; the `instance` is the document being validated. Returns the mounted schema result, or `undefined` when the mount point is void (§3.3). |

### MountedSchemaResult

`@public` · Interface

```ts
export interface MountedSchemaResult
```

RFC 8528 §3.3: the mounted schema as resolved by the host-injected provider. The `config` flag is the "config" leaf of the corresponding /schema-mounts list entry; when it is false (or the mount point itself is config false), every node in the mounted schema is forced read-only (config false).

| Member | Type | Description |
| --- | --- | --- |
| `config?` | boolean | RFC 8528 §3.3: the "config" leaf of the corresponding /schema-mounts list entry. Absent = true. |
| `parentReferenceNamespaces?` | Readonly<Record<string, string>> | RFC 8528 §4: prefix → URI map from the "namespace" list under /schema-mounts, used to evaluate the parent-reference expressions. |
| `parentReferences?` | readonly string[] | RFC 8528 §4 (shared-schema case): XPath 1.0 expressions from the "parent-reference" leaf-list of the /schema-mounts entry. Each expression is evaluated with the node of the parent data tree where the mount point is defined as the context node; the union of the resulting node-sets (together with their ancestors) is added to the mounted accessible tree for XPath evaluation only. Absent or empty = no graft. |
| `schema` | CompiledYangSchema | The compiled mounted schema. |

### MountedYangLibrary

`@public` · Interface

```ts
export interface MountedYangLibrary
```

YANG Library resolved for a mounted instance.

| Member | Type | Description |
| --- | --- | --- |
| `flavour` | MountedLibraryFlavour | Which resource answered — the cache id's meaning depends on it. |
| `id?` | string | `content-id` (RFC 8525) or `module-set-id` (RFC 7895); absent when the payload carries neither. |
| `inventory` | YangLibraryInventory | Flattened modules/submodules of the instance's YANG Library. |

### ParseRestconfNotificationOptions

`@public` · Interface

```ts
export interface ParseRestconfNotificationOptions
```

Options for {@link parseRestconfNotification} — an optional compiled schema to validate the body against.

| Member | Type | Description |
| --- | --- | --- |
| `document?` | Document | Almost-empty Document used for the validation conversion; required with `schema`. |
| `schema?` | CompiledYangSchema | Compiled schema; when given, the body is validated against the matching notification. |

### ParseYangOptions

`@public` · Interface

```ts
export interface ParseYangOptions
```

Cooperative cancellation for the synchronous parser.

| Member | Type | Description |
| --- | --- | --- |
| `deadlineMs?` | number | Wall-clock budget in milliseconds, checked at every statement boundary. |
| `signal?` | AbortSignal | Host-owned cancellation (AbortController.signal in the browser). |

### PreparedMountInstance

`@public` · Interface

```ts
export interface PreparedMountInstance
```

One discovered mount-point instance and what the jail will do with it.

| Member | Type | Description |
| --- | --- | --- |
| `key` | string | `module:label` — the /schema-mounts entry key. |
| `mountPoint` | CompiledSchemaNode | The compiled mount-point node. |
| `reason?` | string | Why the instance is not compiled (absent for compiled). |
| `status` | PreparedInstanceStatus | What the jail will do with this instance. |

### PreparedSchemaMounts

`@public` · Interface

```ts
export interface PreparedSchemaMounts
```

The synchronous provider plus the per-instance report — the result of {@link prepareSchemaMounts}.

| Member | Type | Description |
| --- | --- | --- |
| `provider` | MountedSchemaProvider | Synchronous provider for `validateDataTree`'s `mounts` option. |
| `report` | readonly PreparedMountInstance[] | Per-instance verdicts, in discovery order. |

### PrepareSchemaMountsOptions

`@public` · Interface

```ts
export interface PrepareSchemaMountsOptions
```

Options for {@link prepareSchemaMounts} — client, parent schema, operational document, optional NMDA datastore and signal.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | RESTCONF root the libraries were read from; part of the compile cache key. |
| `cache?` | MountedSchemaCache | Host-owned compile cache; one is created when absent and shared across instances. |
| `client` | RestconfClient | RESTCONF client driving /schema-mounts and the per-instance libraries. |
| `datastore?` | RestconfDatastore | NMDA datastore for /schema-mounts AND the per-instance libraries; absent = the RFC 8040 `/data/` subtree. |
| `document` | Document | Loaded operational document to discover instances in. |
| `fetchImpl?` | typeof fetch | Fetch implementation; forwarded to `compileMountedSchema`. |
| `libraryResource?` | string | Fixed YANG Library resource leaf; forwarded to `readMountedYangLibrary`. |
| `maxInstances?` | number | Maximum number of YANG Library reads performed; void and path-less instances never consume it. |
| `schema` | CompiledYangSchema | Compiled parent schema carrying the mountPoints index. |
| `signal?` | AbortSignal | One abort signal for the whole preparation; rejects promptly when aborted. |

### ReadMountedYangLibraryOptions

`@public` · Interface

```ts
export interface ReadMountedYangLibraryOptions
```

Options for {@link readMountedYangLibrary}.

| Member | Type | Description |
| --- | --- | --- |
| `datastore?` | RestconfDatastore | NMDA datastore to read the library from; absent = the RFC 8040 `/data/` subtree. |
| `libraryResource?` | string | Fixed YANG Library resource leaf to probe; overrides the (e) order. |
| `signal?` | AbortSignal | Abort signal forwarded to every probe; absent = the client's base signal. |

### ReadSchemaMountsOptions

`@public` · Interface

```ts
export interface ReadSchemaMountsOptions
```

Options for {@link readSchemaMounts}.

| Member | Type | Description |
| --- | --- | --- |
| `path?` | string | Resource path of the container; defaults to the RFC 8040 data subtree. Pass an NMDA operational datastore path (e.g. `/restconf/ds/ietf-datastores:operational/ietf-yang-schema-mount:schema-mounts`) for servers that expose state there. |
| `signal?` | AbortSignal | Abort signal forwarded to the container request; absent = the client's base signal. |

### ReadYangLibraryIdOptions

`@public` · Interface

```ts
export interface ReadYangLibraryIdOptions
```

Options for {@link readYangLibraryId}.

| Member | Type | Description |
| --- | --- | --- |
| `libraryResource?` | string | `'auto'` (default) detects the flavour first; an explicit flavour skips detection. |
| `restconfRoot?` | string | RESTCONF root; default `/restconf`. |

### RestconfClient

`@public` · Interface

```ts
export interface RestconfClient
```

The RESTCONF client: execute builder-produced requests through an injected fetch.

| Member | Type | Description |
| --- | --- | --- |
| `send(request` | RestconfExecutableRequest, extras?: RestconfSendOptions): Promise<RestconfClientResponse> | Execute one builder-produced request through the injected fetch. |

### RestconfClientOptions

`@public` · Interface

```ts
export interface RestconfClientOptions
```

Options for `createRestconfClient`: origin, fetch implementation, extra headers and credentials.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | Origin of the server, e.g. `https://host`. Request paths produced by the builders carry the RESTCONF root themselves (`/restconf/…` or whatever root the builders were called with) — there is deliberately no root option here, so origin and root can never disagree. |
| `credentials?` | RequestCredentials | Cookie/session credentials forwarded to fetch (e.g. `include`). |
| `fetchImpl?` | typeof fetch | Fetch implementation; required when `globalThis.fetch` is absent. |
| `headers?` | RestconfHeaderSource | Extra headers sent with every request (static record or provider). |
| `retry?` | RestconfRetryOptions | §203: retry policy. `attempts` is the total number of tries (1 = off, the default) and applies to idempotent methods only (GET/HEAD), on transport failures, per-call timeouts and 5xx responses; cancellation and 4xx never retry. `backoffMs` doubles after each failed try. |
| `signal?` | AbortSignal | Base cancellation signal for every request of this client. |

### RestconfClientResponse

`@public` · Interface

```ts
export interface RestconfClientResponse
```

Minimal header lookup the caller uses for `Location`/`ETag`/`Last-Modified`.

| Member | Type | Description |
| --- | --- | --- |
| `headers` | { get(name: string): string \| null; } | Minimal header lookup (Location/ETag/Last-Modified). |
| `json()` | Promise<unknown> | Parsed JSON body; `undefined` for 204 (and bodies the server left empty). |
| `readonly status` | number | HTTP status of the response. |

### RestconfDataRequest

`@public` · Interface

```ts
export interface RestconfDataRequest
```

A built data CRUD/HEAD request — method, path, headers, optional body and listing marker.

| Member | Type | Description |
| --- | --- | --- |
| `body?` | Record<string, unknown> | Optional resource body (POST/PUT/PATCH). |
| `headers` | { Accept: "application/yang-data+json"; "Content-Type"?: "application/yang-data+json"; } | Accept (and Content-Type for writes) headers. |
| `listing?` | { parameter: string; } | Present on listing reads (10.4.9.4): marks the request as a listing read and names the query parameter it owns. |
| `method` | "GET" \| "HEAD" \| "POST" \| "PUT" \| "PATCH" \| "DELETE" | HTTP method (GET, HEAD, POST, PUT, PATCH, DELETE). |
| `path` | string | RESTCONF data path (module-qualified). |

### RestconfErrorFieldTarget

`@public` · Interface

```ts
export interface RestconfErrorFieldTarget
```

Server error mapped onto a bare form-model field path.

| Member | Type | Description |
| --- | --- | --- |
| `fieldPath` | string | Bare form-model path of the targeted field (e.g. "/catalog/artist[*]/bio"). |
| `listEntries` | readonly RestconfErrorListEntry[] | One entry per list descended, in order, with the key predicates the server reported. |

### RestconfErrorListEntry

`@public` · Interface

```ts
export interface RestconfErrorListEntry
```

One list descended while mapping a server error onto a form field.

| Member | Type | Description |
| --- | --- | --- |
| `keys` | readonly YangPathKey[] | Key values reported by the server for this entry. |
| `module` | string | Module of the list entry's data node. |
| `name` | string | Name of the list entry's data node. |

### RestconfListEntry

`@public` · Interface

```ts
export interface RestconfListEntry
```

One entry of a listing read: its key values (aligned with the key order) and a complete/incomplete verdict — never repaired.

| Member | Type | Description |
| --- | --- | --- |
| `keys` | readonly unknown[] | Key values aligned with the list's key-statement order; `undefined` for a key leaf the entry omits. |
| `status` | "complete" \| "incomplete" | "incomplete" when one or more key leaves are absent — never repaired. |

### RestconfListingRequestOptions

`@public` · Interface

```ts
export interface RestconfListingRequestOptions
```

Options for {@link createRestconfListingRequest} — root, content and host query parameters.

| Member | Type | Description |
| --- | --- | --- |
| `content?` | "config" \| "nonconfig" \| "all" | Config/nonconfig/all selector for the listing read. |
| `query?` | RestconfQueryParameters | Host query parameters (depth rides here — the hook does not rely on it). `fields` is refused: the listing read owns it. |
| `restconfRoot?` | string | RESTCONF root prefix (default `/restconf`). |

### RestconfLoaderOptions

`@public` · Interface

```ts
export interface RestconfLoaderOptions
```

Options for {@link createRestconfModuleLoader}.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | Server origin, e.g. `https://host`. A value that already ends with the RESTCONF root keeps working until the next major (one-time deprecation note): it is treated as origin + root. |
| `fetchImpl?` | typeof fetch | Fetch implementation; defaults to globalThis.fetch when available. |
| `getSchema?` | boolean | Opt in to the RFC 6022 `get-schema` fallback (after `schemaUrlTemplate`, before the `yang?module=` probe): POST `{root}/operations/ietf-netconf-monitoring:get-schema` with `identifier`, `version` and `format: "yang"` and read the schema text from the anyxml `data` output. Requires the library to list `ietf-netconf-monitoring` as implemented (conformance other than `import`); detection comes from the library, never from a flag alone. A 404/405/501 or an unreadable output makes the source unavailable — the module is not loaded and the diagnostic names get-schema — never an exception. |
| `libraryPayload?` | unknown | Supply the library payload directly, e.g. pre-fetched or embedded. |
| `libraryResource?` | string | Datastore resource path of the YANG Library payload; defaults to `ietf-yang-library:modules-state`, requested under the RFC 8040 `/data/` subtree. A pre-qualified path (`data/…`, `operations/…`) or an absolute URL is used unchanged. Pass `ietf-yang-library:yang-library` for servers exposing the RFC 8525 datastore only. Pass `'auto'` to detect the flavour first: read `{root}/yang-library-version` (RFC 8040 §3.3.3) and choose `yang-library` (revision \>= 2019-01-04, RFC 8525) or `modules-state` (anything older, RFC 7895); a 404 falls back to `modules-state`, other detection failures throw. |
| `restconfRoot?` | string | RESTCONF root appended to the origin; default `/restconf`. |
| `schemaSource?` | (module: { name: string; revision?: string; namespace?: string; }) => Promise<string \| undefined> \| string \| undefined | Host-owned schema source, consulted after the server-advertised `location`/`schema` and before the `yang?module=` probe. Return the YANG text, or `undefined` to fall through. A throw surfaces as a module-set diagnostic, never a crash. The host owns authentication and caching. |
| `schemaUrlTemplate?` | (module: { name: string; revision?: string; namespace?: string; }) => string | Schema source template used when an entry carries no `location` URL. |
| `signal?` | AbortSignal | Abort signal forwarded to every schema/library request. |

### RestconfNotification

`@public` · Interface

```ts
export interface RestconfNotification
```

A decoded notification: its event time, module-qualified name and payload.

| Member | Type | Description |
| --- | --- | --- |
| `data` | Record<string, unknown> | The decoded payload (RFC 7951 member values, bare member names). |
| `eventTime` | string | The event time carried by the wrapper (RFC 8040 §6.4). |
| `notification` | string | Module-qualified notification name, e.g. "example-mod:event". |

### RestconfNotificationStream

`@public` · Interface

```ts
export interface RestconfNotificationStream
```

Handle of a discovered notification stream: readiness, the discovered URL and an idempotent `close()`.

| Member | Type | Description |
| --- | --- | --- |
| `close()` | void | Stop the subscription (idempotent); later errors/messages are ignored. |
| `readonly ready` | Promise<void> | Resolves on the first `open`, rejects on discovery/EventSource failure. |
| `readonly streamUrl` | string \| undefined | The discovered stream URL; undefined until discovery completed. |

### RestconfNotificationStreamOptions

`@public` · Interface

```ts
export interface RestconfNotificationStreamOptions
```

Options for `createRestconfNotificationStream`: origin, RESTCONF root, discovery fetch, stream/encoding selection, EventSource factory and message callback.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | Origin of the server, e.g. `https://host`. |
| `createEventSource?` | (url: string) => EventSource | EventSource factory; defaults to the browser global when present. |
| `encoding?` | "xml" \| "json" | Requested encoding of the stream access entry; default `json`. |
| `fetchImpl?` | typeof fetch | Fetch implementation used for the stream discovery; falls back to `globalThis.fetch` at call time. |
| `onNotification?` | (notification: { data: string; }) => void | One callback per SSE message; the payload stays the raw `data` text. |
| `onStateChange?` | (state: RestconfStreamState) => void | Lifecycle states: connecting → open, reconnecting between retries, closed once. |
| `query?` | RestconfStreamQuery | Appended to the discovered stream location; validated synchronously. |
| `reconnect?` | RestconfReconnectOptions | Reconnect pacing (capped exponential). |
| `restconfRoot?` | string | RESTCONF root appended to the origin for discovery; default `/restconf`. |
| `signal?` | AbortSignal | Aborting stops the subscription and closes the source. |
| `stream?` | string | Stream name from `ietf-restconf-monitoring`; default `NETCONF`. |
| `withCredentials?` | boolean | Forwarded to the default browser `EventSource` factory (cookie sessions); hosts providing `createEventSource` control it themselves. |

### RestconfQueryParameters

`@public` · Interface

```ts
export interface RestconfQueryParameters
```

RESTCONF query parameters (RFC 8040 §4.8), typed so a typo or a parameter on the wrong method is refused client-side. Vendor parameters must carry an `x-` prefix (RFC 8040 §4.8 recommends prefixing server extensions).

| Member | Type | Description |
| --- | --- | --- |
| `"start-time"?` | string | Time-range start (RFC 8040 §4.8). |
| `"stop-time"?` | string | Time-range stop (RFC 8040 §4.8). |
| `"with-defaults"?` | "report-all" \| "report-all-tagged" \| "trim" \| "explicit" | Default-value reporting mode (report-all/report-all-tagged/trim/explicit). |
| `"with-origin"?` | boolean | Report data origin (RFC 8040 §4.8). |
| `[vendor: `x-${string}`]: string \| number \| boolean;` | — | Vendor query parameter (must carry an `x-` prefix). |
| `content?` | "config" \| "nonconfig" \| "all" | Config/nonconfig/all selector (RFC 8040 §4.8). |
| `depth?` | number \| "unbounded" | Subtree depth, or `unbounded`. |
| `fields?` | string | Field-selection expression (RFC 8040 §4.8). |
| `filter?` | string | Filter expression (RFC 8040 §4.8). |
| `insert?` | "first" \| "last" \| "before" \| "after" | List-insert position (first/last/before/after). |
| `point?` | string | Target point for insert/delete (RFC 8040 §4.8). |

### RestconfReconnectOptions

`@public` · Interface

```ts
export interface RestconfReconnectOptions
```

Backoff tuning for notification-stream re-subscription: first wait and ceiling.

| Member | Type | Description |
| --- | --- | --- |
| `delayMs?` | number | First wait before re-subscribing; default 500 ms. |
| `maxDelayMs?` | number | Ceiling for the doubling wait; default 30 s. |

### RestconfRetryOptions

`@public` · Interface

```ts
export interface RestconfRetryOptions
```

Retry policy for sends: total tries and a doubling base wait.

| Member | Type | Description |
| --- | --- | --- |
| `attempts?` | number | Total tries; default 1 (no retry). |
| `backoffMs?` | number | Base wait between tries, doubling each time; default 0. |

### RestconfRpcRequest

`@public` · Interface

```ts
export interface RestconfRpcRequest
```

A built RFC 8040 JSON RPC request — POST, yang-data content type, optional body.

| Member | Type | Description |
| --- | --- | --- |
| `body?` | Record<string, unknown> | Optional RPC input resource (absent for parameterless RPCs). |
| `headers` | { "Content-Type": "application/yang-data+json"; Accept: "application/yang-data+json"; } | Content-Type and Accept headers (yang-data+json). |
| `method` | "POST" | Always `POST`. |
| `path` | string | RESTCONF RPC path (module-qualified). |

### RestconfSendOptions

`@public` · Interface

```ts
export interface RestconfSendOptions
```

Per-call sending overrides: conditional headers (`If-Match`, …), a signal replacing the base one, and a timeout (§203).

| Member | Type | Description |
| --- | --- | --- |
| `headers?` | Readonly<Record<string, string>> | Extra per-call headers. |
| `signal?` | AbortSignal | Per-call abort signal. |
| `timeoutMs?` | number | Per-call request timeout in milliseconds; exceeding it rejects with a `TimeoutError` (and retries idempotent requests while attempts remain). |

### RestconfStreamQuery

`@public` · Interface

```ts
export interface RestconfStreamQuery
```

Stream query parameters (RFC 8040 §4.8, §6.3.1 — MAY-supported by the server).

| Member | Type | Description |
| --- | --- | --- |
| `filter?` | string | Boolean notification filter; server-specific syntax, only checked non-empty. |
| `startTime?` | string | Replay buffer start time (RFC 3339-ish; must parse). |
| `stopTime?` | string | Replay buffer stop time (RFC 3339-ish; must parse). |

### RestconfSubscription

`@public` · Interface

```ts
export interface RestconfSubscription
```

A live subscription: `ready`, current id/URI and an idempotent `close()`.

| Member | Type | Description |
| --- | --- | --- |
| `close()` | void | Stop the subscription (idempotent): aborts the GET and calls delete-subscription. |
| `readonly ready` | Promise<void> | Resolves on the first open; rejects on an establish/GET failure of the first attempt; resolves on close before the first open. |
| `readonly subscriptionId` | number \| undefined | Current subscription identifier; undefined before the first establish. |
| `readonly uri` | string \| undefined | Current subscription URI; undefined before the first establish. |

### RestconfSubscriptionOptions

`@public` · Interface

```ts
export interface RestconfSubscriptionOptions
```

Options for {@link createRestconfSubscription} — client, stream, filter, replay/stop times, encoding and handlers.

| Member | Type | Description |
| --- | --- | --- |
| `client` | import("./client.js").RestconfClient | Client used for establish-subscription and delete-subscription. |
| `credentials?` | RequestCredentials | Cookie/session credentials forwarded to the subscription GET. |
| `encoding?` | string | Requested encoding identityref; absent = the RPC's own encoding. |
| `fetchImpl?` | typeof fetch | Fetch implementation for the subscription GET; falls back to `globalThis.fetch`. |
| `filter?` | EstablishSubscriptionFilter | Filter applied to the stream; absent = no filter. |
| `headers?` | import("./client.js").RestconfHeaderSource | Extra headers for the subscription GET: static record or per-connection provider. |
| `onError?` | (error: unknown) => void | Errors surfaced here: establish failures, 409 conflicts, delete failures (except an idempotent no-such-subscription). |
| `onNotification?` | (notification: { data: string; }) => void | One callback per SSE frame; the payload stays the raw `data` text. |
| `onStateChange?` | (state: RestconfSubscriptionState) => void | Lifecycle states: connecting → open, reconnecting between lost sessions, closed once. |
| `onStateChangeNotification?` | (notification: SubscriptionStateChangeNotification) => void | Application state-change notifications (RFC 8639 §2.7) surfaced separately from raw event records; never delivered via `onNotification`. |
| `reconnect?` | { delayMs?: number; maxDelayMs?: number; } | Reconnect pacing (capped exponential) for lost sessions. |
| `replayStartTime?` | string | Replay request: event records at or after this time. |
| `restconfRoot?` | string | RESTCONF root for the RPCs; default `/restconf`. |
| `signal?` | AbortSignal | Aborting runs the full cleanup (GET abort + delete-subscription). |
| `stopTime?` | string | Time after which notification messages must not be sent. |
| `stream` | string | Event stream to subscribe against. |

### SchemaMountEntry

`@public` · Interface

```ts
export interface SchemaMountEntry
```

One /schema-mounts "mount-point" entry, keyed `module:label` in the result.

| Member | Type | Description |
| --- | --- | --- |
| `config?` | boolean | RFC 8528 §3.2 "config" leaf; absent = true (consumed by the provider). |
| `kind` | "inline" \| "shared-schema" | `inline` \| `shared-schema` — exactly one, per the choice in the model. |
| `label` | string | YANG identifier of the mount point label. |
| `module` | string | YANG identifier of the module that defines the mount point. |
| `parentReferences?` | readonly string[] | RFC 8528 §4: XPath 1.0 expressions, shared-schema only; absent = no graft. |

### SchemaMountsResult

`@public` · Interface

```ts
export interface SchemaMountsResult
```

Parsed /schema-mounts payload: prefix map plus per-entry records.

| Member | Type | Description |
| --- | --- | --- |
| `entries` | Readonly<Record<string, SchemaMountEntry>> | Entries keyed `module:label` (the list's key). |
| `namespaces` | Readonly<Record<string, string>> | Prefix → URI from the /schema-mounts "namespace" list (complete pairs only). |

### SchemaRevisionMismatch

`@public` · Interface

```ts
export interface SchemaRevisionMismatch
```

One module whose revision differs between the precompiled bundle and the device YANG Library.

| Member | Type | Description |
| --- | --- | --- |
| `kind` | "different-revision" \| "only-in-schema" \| "only-in-library" | Mismatch kind (different-revision / only-in-schema / only-in-library). |
| `libraryRevision?` | string \| undefined | Revision the device's YANG Library reports, if any. |
| `name` | string | Module name carrying the mismatch. |
| `schemaRevision?` | string \| undefined | Revision the precompiled bundle carries, if any. |

### SourceLocation

`@public` · Interface

```ts
export interface SourceLocation
```

Source position of a YANG construct, in characters and in 1-based line/column.

| Member | Type | Description |
| --- | --- | --- |
| `column` | number | 1-based column number. |
| `line` | number | 1-based line number. |
| `offset` | number | Byte offset of the statement in the source text. |

### SubscribedNotificationStream

`@public` · Interface

```ts
export interface SubscribedNotificationStream
```

One stream offered by the server (RFC 8639 §4 — leaves of the `stream` list).

| Member | Type | Description |
| --- | --- | --- |
| `description?` | string | Human-readable description, when the server carries one. |
| `name` | string | Stream name (list key). |
| `replayLogAgedTime?` | string | Replay log aged time (RFC 3339-ish), when the server carries one. |
| `replayLogCreationTime?` | string | Replay log creation time (RFC 3339-ish), when the server carries one. |
| `replaySupport?` | boolean | Server offers replay support (leaf present and not `false`). |

### SubscriptionStateChangeNotification

`@public` · Interface

```ts
export interface SubscriptionStateChangeNotification
```

An application state-change notification surfaced by `createRestconfSubscription`.

| Member | Type | Description |
| --- | --- | --- |
| `data` | Record<string, unknown> | The decoded payload (bare member names). |
| `eventTime` | string | Event time carried by the wrapper. |
| `type` | SubscriptionStateChangeType | The state-change kind, derived from the module-qualified payload member. |

### ValidationIssue

`@public` · Interface

```ts
export interface ValidationIssue
```

One validation finding.

| Member | Type | Description |
| --- | --- | --- |
| `code` | ValidationIssueCode | Machine-readable issue code. |
| `message` | string | Human-readable issue message. |
| `path` | string | Schema path of the offending node. |

### WatchYangLibraryOptions

`@public` · Interface

```ts
export interface WatchYangLibraryOptions
```

Options for {@link watchYangLibrary}.

| Member | Type | Description |
| --- | --- | --- |
| `initialId?` | string | Id the host saw when it compiled; without it the first poll establishes the baseline silently. |
| `intervalMs?` | number | Poll interval; default 60 000, clamped to at least 1 000. |
| `libraryResource?` | string | `'auto'` (default) detects the flavour first; an explicit flavour skips detection. |
| `onChange` | (change: { previous: string; current: string; flavour: LibraryFlavour; }) => void | Fires only on a later difference; `flavour` is the flavour of the new read. |
| `onError?` | (error: unknown) => void | Failed polls land here; the baseline is kept and no change is reported. |
| `restconfRoot?` | string | RESTCONF root; default `/restconf`. |
| `signal?` | AbortSignal | Abort to stop polling. |
| `trigger?` | WatchYangLibraryTrigger \| false | Notification trigger; absent or `false` keeps plain polling, an object opts in. |

### WatchYangLibraryTrigger

`@public` · Interface

```ts
export interface WatchYangLibraryTrigger
```

Opt-in notification trigger: subscribe through `createRestconfNotificationStream` to the NETCONF stream and re-read the id at once when a library notification arrives. The payload is never trusted — every matching notification triggers a fresh read and the usual compare runs. Discovery failure degrades to plain polling silently; `false` disables the trigger explicitly.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | Origin of the server, e.g. `https://host`. |
| `createEventSource?` | (url: string) => EventSource | EventSource factory; defaults to the browser global when present. |
| `encoding?` | "xml" \| "json" | Requested encoding of the stream access entry; default `json`. |
| `fetchImpl?` | typeof fetch | Fetch implementation used for stream discovery; falls back to `globalThis.fetch` at call time. |
| `notifications?` | readonly string[] | Bare notification names to react to; default both library notifications. |
| `restconfRoot?` | string | RESTCONF root appended to the origin for discovery; default `/restconf`. |

### YangCompilerOptions

`@public` · Interface

```ts
export interface YangCompilerOptions
```

Options for `compileYangModules`: enabled feature identifiers and an untrusted-module resource budget.

| Member | Type | Description |
| --- | --- | --- |
| `budget?` | { maxSchemaNodes?: number; } | Resource budget for untrusted modules; expansion stops with one `budget-exceeded` diagnostic when tripped. |
| `enabledFeatures?` | ReadonlySet<string> | Feature identifiers use the declaring module name, e.g. `ietf-interfaces:arbitrary-names`. |

### YangFieldSpec

`@public` · Interface

```ts
export interface YangFieldSpec
```

The rendering spec for one addressed path — widget, label, help, constraints and verdict — consumed by the React layer.

| Member | Type | Description |
| --- | --- | --- |
| `choice?` | FormChoice | Choice only: the §7.9 metadata (cases, required, defaultCase). |
| `help?` | string | Optional longer help text. |
| `inputmode?` | "numeric" \| "decimal" | Field only (text): numeric for int64/uint64, decimal for decimal64. |
| `label` | string | Human-readable label. |
| `max?` | number | Field only (number): effective max — see `min` for the intersection rule. Omitted under the same conditions. |
| `maxLength?` | number | Effective single-interval max length (omitted when multi-interval/unparsable/over 2^53). |
| `min?` | number | Field only (number): effective min/max — intersection of every single-interval range layer, clamped to the builtin bounds. Omitted when any layer is multi-interval, unparsable or inverted. |
| `minLength?` | number | Field only (text, string): effective single-interval length intersection. Omitted when any layer is multi-interval, unparsable or a bound exceeds 2^53. Binary carries none — its length unit is octets, not characters. |
| `multiple?` | boolean | Field only: a leaf-list (one value per instance; the host mounts one balise per entry). |
| `offersNone?` | boolean | Choice only: a non-required choice offers an explicit "none" (deselect). |
| `options?` | readonly FormOption[] | Field only: enum/bit options (radio-group / select / checkbox-group), bits ordered by RFC 6991 position. |
| `path` | string | The addressed path — a FormField.path or a FormModel.choices[].path. |
| `pattern?` | string | Field only (text): the TRANSLATED JS regex — set only with exactly one non-inverted, translatable pattern. The authoritative check stays `validateFormValue`. |
| `readOnly` | boolean | True when the field is read-only. |
| `reason?` | string | Unsupported only: why the spec cannot render. |
| `required` | boolean | True when the field must be present. |
| `step?` | number | Field only (number): always 1. |
| `target` | "field" \| "choice" | "field" = a leaf/leaf-list; "choice" = a choice registry entry. |
| `widget` | YangWidget | Native widget the spec maps to. |
| `yangType?` | string | Field only: the resolved YANG type. |

### YangFieldSpecOptions

`@public` · Interface

```ts
export interface YangFieldSpecOptions
```

Options for the `yangFieldSpec` builder — currently just the radio-vs-select threshold.

| Member | Type | Description |
| --- | --- | --- |
| `radioThreshold?` | number | Enum/case count at or below which a radio-group wins over a select (default 4). |

### YangJsonToDocumentOptions

`@public` · Interface

```ts
export interface YangJsonToDocumentOptions
```

Options for {@link yangJsonToDocument}.

| Member | Type | Description |
| --- | --- | --- |
| `document` | Document | An almost-empty Document whose documentElement the adapter replaces. |

### YangLibraryId

`@public` · Interface

```ts
export interface YangLibraryId
```

A device's YANG Library identity: the id leaf plus the flavour that produced it.

| Member | Type | Description |
| --- | --- | --- |
| `flavour` | LibraryFlavour | Payload flavour (yang-library / modules-state). |
| `id` | string | Opaque inventory id (revision or content hash). |

### YangLibraryInventory

`@public` · Interface

```ts
export interface YangLibraryInventory
```

Modules and submodules of an ietf-yang-library payload (RFC 7895 / RFC 8525).

| Member | Type | Description |
| --- | --- | --- |
| `modules` | YangLibraryModuleEntry[] | Implement/import module entries from the payload. |
| `submodules` | YangLibraryModuleEntry[] | RFC 8525 nested `submodule` lists; empty for RFC 7895 payloads. |

### YangLibraryModuleEntry

`@public` · Interface

```ts
export interface YangLibraryModuleEntry
```

One module row of an ietf-yang-library payload (RFC 7895 / RFC 8525).

| Member | Type | Description |
| --- | --- | --- |
| `conformance?` | "implement" \| "import" | RFC 7895 conformance-type; `import` modules still load for compilation. |
| `deviations?` | readonly string[] | Deviation module names referenced by this entry. |
| `features?` | readonly string[] | Feature names the server supports for this module (unqualified — the declaring module is the entry's). |
| `location?` | string \| readonly string[] | URL for fetching the module's YANG source, if the server advertises one. |
| `name` | string | Module identifier as published by the library (matched against imports). |
| `namespace?` | string | Module namespace (absent = unspecified). |
| `revision?` | string | Module revision (absent = unspecified). |
| `schema?` | string | RFC 7895 `schema` leaf: URL for the XML-format schema resource. |

### YangModule

`@public` · Interface

```ts
export interface YangModule extends YangStatement
```

A parsed `module` or `submodule` statement — the top-level unit of a YANG library.

| Member | Type | Description |
| --- | --- | --- |
| `argument` | string | Module or submodule name. |
| `keyword` | "module" \| "submodule" | Always `module` or `submodule`. |

### YangModuleLoader

`@public` · Interface

```ts
export interface YangModuleLoader
```

The host controls where sources come from (bundled text, IndexedDB, fetch, etc.).

| Member | Type | Description |
| --- | --- | --- |
| `loadModule(name` | string, revision?: string): Promise<YangDocument \| readonly YangDocument[] \| undefined> | Load a module by name (revision optional); undefined = not found. |
| `loadSubmodule?(name` | string, revision?: string): Promise<YangDocument \| readonly YangDocument[] \| undefined> | Load a submodule by name (revision optional); undefined = not found. |

### YangModuleSet

`@public` · Interface

```ts
export interface YangModuleSet
```

The resolved closure: roots, modules, submodules and diagnostics — the input to {@link compileYangModules}.

| Member | Type | Description |
| --- | --- | --- |
| `diagnostics` | readonly ModuleSetDiagnostic[] | Non-fatal resolution findings (missing modules, cycles, budget trips). |
| `modules` | readonly YangModule[] | Resolved primary modules (closure, deduplicated). |
| `roots` | readonly YangModule[] | Pre-parsed root modules (arrive from the caller; do not count against the loader budget). |
| `submodules` | readonly YangModule[] | Resolved submodules (closure, deduplicated). |

### YangPatchEdit

`@public` · Interface

```ts
export interface YangPatchEdit
```

One RFC 8072 §3 edit.

| Member | Type | Description |
| --- | --- | --- |
| `editId` | string | Unique within the patch (RFC 8072 §3). |
| `operation` | YangPatchOperation | RFC 8072 §3 edit operation. |
| `point?` | string | Required for insert\|move with where before\|after; refused otherwise. |
| `target` | string | Absolute (datastore) or child-relative (configuration) target path expression. |
| `value?` | Record<string, unknown> | Required for create\|merge\|replace\|insert; refused for delete\|move\|remove. |
| `where?` | YangPatchWhere | Only for insert\|move; defaults to last on the wire when omitted. |

### YangPatchOptions

`@public` · Interface

```ts
export interface YangPatchOptions
```

Options for {@link createRestconfYangPatchRequest}.

| Member | Type | Description |
| --- | --- | --- |
| `comment?` | string | Optional audit comment echoed back in the status. |
| `patchId` | string | Audit identifier echoed back in the status (RFC 8072 §3); required. |
| `restconfRoot?` | string | RESTCONF root prefix (default `/restconf`). |
| `targetPath?` | readonly YangPathSegment[] | Configuration-resource path; empty (default) targets the datastore root. |

### YangPatchRequest

`@public` · Interface

```ts
export interface YangPatchRequest
```

A fully-formed yang-patch request ready to hand to the RESTCONF client.

| Member | Type | Description |
| --- | --- | --- |
| `body` | Record<string, unknown> | Fully-formed RFC 8072 patch body. |
| `headers` | { "Content-Type": "application/yang-patch+json"; Accept: "application/yang-patch-status+json"; } | Content-Type and Accept headers (yang-patch+json / yang-patch-status+json). |
| `method` | "PATCH" | Always `PATCH`. |
| `path` | string | RESTCONF yang-patch path (module-qualified). |

### YangPatchStatus

`@public` · Interface

```ts
export interface YangPatchStatus
```

Parsed RFC 8072 yang-patch-status reply.

| Member | Type | Description |
| --- | --- | --- |
| `edits` | readonly YangPatchStatusEdit[] | Per-edit outcomes in reply order. |
| `globalErrors` | readonly YangPatchStatusError[] | Reply-level errors (outside any edit). |
| `ok` | boolean | True when every edit succeeded and no global errors remain. |
| `patchId` | string \| undefined | Audit identifier echoed back (undefined when the reply omits it). |

### YangPatchStatusEdit

`@public` · Interface

```ts
export interface YangPatchStatusEdit
```

Per-edit outcome from a yang-patch-status reply.

| Member | Type | Description |
| --- | --- | --- |
| `editId` | string | Edit identifier from the patch (echoed back). |
| `errors` | readonly YangPatchStatusError[] | Per-edit errors (empty when ok). |
| `ok` | boolean | True when the edit succeeded. |

### YangPatchStatusError

`@public` · Interface

```ts
export interface YangPatchStatusError
```

One error reported by a yang-patch-status reply.

| Member | Type | Description |
| --- | --- | --- |
| `errorMessage?` | string | RFC 8040 §7 error-message (optional). |
| `errorPath?` | string | RFC 8040 §7 error-path (optional). |
| `errorTag?` | string | RFC 8040 §7 error-tag (optional). |
| `errorType?` | string | RFC 8040 §7 error-type (optional). |

### YangPathKey

`@public` · Interface

```ts
export interface YangPathKey
```

One list key: its YANG identifier and scalar value.

| Member | Type | Description |
| --- | --- | --- |
| `name` | string | Key leaf name. |
| `value` | RestconfScalar | Key leaf value. |

### YangPathSegment

`@public` · Interface

```ts
export interface YangPathSegment
```

One segment of a YANG path: node name, declaring module, list keys and (for leaf-lists) the instance value.

| Member | Type | Description |
| --- | --- | --- |
| `keys?` | readonly YangPathKey[] | List keys in the order declared by the YANG key statement. |
| `leafListValue?` | RestconfScalar | Leaf-list instance value, when this segment identifies one instance. |
| `module` | string | Module that defines this data node. |
| `name` | string | YANG identifier. |

### YangStatement

`@public` · Interface

```ts
export interface YangStatement
```

One parsed YANG construct: a keyword, an optional argument and its child statements.

| Member | Type | Description |
| --- | --- | --- |
| `argument?` | string | Statement argument (e.g. the node name), when the statement carries one. |
| `children` | YangStatement[] | Child statements in declaration order. |
| `keyword` | string | Statement keyword (e.g. `leaf`, `container`, `module`). |
| `location` | SourceLocation | Source location of the statement. |

### YangXPathEvaluationOptions

`@public` · Interface

```ts
export interface YangXPathEvaluationOptions
```

Options for XPath evaluation against a jail plus graft: node, function library and the synthetic transport wrapper.

| Member | Type | Description |
| --- | --- | --- |
| `functions?` | Record<string, XPathFunction> \| ((name: string, namespace: string \| null) => XPathFunction \| null \| undefined) | Host-provided XPath functions (record or resolver). |
| `node` | Node | The DOM node the expression evaluates against. |
| `virtualRoot?` | Element | RFC 8528 §4 (option 1): the synthetic transport wrapper injected around a jail plus its graft. When set, absolute paths anchor at this element and upward steps traverse it — the wrapper is the XPath root, not the document. Divergences vs a plain document evaluation: `/` denotes the wrapper (`name(/)` returns its name); `/*` counts the wrapper's top-level nodes (jail root + graft), not a single document element; parent/ancestor axes stop at the wrapper. |

## Type aliases

### AccessibleTreeContext

`@public` · TypeAlias

```ts
export type AccessibleTreeContext = "datastore-config" | "datastore-state" | "notification" | "rpc-input" | "rpc-output" | "action-input" | "action-output";
```

RFC 7950 section 6.4.1 accessible trees. Datastore contexts differ only in whether `config false` state nodes stay visible; operation and notification contexts are fictional trees holding just the operation node and its scope.

### ActiveCases

`@public` · TypeAlias

```ts
export type ActiveCases = ReadonlyMap<string, string | undefined>;
```

Selected active case per choice schema path (RFC 7950 §7.9); `undefined`/absent/"" = nothing active.

### CandidateDomain

`@public` · TypeAlias

```ts
export type CandidateDomain = "enum" | "bits" | "boolean" | "none";
```

The finite domain a candidate list comes from: enum, bits, boolean, or none (free-form).

### CandidateStatus

`@public` · TypeAlias

```ts
export type CandidateStatus = "allowed" | "blocked" | "indeterminate";
```

Verdict of one candidate value: allowed, blocked, or indeterminate (unevaluable).

### ConstraintStatus

`@public` · TypeAlias

```ts
export type ConstraintStatus = "met" | "unmet" | "indeterminate";
```

Outcome of a single `must`/`when` constraint: met, unmet, or indeterminate (mount-point boundary or cancellation).

### EstablishSubscriptionFilter

`@public` · TypeAlias

```ts
export type EstablishSubscriptionFilter = {
    kind: "xpath";
    expression: string;
} | {
    kind: "subtree";
    spec: unknown;
} | {
    kind: "reference";
    name: string;
};
```

Filter forms of RFC 8639 §2.4.2 (within-subscription or by reference).

### FormControlKind

`@public` · TypeAlias

```ts
export type FormControlKind = "text" | "number" | "boolean" | "enum" | "bits" | "unsupported";
```

The native control a field maps to: text, number, boolean, enum, bits, or unsupported (free-form fallback).

### FormValidationStatus

`@public` · TypeAlias

```ts
export type FormValidationStatus = "valid" | "invalid" | "indeterminate";
```

Verdict of a field value: valid, invalid, or indeterminate (unevaluable — never silently passed).

### FormValues

`@public` · TypeAlias

```ts
export type FormValues = Readonly<Record<string, unknown>>;
```

One values map: full field paths to values (or list paths to entry-record arrays).

### LibraryFlavour

`@public` · TypeAlias

```ts
export type LibraryFlavour = "yang-library" | "modules-state";
```

Which resource answered: the RFC 8525 `content-id` (yang-library) or the RFC 7895 `module-set-id` (modules-state).

### MountedLibraryFlavour

`@public` · TypeAlias

```ts
export type MountedLibraryFlavour = "yang-library" | "modules-state";
```

Which resource answered: the RFC 8525 `content-id` (yang-library) or the RFC 7895 `module-set-id` (modules-state).

### MountedSchemaCompilation

`@public` · TypeAlias

```ts
export type MountedSchemaCompilation = {
    status: "compiled";
    schema: CompiledYangSchema;
} | {
    status: "unavailable";
    reason: string;
};
```

Outcome of compiling a mounted library: either the compiled schema, or an honest unavailable verdict with its reason.

### PreparedInstanceStatus

`@public` · TypeAlias

```ts
export type PreparedInstanceStatus = "compiled" | "void" | "unavailable";
```

What the jail did with one discovered mount-point instance: compiled, void (nothing to serve), or unavailable (honest reason).

### RestconfDatastore

`@public` · TypeAlias

```ts
export type RestconfDatastore = "ietf-datastores:operational" | "ietf-datastores:running" | "ietf-datastores:intended" | (string & {});
```

Standard NMDA datastores from ietf-datastores, or a module-qualified extension identity.

### RestconfExecutableRequest

`@public` · TypeAlias

```ts
export type RestconfExecutableRequest = RestconfDataRequest | RestconfRpcRequest;
```

A request either builder produces (data CRUD/HEAD or RPC POST).

### RestconfHeaderSource

`@public` · TypeAlias

```ts
export type RestconfHeaderSource = Readonly<Record<string, string>> | ((request: {
    method: string;
    path: string;
}) => Readonly<Record<string, string>> | Promise<Readonly<Record<string, string>>>);
```

Extra headers: static record or a per-request provider callback.

### RestconfNotificationErrorCode

`@public` · TypeAlias

```ts
export type RestconfNotificationErrorCode = "invalid-json" | "missing-wrapper" | "missing-event-time" | "invalid-event-time" | "missing-body" | "ambiguous-body" | "invalid-body-name" | "invalid-body-value" | "missing-document" | "unknown-notification" | "invalid-body";
```

Machine-readable identities of notification-parse failures — invalid JSON, missing/ambiguous wrapper, bad event time or body, unknown notification.

### RestconfResourceData

`@public` · TypeAlias

```ts
export type RestconfResourceData = Record<string, unknown> | number | boolean | string | readonly unknown[];
```

RFC 7951 value of one data resource's own node: a record of children for container/list resources, a scalar (or an array of scalars) when a top-level leaf or leaf-list is itself the resource (RFC 8040 PUT/PATCH targets any data resource, not only containers).

### RestconfScalar

`@public` · TypeAlias

```ts
export type RestconfScalar = string | number | bigint | boolean;
```

A scalar value usable in a YANG path key — string, number, bigint or boolean.

### RestconfStreamState

`@public` · TypeAlias

```ts
export type RestconfStreamState = "connecting" | "open" | "reconnecting" | "closed";
```

§204 — RESTCONF notification streams over EventSource (RFC 8040 §6). The stream location is discovered from `ietf-restconf-monitoring:restconf-state` (with or without the module prefix), an `EventSource` implementation the host provides (or the browser global) subscribes, and the wrapper keeps a capped exponential reconnect running until `close()` (or the signal) releases it. SSE payload decoding stays with the host: notifications are handed over raw (`{ data }`).

### RestconfSubscriptionState

`@public` · TypeAlias

```ts
export type RestconfSubscriptionState = "connecting" | "open" | "reconnecting" | "closed";
```

Lifecycle states of a subscription GET (same vocabulary as the notification stream).

### SchemaNodeKind

`@public` · TypeAlias

```ts
export type SchemaNodeKind = "container" | "list" | "leaf" | "leaf-list" | "choice" | "case" | "anydata" | "anyxml";
```

The eight data-node kinds the compiler recognizes (containers, lists, leaves, choices and their leaves).

### SubscribedNotificationError

`@public` · TypeAlias

```ts
export type SubscribedNotificationError = "dscp-unavailable" | "encoding-unsupported" | "filter-unsupported" | "insufficient-resources" | "no-such-subscription" | "replay-unsupported";
```

RFC 8650 §3.3 Table 1 — general subscription error identities (event streams, first cut).

### SubscriptionRpcClient

`@public` · TypeAlias

```ts
export type SubscriptionRpcClient = {
    send(request: import("./client.js").RestconfExecutableRequest): Promise<{
        status: number;
        json(): Promise<unknown>;
    }>;
};
```

Structural client used by the subscription RPCs (establish/modify/delete).

### SubscriptionStateChangeType

`@public` · TypeAlias

```ts
export type SubscriptionStateChangeType = (typeof SUBSCRIPTION_STATE_CHANGE_TYPES)[number];
```

Application state-change notification identities of RFC 8639 §2.7 — delivered in their own SSE messages.

### ValidationIssueCode

`@public` · TypeAlias

```ts
export type ValidationIssueCode = "too-few-elements" | "too-many-elements" | "missing-key" | "duplicate-key" | "missing-mandatory" | "missing-choice" | "unique-violation" | "leafref-dangling" | "instance-identifier-invalid" | "instance-identifier-dangling" | "must-unmet" | "when-unexpected-node" | "schema-mount-void" | "pending.schema-mount-unavailable" | "pending.schema-mount-cycle" | "pending.schema-mount-boundary" | "cancelled";
```

Machine-readable reason for a validation issue.

### YangDocument

`@public` · TypeAlias

```ts
export type YangDocument = YangModule | string;
```

A root of the resolution: either a parsed module/submodule or its source text (loaded via the host's loader).

### YangPatchOperation

`@public` · TypeAlias

```ts
export type YangPatchOperation = "create" | "delete" | "insert" | "merge" | "move" | "replace" | "remove";
```

RFC 8072 §3 patch operations.

### YangPatchWhere

`@public` · TypeAlias

```ts
export type YangPatchWhere = "before" | "after" | "first" | "last";
```

Anchor point for insert|move edits (RFC 8072 §3).

### YangWidget

`@public` · TypeAlias

```ts
export type YangWidget = "switch" | "presence" | "radio-group" | "select" | "checkbox-group" | "number" | "text" | "unsupported";
```

The native widget a YANG field maps to — switch, presence, radio-group, select, checkbox-group, number, text, or unsupported.

## Functions

### activeCaseFields

`@public` · Function

```ts
export declare function activeCaseFields(model: FormModel, selected?: ActiveCases): FormField[];
```

The fields to render for the current case selection: always-on fields plus the fields of each selected case. An unknown choice path or case name is a binding bug and throws (fail loudly instead of silently hiding fields).

Returns the fields active under the given case selections.

| Parameter | Description |
| --- | --- |
| `model` | The form model to filter. |
| `selected` | Choice path → case name selections; absent = no selections (always-on fields only). |

**Returns:** The fields active under the given case selections.

```ts
const active = activeCaseFields(model, new Map([['gate', 'open']]));
```

### activeRequiredValues

`@public` · Function

```ts
export declare function activeRequiredValues(model: FormModel, selected?: ActiveCases): string[];
```

Required value paths for the current selection: always-required fields (mandatory, list keys) plus the mandatory leaves of the selected cases' own `requiredFieldPaths` (RFC 7950 §7.9: only the active case's mandatory leaves must be present).

| Parameter | Description |
| --- | --- |
| `model` | The form model to read. |
| `selected` | Choice path → case name selections; absent = no selections. |

**Returns:** Required value paths: always-required fields plus the selected cases' mandatory leaves.

### buildAccessibleTree

`@public` · Function

```ts
export declare function buildAccessibleTree(schema: CompiledYangSchema, instance: Document, options: AccessibleTreeOptions): AccessibleTree;
```

Build the accessible (config/state-filtered) XML tree for a context — datastore, RPC scope or operation — rooted at a synthetic wrapper.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema whose mount points and state filtering drive the tree. |
| `instance` | The XML `Document` to filter. |
| `options` | The context (datastore-config, datastore-state, RPC scope or operation) to build. |

**Returns:** The filtered tree plus its synthetic context node.

### buildRestconfFields

`@public` · Function

```ts
export declare function buildRestconfFields(selections: readonly string[]): string;
```

Build a RFC 8040 §4.8.3 `fields` expression from a list of selections (paths or sub-selectors).

| Parameter | Description |
| --- | --- |
| `selections` | Field paths or sub-selectors to join. |

**Returns:** The `fields` expression value.

### canonicalFormOf

`@public` · Function

```ts
export declare function canonicalFormOf(field: FormField, value: unknown): string | undefined;
```

Canonical string form of a field value — the exact form the RESTCONF body carries (or `undefined` when unevaluable).

Renders a value in the canonical on-the-wire form for `field` (e.g. bits as a space-separated list).

| Parameter | Description |
| --- | --- |
| `field` | The form field whose value is rendered. |
| `value` | The raw value to render. |

**Returns:** The canonical wire form, or `undefined` when the value cannot be evaluated.

```ts
const wire = canonicalFormOf(field, value);
```

### compileInputsFromInventory

`@public` · Function

```ts
export declare function compileInputsFromInventory(inventory: YangLibraryInventory): InventoryCompileInputs;
```

Turn a device inventory into the compiler's inputs: the `enabledFeatures` set (one `module:feature` key per listed feature of each implement entry — unqualified feature names are attributed to the entry's module, so a feature defined in an included submodule is keyed by the parent module) and the deviation module names to load alongside the implement modules. Loading itself is the host's job: the names are answered, never fetched.

| Parameter | Description |
| --- | --- |
| `inventory` | The library inventory to derive compiler inputs from. |

**Returns:** The enabled-features set and deviation module names.

### compileMountedSchema

`@public` · Function

```ts
export declare function compileMountedSchema(inventory: YangLibraryInventory, options: CompileMountedSchemaOptions): Promise<MountedSchemaCompilation>;
```

Fetch and compile a mounted YANG library — inline or shared-schema — with an honest cache keyed by rule (c).

| Parameter | Description |
| --- | --- |
| `inventory` | The library inventory produced by `yangLibraryInventory`. |
| `options` | Base URL, mount kind, honest cache id and fetch injection. |

**Returns:** The compilation result (compiled schema or honest failure status).

### compileYangModules

`@public` · Function

```ts
export declare function compileYangModules(moduleSet: YangModuleSet, options?: YangCompilerOptions): CompiledYangSchema;
```

Compile a resolved module set into a {@link CompiledYangSchema} — the single entry point of the YANG pipeline.

Compiles a resolved module set into a `CompiledYangSchema` ready for validation and forms. Inspect `schema.diagnostics` before relying on it.

| Parameter | Description |
| --- | --- |
| `moduleSet` | The resolved module set to compile. |
| `options` | Enabled feature identifiers and an untrusted-module resource budget. |

**Returns:** The compiled schema; inspect `schema.diagnostics` before relying on it.

```ts
const schema = compileYangModules(moduleSet);
// inspect schema.diagnostics before relying on the schema
```

### conditionalHeaders

`@public` · Function

```ts
export declare function conditionalHeaders(response: {
    headers: {
        get(name: string): string | null;
    };
}): Record<string, string>;
```

10.1.6 — turn a GET response's ETag/Last-Modified into the conditional edit headers (If-Match / If-Unmodified-Since) that make an edit fail loudly (412) when the resource moved underneath the reader.

| Parameter | Description |
| --- | --- |
| `response` | The GET response whose ETag/Last-Modified headers are read. |

**Returns:** Conditional edit headers (`If-Match` / `If-Unmodified-Since`), empty when neither is present.

### createConstraintEvaluator

`@public` · Function

```ts
export declare function createConstraintEvaluator(schema: CompiledYangSchema, options?: {
    instanceIdentifierStore?: Document;
    virtualRoot?: Element;
}): ConstraintEvaluator;
```

Evaluate compiled `must`/`when` constraints against instance data (typically a tree built with `buildAccessibleTree`). Expressions compile per declaring module prefix map and evaluate with the RFC 7950 function library; failures surface as `indeterminate`, never as silently satisfied constraints.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema whose must/when constraints are evaluated. |
| `options` | Optional instance-identifier store and virtual root for scope resolution. |

**Returns:** A `ConstraintEvaluator` whose `evaluateNode` runs every recorded constraint on an element.

### createFetchEventSource

`@public` · Function

```ts
export declare function createFetchEventSource(options: FetchEventSourceOptions): FetchEventSource;
```

Create a fetch-based EventSource — works where the native `EventSource` cannot (custom headers, credentials, abort).

Creates an EventSource-compatible client over `fetch` (for environments without a native EventSource).

| Parameter | Description |
| --- | --- |
| `options` | URL, optional fetch injection, reconnect policy and cancellation signal. |

**Returns:** An EventSource-compatible client (`addEventListener`, `close`).

```ts
const source = createFetchEventSource({ url: 'http://127.0.0.1:8081/restconf/monitoring/subscribed-notifications' });
```

### createFormModel

`@public` · Function

```ts
export declare function createFormModel(input: CompiledYangSchema | YangModule, options?: FormModelOptions): FormModel;
```

Build framework-neutral form metadata from a compiled schema (§87) or, for compatibility, from a parsed module (compiled on the fly with any supplied `options.modules`). The compiled path carries `uses` expansions, augments, deviations, rpc AND action operations, choice/case structure and the compiler's feature knowledge (feature-gated enum/bit options are dropped); feature-gated nodes survive as `if-feature` pending constraints unless the schema was compiled with an `enabledFeatures` set.

Builds a flat form model (fields, choices, constraints) from a compiled schema or a parsed module — the entry point for generated forms.

| Parameter | Description |
| --- | --- |
| `input` | A compiled schema, or a parsed module (compiled internally with its import closure). |
| `options` | `module` filter (single module) / `modules` import closure for raw-module input. |

**Returns:** Flat form model: fields, choices, operations, completeness.

```ts
const model = createFormModel(schema);
```

### createMountedSchemaCache

`@public` · Function

```ts
export declare function createMountedSchemaCache(): MountedSchemaCache;
```

Map-backed `MountedSchemaCache`; the host owns its lifetime.

**Returns:** A `MountedSchemaCache` backed by an in-memory Map.

### createRestconfActionRequest

`@public` · Function

```ts
export declare function createRestconfActionRequest(operation: FormRpcOperation, parentPath: readonly YangPathSegment[], input?: Record<string, unknown>, restconfRoot?: string, query?: RestconfQueryParameters): RestconfRpcRequest;
```

Build an RFC 8040 action request — POST to the action resource, with the parent path folded in.

| Parameter | Description |
| --- | --- |
| `operation` | The action operation to invoke. |
| `parentPath` | The path of the parent node holding the action. |
| `input` | Optional input object (required when the action declares an input). |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |
| `query` | Optional query parameters. |

**Returns:** The prepared action request.

### createRestconfAddRequest

`@public` · Function

```ts
export declare function createRestconfAddRequest(parentPath: readonly YangPathSegment[], resource: {
    module: string;
    name: string;
    data: RestconfResourceData;
}, restconfRoot?: string, query?: RestconfQueryParameters): RestconfDataRequest;
```

Create a child resource by POSTing it to its parent resource (RFC 8040 §4.4.1).

| Parameter | Description |
| --- | --- |
| `parentPath` | The path of the parent resource. |
| `resource` | The child resource (module, name and data) to create. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |
| `query` | Optional query parameters. |

**Returns:** The prepared POST request.

### createRestconfClient

`@public` · Function

```ts
export declare function createRestconfClient(options: RestconfClientOptions): RestconfClient;
```

Create the client. `baseUrl` is the server origin (or any base the request-builder paths attach to); a request `path` must be usable as a root-relative suffix.

Creates a RESTCONF client bound to a base URL. Pass `fetchImpl` for tests.

| Parameter | Description |
| --- | --- |
| `options` | Base URL, optional fetch injection, retry policy and cancellation signal. |

**Returns:** A RESTCONF client bound to the base URL.

```ts
const client = createRestconfClient({ baseUrl: 'http://127.0.0.1:8081/restconf' });
```

### createRestconfDatastoreRequest

`@public` · Function

```ts
export declare function createRestconfDatastoreRequest(method: RestconfDataRequest["method"], datastore: RestconfDatastore, path?: readonly YangPathSegment[], resource?: {
    module: string;
    name: string;
    data: Record<string, unknown>;
}, query?: RestconfQueryParameters, restconfRoot?: string): RestconfDataRequest;
```

Prepare RFC 8527 datastore operations. HEAD is useful for NMDA capability probing.

| Parameter | Description |
| --- | --- |
| `method` | The HTTP method (HEAD, GET, POST, PUT, PATCH, DELETE). |
| `datastore` | The datastore qualifier (e.g. `ietf-datastores:operational`). |
| `path` | Optional data-node path within the datastore. |
| `resource` | Optional resource to carry in the body (POST/PUT/PATCH). |
| `query` | Optional query parameters. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |

**Returns:** The prepared data request.

### createRestconfDeleteRequest

`@public` · Function

```ts
export declare function createRestconfDeleteRequest(path: readonly YangPathSegment[], restconfRoot?: string, query?: RestconfQueryParameters): RestconfDataRequest;
```

Delete the target data resource (RFC 8040 §4.7).

| Parameter | Description |
| --- | --- |
| `path` | The data resource path to delete. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |
| `query` | Optional query parameters. |

**Returns:** The prepared DELETE request.

### createRestconfGetRequest

`@public` · Function

```ts
export declare function createRestconfGetRequest(path?: readonly YangPathSegment[], restconfRoot?: string, query?: RestconfQueryParameters): RestconfDataRequest;
```

Prepare a GET request for a data resource or collection.

| Parameter | Description |
| --- | --- |
| `path` | The data resource path (empty = the RESTCONF root). |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |
| `query` | Optional query parameters. |

**Returns:** The prepared GET request.

### createRestconfListingRequest

`@public` · Function

```ts
export declare function createRestconfListingRequest(parentPath: readonly YangPathSegment[], list: string, schema: CompiledYangSchema, options?: RestconfListingRequestOptions): RestconfDataRequest;
```

Build an RFC 8040 listing-read request — fields expression owned by the read, depth rides the host query.

| Parameter | Description |
| --- | --- |
| `parentPath` | The path of the parent node holding the list. |
| `list` | The list name to read. |
| `schema` | The compiled schema used to resolve the list node. |
| `options` | Root, content and host query parameters (`fields` is refused — the read owns it). |

**Returns:** The prepared listing-read request.

### createRestconfModuleLoader

`@public` · Function

```ts
export declare function createRestconfModuleLoader(options: RestconfLoaderOptions): YangModuleLoader & {
    inventory: () => Promise<YangLibraryInventory>;
};
```

A YangModuleLoader that discovers the module set from an ietf-yang-library RESTCONF resource and fetches YANG schema sources from each entry's `location` URL or a supplied template. It is a pure adapter: it hands document text to `resolveModuleSet` and never touches the compiler core. The returned object also exposes `inventory()` — the same cached promise `loadModule` uses — so hosts that need features, deviations or revision mismatches (10.2.1, 10.2.2) share one request instead of fetching the library a second time.

| Parameter | Description |
| --- | --- |
| `options` | Base URL, mount kind, fetch injection and schema template. |

**Returns:** A `YangModuleLoader` plus an `inventory()` accessor sharing one cached request.

### createRestconfNmdaProbeRequest

`@public` · Function

```ts
export declare function createRestconfNmdaProbeRequest(restconfRoot?: string): RestconfDataRequest;
```

Probe whether a server exposes the mandatory NMDA operational datastore (RFC 8527 §2).

| Parameter | Description |
| --- | --- |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |

**Returns:** A HEAD request against the operational datastore root.

### createRestconfNotificationStream

`@public` · Function

```ts
export declare function createRestconfNotificationStream(options: RestconfNotificationStreamOptions): RestconfNotificationStream;
```

Open an SSE notification stream against a RESTCONF server — discovery, connection and teardown, with reconnect and query support.

Opens a subscribed-notifications stream against a RESTCONF endpoint.

| Parameter | Description |
| --- | --- |
| `options` | Base URL, stream selection, reconnect policy and cancellation signal. |

**Returns:** The notification stream (events, errors, teardown).

```ts
const stream = createRestconfNotificationStream({ baseUrl: 'http://127.0.0.1:8081' });
```

### createRestconfRpcRequest

`@public` · Function

```ts
export declare function createRestconfRpcRequest(operation: FormRpcOperation, input?: Record<string, unknown>, restconfRoot?: string, query?: RestconfQueryParameters): RestconfRpcRequest;
```

Prepare an RFC 8040 JSON RPC request body; it does not send the request.

| Parameter | Description |
| --- | --- |
| `operation` | The RPC operation to invoke. |
| `input` | Optional input object (required when the RPC declares an input). |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |
| `query` | Optional query parameters. |

**Returns:** The prepared RPC request.

### createRestconfSetRequest

`@public` · Function

```ts
export declare function createRestconfSetRequest(path: readonly YangPathSegment[], resource: {
    module: string;
    name: string;
    data: RestconfResourceData;
}, restconfRoot?: string, query?: RestconfQueryParameters): RestconfDataRequest;
```

Create or replace the target data resource using PUT (RFC 8040 §4.5).

| Parameter | Description |
| --- | --- |
| `path` | The data resource path to create or replace. |
| `resource` | The resource (module, name and data) to carry. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |
| `query` | Optional query parameters. |

**Returns:** The prepared PUT request.

### createRestconfSubscription

`@public` · Function

```ts
export declare function createRestconfSubscription(options: RestconfSubscriptionOptions): RestconfSubscription;
```

§10.3.4.4 — a dynamic subscription: establish (10.3.4.3), then ONE GET on the returned URI through the shared SSE layer (pacing + frame parsing, not the transport). A lost session — transport failure, torn stream, or a 404 — means a NEW establish-subscription (a dynamic subscription ends with its transport session); every attempt goes through the paced scheduler. A 409 on the GET surfaces as `SubscriptionUriInUseError` and is never retried. `close()` aborts the GET and calls delete-subscription; a `no-such-subscription` answer counts as success (the publisher may already have dropped it), any other delete error goes to `onError`.

| Parameter | Description |
| --- | --- |
| `options` | Client, stream, filter, replay/stop times, encoding and handlers. |

**Returns:** A subscription handle (ready, subscriptionId, uri, close).

### createRestconfUpdateRequest

`@public` · Function

```ts
export declare function createRestconfUpdateRequest(path: readonly YangPathSegment[], resource: {
    module: string;
    name: string;
    data: RestconfResourceData;
}, restconfRoot?: string, query?: RestconfQueryParameters): RestconfDataRequest;
```

Merge supplied nodes into an existing data resource using plain PATCH. RESTCONF POST creates a child resource; PATCH is the partial update method.

| Parameter | Description |
| --- | --- |
| `path` | The data resource path to merge into. |
| `resource` | The resource (module, name and data) to merge. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |
| `query` | Optional query parameters. |

**Returns:** The prepared PATCH request.

### createRestconfYangPatchRequest

`@public` · Function

```ts
export declare function createRestconfYangPatchRequest(edits: readonly YangPatchEdit[], options: YangPatchOptions): YangPatchRequest;
```

Build an RFC 8072 yang-patch request from validated edits.

| Parameter | Description |
| --- | --- |
| `edits` | The validated yang-patch edits to carry. |
| `options` | Target path, patch id and comment. |

**Returns:** The prepared yang-patch request.

### deleteRestconfSubscription

`@public` · Function

```ts
export declare function deleteRestconfSubscription(client: SubscriptionRpcClient, options: DeleteSubscriptionOptions): Promise<void>;
```

§10.3.4.5 — POST `{root}/operations/ietf-subscribed-notifications:delete-subscription` (RFC 8639 §4). The input carries only the mandatory `id` leaf; there is no output statement. Errors propagate unchanged — the caller decides (`close()` swallows only an idempotent `no-such-subscription`).

| Parameter | Description |
| --- | --- |
| `client` | The RESTCONF client used to send the delete RPC. |
| `options` | Subscription id and optional RESTCONF root. |

**Returns:** Resolves when the subscription is deleted (or already gone).

### deserializeCompiledSchema

`@public` · Function

```ts
export declare function deserializeCompiledSchema(payload: unknown): CompiledYangSchema;
```

Reverse of {@link serializeCompiledSchema}: validates the envelope strictly and returns the compiled schema. Throws {@link CompiledSchemaFormatError} on any malformed input.

| Parameter | Description |
| --- | --- |
| `payload` | The JSON envelope to validate and revive. |

**Returns:** The revived compiled schema.

### discoverMountPointInstances

`@public` · Function

```ts
export declare function discoverMountPointInstances(schema: CompiledYangSchema, document: Document): DiscoveredMountInstance[];
```

Walk the document in parallel with the schema and collect every mount-point instance. The document element may BE the root (single-root datastores) or a transport wrapper carrying root-shaped children — the wrapper is excluded from the path either way. Choice/case nodes carry no XML element: their members are matched directly, exactly like the jail's subtree stripper. `segments` is `undefined` once an ancestor's keys could not be read: every descendant is still discovered, but its path stays undefined with the ancestor's reason — never a guessed one.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema whose mount points are walked. |
| `document` | The XML `Document` to discover instances in. |

**Returns:** The discovered mount-point instances (segments may be `undefined` with a reason).

### discoverRestconfRoot

`@public` · Function

```ts
export declare function discoverRestconfRoot(options: DiscoverRestconfRootOptions): Promise<string>;
```

Discover the RESTCONF root from the server's host-meta (`/.well-known/host-meta`) — falls back to `/restconf` honestly when discovery is impossible.

| Parameter | Description |
| --- | --- |
| `options` | Server origin, fetch injection and XML parser. |

**Returns:** The discovered RESTCONF root (`/restconf` fallback when discovery is impossible).

### discoverSubscribedNotificationStreams

`@public` · Function

```ts
export declare function discoverSubscribedNotificationStreams(options: DiscoverSubscribedNotificationStreamsOptions): Promise<SubscribedNotificationStream[]>;
```

Discover the event streams a server offers (RFC 8639 §4) — leaves of the `stream` list, with honest empty verdicts.

| Parameter | Description |
| --- | --- |
| `options` | Base URL, fetch injection and other discovery options. |

**Returns:** The offered event streams (honest empty verdicts when none).

### documentToYangJson

`@public` · Function

```ts
export declare function documentToYangJson(schema: CompiledYangSchema, doc: Document): Record<string, unknown>;
```

Encode an XML instance document as an RFC 7951 JSON body: one top-level member for the document root (always module-qualified), the §4–§6 rules in reverse. Elements without a schema node raise `YangJsonError` — encode what the schema knows, never guess.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema used to encode the document. |
| `doc` | The XML `Document` to encode. |

**Returns:** The RFC 7951 JSON body.

### establishRestconfSubscription

`@public` · Function

```ts
export declare function establishRestconfSubscription(client: {
    send(request: import("./client.js").RestconfExecutableRequest): Promise<{
        status: number;
        json(): Promise<unknown>;
    }>;
}, options: EstablishSubscriptionOptions): Promise<EstablishedSubscription>;
```

Establish a subscription against a stream (RFC 8639 §2.4) — filter, replay and stop-time honored, typed errors propagated unchanged.

| Parameter | Description |
| --- | --- |
| `client` | The RESTCONF client used to send the establish RPC. |
| `options` | Stream, filter, replay and stop-time options. |

**Returns:** The established subscription (id, URI, optional replay revision).

### evaluateCandidates

`@public` · Function

```ts
export declare function evaluateCandidates(schema: CompiledYangSchema, instance: Document, path: string, options?: CandidateOptions): CandidateResult;
```

Evaluate every candidate value of a node against must/when constraints — allowed, blocked or indeterminate, never silently passed.

Evaluates which choice/case candidates apply at `path` in `instance`.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema whose nodes carry the constraints. |
| `instance` | The XML `Document` providing the instance context. |
| `path` | The schema path of the node whose candidates are evaluated. |
| `options` | Candidate evaluation options. |

**Returns:** The candidate verdict: allowed, blocked or indeterminate values with reasons.

```ts
const result = evaluateCandidates(schema, xmlDocument, '/top/gate');
```

### findSchemaLibraryMismatches

`@public` · Function

```ts
export declare function findSchemaLibraryMismatches(schema: CompiledYangSchema, inventory: YangLibraryInventory): SchemaRevisionMismatch[];
```

Compare a precompiled schema (or any `CompiledYangSchema`) with the module inventory a device reports (RFC 7895/8525 payloads parsed by `yangLibraryInventory`). Returns one entry per actionable difference: a revision the device serves that the bundle does not carry (`different-revision`), a module the device dropped (`only-in-schema`), or an `implement` module the precompiled bundle lacks (`only-in-library` — forms cannot be built for it). Device modules with `conformance: import` are never reported: the bundle already decided what it needs, and imports constrain form building nothing. The page decides what to do — switch to the discovered-schema loader path, warn, or refuse.

| Parameter | Description |
| --- | --- |
| `schema` | The precompiled bundle schema to compare against. |
| `inventory` | The device's reported module inventory. |

**Returns:** One entry per actionable difference (revision, dropped module, missing implement).

### formInputToRestconfBody

`@public` · Function

```ts
export declare function formInputToRestconfBody(operation: FormRpcOperation, values: FormValues): Record<string, unknown>;
```

Build the RFC 7951 input object for one RPC/action operation (without the `module:input` wrapper — `createRestconfRpcRequest` / `createRestconfActionRequest` add it). The prefix follows the operation's full schema path, so nested actions work too.

| Parameter | Description |
| --- | --- |
| `operation` | The RPC/action operation whose input is built. |
| `values` | Full field paths to values for the operation's input fields. |

**Returns:** The RFC 7951 input object (without the `module:input` wrapper).

### formPathToYangPathSegments

`@public` · Function

```ts
export declare function formPathToYangPathSegments(path: string, module: string, options?: FormPathOptions): readonly YangPathSegment[];
```

Map a form path (`/top/items[*]/v`, the `FormField.path` shape) to `YangPathSegment[]` for the RESTCONF request builders; every step is module-qualified with the given module (form models are single-module).

| Parameter | Description |
| --- | --- |
| `path` | The form path to map (`/top/items[*]/v` shape). |
| `module` | The module qualifier applied to every segment. |
| `options` | Key records for each `[*]` step and leaf-list selectors. |

**Returns:** The module-qualified path segments.

### formValuesToRestconfBody

`@public` · Function

```ts
export declare function formValuesToRestconfBody(model: FormModel, values: FormValues): Record<string, unknown>;
```

Build the RESTCONF request body from a values map — full field paths to values (or list paths to entry records), grouped under the model's top nodes.

Serializes form values into the RESTCONF request body (nested object).

| Parameter | Description |
| --- | --- |
| `model` | The form model whose top nodes the body is grouped under. |
| `values` | Full field paths to values (or list paths to entry records). |

**Returns:** The nested RESTCONF request body.

```ts
const body = formValuesToRestconfBody(model, values);
```

### listEntryFields

`@public` · Function

```ts
export declare function listEntryFields(model: FormModel, listPath: string): FormField[];
```

The fields of every entry of one list, in path order (full paths, `[*]` included).

| Parameter | Description |
| --- | --- |
| `model` | The form model to read. |
| `listPath` | Full path of the list (e.g. `/oven/items[*]`). |

**Returns:** The fields under the list, in path order; throws when the list is unknown or childless.

### listEntryValues

`@public` · Function

```ts
export declare function listEntryValues(values: FormValues, listPath: string, index: number): FormValues;
```

The entry record at `index` (the values map's own contract); missing entry = `{}`.

| Parameter | Description |
| --- | --- |
| `values` | The values map. |
| `listPath` | Full path of the list. |
| `index` | Entry index; missing entry = `{}`. |

**Returns:** The entry record at `index`; throws when the list value is not an array.

### modifyRestconfSubscription

`@public` · Function

```ts
export declare function modifyRestconfSubscription(client: SubscriptionRpcClient, options: ModifySubscriptionOptions): Promise<void>;
```

§10.3.4.5 — POST `{root}/operations/ietf-subscribed-notifications:modify-subscription` (RFC 8639 §2.4.3, Figure 4). The input is flattened like establish (`id` plus the optional filter leaf and `stop-time` directly inside `ietf-subscribed-notifications:input`, no target wrapper — modify carries no stream leaf). There is no output statement; a rejection leaves the subscription unchanged and propagates the typed RPC error unchanged.

| Parameter | Description |
| --- | --- |
| `client` | The RESTCONF client used to send the modify RPC. |
| `options` | Subscription id plus optional filter and stop-time. |

**Returns:** Resolves when the subscription is modified.

### nodeToRestconfDataPath

`@public` · Function

```ts
export declare function nodeToRestconfDataPath(path: readonly YangPathSegment[], restconfRoot?: string): string;
```

Convert schema/data path segments to an RFC 8040 data resource URI path. This is a RESTCONF URI, not an XPath expression.

| Parameter | Description |
| --- | --- |
| `path` | The schema/data path segments to convert. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |

**Returns:** The RFC 8040 data resource URI path.

### nodeToRestconfDatastorePath

`@public` · Function

```ts
export declare function nodeToRestconfDatastorePath(datastore: RestconfDatastore, path?: readonly YangPathSegment[], restconfRoot?: string): string;
```

Build a RFC 8527 datastore resource path, optionally followed by a data-node path.

| Parameter | Description |
| --- | --- |
| `datastore` | The datastore qualifier (e.g. `ietf-datastores:running`). |
| `path` | Optional data-node path appended after the datastore segment. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |

**Returns:** The RFC 8527 datastore resource path.

### nodeToXPath

`@public` · Function

```ts
export declare function nodeToXPath(contextModule: YangModule, path: readonly YangPathSegment[]): string;
```

Convert a schema-node path to an absolute YANG XPath expression.

| Parameter | Description |
| --- | --- |
| `contextModule` | The module whose prefix drives the XPath expression. |
| `path` | The schema-node path segments to convert. |

**Returns:** The absolute YANG XPath expression.

### parseLocationHeader

`@public` · Function

```ts
export declare function parseLocationHeader(location: string, schema: CompiledYangSchema, restconfRoot?: string): YangPathSegment[];
```

Parse a POST/PUT `Location` header back into path segments (RFC 8040 §4.4.1).

| Parameter | Description |
| --- | --- |
| `location` | The `Location` header value to parse. |
| `schema` | The compiled schema used to resolve segments back to nodes. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |

**Returns:** The parsed path segments.

### parseRestconfDataPath

`@public` · Function

```ts
export declare function parseRestconfDataPath(url: string | URL, schema: CompiledYangSchema, restconfRoot?: string): YangPathSegment[];
```

Inverse of nodeToRestconfDataPath: turn a RESTCONF data-resource URI back into path segments. Accepts absolute URLs, bare paths, and the RFC 8527 datastore form (`<root>/ds/<datastore>/data/…`); RPC/action operation paths are refused. Key values decode conservatively: boolean, integer and decimal builtins become JS values, everything else stays a string. Output normalizes like the builder — qualification on the first segment only, module carried on every segment.

| Parameter | Description |
| --- | --- |
| `url` | The RESTCONF data-resource URI (absolute URL, bare path or RFC 8527 datastore form). |
| `schema` | The compiled schema used to resolve segments back to nodes. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |

**Returns:** The parsed path segments, or throws when the URI cannot be resolved.

### parseRestconfNotification

`@public` · Function

```ts
export declare function parseRestconfNotification(data: string | Record<string, unknown>, options?: ParseRestconfNotificationOptions): RestconfNotification;
```

Decode a raw notification payload into its event time, qualified name and payload — validating against the schema when one is supplied. Throws {@link RestconfNotificationError}.

| Parameter | Description |
| --- | --- |
| `data` | The raw notification payload (JSON string or parsed object). |
| `options` | Optional schema to validate against and other decode options. |

**Returns:** The decoded notification (event time, qualified name, payload).

### parseYang

`@public` · Function

```ts
export declare function parseYang(source: string, options?: ParseYangOptions): YangModule;
```

Parses the YANG statement grammar into a source-located generic AST.

Parses a single YANG source into a `YangModule`. Resolution and compilation happen separately (see `resolveModuleSet` and `compileYangModules`).

| Parameter | Description |
| --- | --- |
| `source` | The YANG source text to parse. |
| `options` | Cooperative cancellation signal and wall-clock budget. |

**Returns:** The parsed `YangModule`.

```ts
const module = parseYang('module demo { namespace "urn:demo"; prefix "dm"; }');
```

### prepareSchemaMounts

`@public` · Function

```ts
export declare function prepareSchemaMounts(options: PrepareSchemaMountsOptions): Promise<PreparedSchemaMounts>;
```

Discover mount-point instances, compile their libraries and build a synchronous provider for `validateDataTree` — honest verdicts, never silent passes.

| Parameter | Description |
| --- | --- |
| `options` | Client, parent schema, operational document, optional NMDA datastore and signal. |

**Returns:** The synchronous provider plus the per-instance report.

### readMountedYangLibrary

`@public` · Function

```ts
export declare function readMountedYangLibrary(client: RestconfClient, instancePath: readonly YangPathSegment[], options?: ReadMountedYangLibraryOptions): Promise<MountedYangLibrary | undefined>;
```

Read the YANG Library copied into one mount-point instance. Answers `undefined` when the instance carries no library data (every probe 404s — including a fixed `libraryResource`); any other failure propagates, so the preparation step can map it to `unavailable` with the reason.

| Parameter | Description |
| --- | --- |
| `client` | The RESTCONF client used to probe the instance. |
| `instancePath` | The mount-point instance path to read. |
| `options` | Optional library resource, datastore and cancellation signal. |

**Returns:** The mounted YANG library, or `undefined` when the instance carries none.

### readRestconfData

`@public` · Function

```ts
export declare function readRestconfData(response: unknown, module: string, name: string): unknown;
```

Extract one module-qualified node from a RESTCONF JSON response body.

| Parameter | Description |
| --- | --- |
| `response` | The parsed RESTCONF response body. |
| `module` | The module qualifier of the node to extract. |
| `name` | The node name to extract. |

**Returns:** The extracted node value, or `undefined` when absent.

### readRestconfListEntries

`@public` · Function

```ts
export declare function readRestconfListEntries(body: unknown, list: string, schema: CompiledYangSchema): readonly RestconfListEntry[];
```

Read and decode a listing-read response into key-aligned entries — incomplete entries kept, never repaired.

| Parameter | Description |
| --- | --- |
| `body` | The parsed listing response body. |
| `list` | The list name the body carries. |
| `schema` | The compiled schema used to align entries to keys. |

**Returns:** Key-aligned list entries (incomplete entries kept).

### readRestconfRpcOutput

`@public` · Function

```ts
export declare function readRestconfRpcOutput(operation: FormRpcOperation, response: unknown): Record<string, unknown> | undefined;
```

Extract the RFC 8040 JSON output wrapper from a successful RPC response.

| Parameter | Description |
| --- | --- |
| `operation` | The RPC operation whose output wrapper is extracted. |
| `response` | The parsed RPC response body. |

**Returns:** The output object, or `undefined` when the operation has no output or the body carries none.

### readSchemaMounts

`@public` · Function

```ts
export declare function readSchemaMounts(client: RestconfClient, options?: ReadSchemaMountsOptions): Promise<SchemaMountsResult>;
```

Read and type /schema-mounts through a RESTCONF client. A missing container (404) answers with no mounts; any other failure propagates. Malformed payloads throw — a helper must not invent entries.

| Parameter | Description |
| --- | --- |
| `client` | The RESTCONF client used to read /schema-mounts. |
| `options` | Optional resource path and cancellation signal. |

**Returns:** The schema-mounts result (mounts, or an honest empty verdict).

### readYangLibraryId

`@public` · Function

```ts
export declare function readYangLibraryId(client: RestconfClient, options?: ReadYangLibraryIdOptions): Promise<YangLibraryId>;
```

Read the device's YANG Library id through the RESTCONF client.

| Parameter | Description |
| --- | --- |
| `client` | The RESTCONF client used to read the library leaf. |
| `options` | Optional library resource and RESTCONF root. |

**Returns:** The device's YANG Library id.

### readYangPatchStatus

`@public` · Function

```ts
export declare function readYangPatchStatus(body: unknown): YangPatchStatus | undefined;
```

Read a yang-patch-status reply; undefined when the wrapper is absent.

| Parameter | Description |
| --- | --- |
| `body` | The parsed yang-patch-status response body. |

**Returns:** The patch status, or `undefined` when the wrapper is absent.

### resolveModuleSet

`@public` · Function

```ts
export declare function resolveModuleSet(roots: readonly YangModule[], loader: YangModuleLoader, constraints?: ModuleSetConstraints): Promise<YangModuleSet>;
```

Resolve a transitive module and submodule closure without depending on browser transport APIs.

Resolves the transitive closure of `roots`: every module referenced by a root is loaded through `loader` until no new module appears. Enforces the node budget via `constraints.budget`.

| Parameter | Description |
| --- | --- |
| `roots` | The root modules whose closure is resolved. |
| `loader` | Async loader that fetches a module by name. |
| `constraints` | Resource budget and cancellation signal. |

**Returns:** The resolved module set (roots, modules, submodules, diagnostics).

```ts
const set = await resolveModuleSet([module], async (name) => loadYang(name));
```

### restconfErrorToFieldPath

`@public` · Function

```ts
export declare function restconfErrorToFieldPath(model: FormModel, errorPath: string): RestconfErrorFieldTarget | undefined;
```

Resolve an RFC 8040 §7 `error-path` to the form field it targets. Returns the bare `FormField.path` and one `listEntries` entry per list descended (key predicates as reported by the server, values kept as strings), or `undefined` when the path cannot be parsed, ends at a non-field node, or matches no form field. Choice/case segments are transparent, exactly as in the form model's bare paths.

| Parameter | Description |
| --- | --- |
| `model` | The form model whose fields are matched against the error path. |
| `errorPath` | The RFC 8040 §7 `error-path` to resolve. |

**Returns:** The target field path plus list-entry predicates, or `undefined` when unresolvable.

### restconfRpcPath

`@public` · Function

```ts
export declare function restconfRpcPath(operation: Pick<FormRpcOperation, "module" | "name">, restconfRoot?: string): string;
```

RFC 8040 operation resource for a YANG rpc statement.

| Parameter | Description |
| --- | --- |
| `operation` | The RPC operation whose resource is built. |
| `restconfRoot` | The RESTCONF root prefix (default `/restconf`). |

**Returns:** The `/operations/<module>:<name>` resource path.

### serializeCompiledSchema

`@public` · Function

```ts
export declare function serializeCompiledSchema(schema: CompiledYangSchema): CompiledSchemaJson;
```

Serialize a compiled schema as the versioned JSON envelope. Throws `CompiledSchemaFormatError` with code `unsupported-value` when the schema carries anything a JSON file cannot (functions, DOM nodes, symbols, non-finite numbers) rather than silently dropping it.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema to serialize. |

**Returns:** The versioned JSON envelope.

### validateDataTree

`@public` · Function

```ts
export declare function validateDataTree(schema: CompiledYangSchema, instance: Document, options?: InstanceValidationOptions): InstanceValidationResult;
```

RFC 7950 structural validation over a whole instance document: list keys, unique, mandatory nodes, min/max-elements, leafref integrity and the compiled `must`/`when` constraint evaluation with three-valued results. Elements outside the effective schema are invisible to the pass. Nodes gated by a `when` whose condition cannot be proven for absent data make the result indeterminate instead of false positives.

Validates an XML `Document` against a compiled schema. Never throws for invalid data — inspect `result.status` and `result.issues` instead.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema to validate against. |
| `instance` | The XML `Document` to validate. |
| `options` | Validation options (e.g. whether state nodes are included). |

**Returns:** The validation verdict: status plus issues.

```ts
const result = validateDataTree(schema, xmlDocument);
```

### validateFormValue

`@public` · Function

```ts
export declare function validateFormValue(field: FormField, value: unknown, crossReference?: FormCrossReference): FormValidationResult;
```

Validate requiredness and the built-in type/restrictions we can evaluate safely.

Validates a single field value against its constraints. Pure — no I/O.

| Parameter | Description |
| --- | --- |
| `field` | The field to validate. |
| `value` | Raw field value. |
| `crossReference` | Optional cross-field reference (other fields + values) for `must`/`when`-style checks. |

**Returns:** Validation verdict: `valid` | `invalid` | `pending` plus issues.

```ts
const verdict = validateFormValue(field, value);
```

### watchYangLibrary

`@public` · Function

```ts
export declare function watchYangLibrary(client: RestconfClient, options: WatchYangLibraryOptions): () => void;
```

Start polling; returns a stop function (also bound to `signal`).

| Parameter | Description |
| --- | --- |
| `client` | The RESTCONF client used to poll the library id. |
| `options` | Interval, notifications, initial id and handlers. |

**Returns:** A stop function (also bound to `signal`).

### withListEntry

`@public` · Function

```ts
export declare function withListEntry(values: FormValues, listPath: string, index: number, entry: FormValues): FormValues;
```

Replace (or append, when `index === entries.length`) one entry record and return a NEW values map — the input is never mutated, so React state can treat the result as the next snapshot.

| Parameter | Description |
| --- | --- |
| `values` | The values map (never mutated). |
| `listPath` | Full path of the list. |
| `index` | Entry index; `entries.length` appends. |
| `entry` | The replacement entry record. |

**Returns:** A NEW values map with the entry replaced/appended.

### yangFieldSpec

`@public` · Function

```ts
export declare function yangFieldSpec(model: FormModel, path: string, options?: YangFieldSpecOptions): YangFieldSpec | undefined;
```

The auto-widget decision for one node addressable by path. A path naming a `FormModel.choices` entry yields the CASE-SELECTOR spec; a path naming a `FormField` yields the field spec; anything else returns `undefined` — never a guessed verdict.

Picks the widget spec (text, number, select, radio, ...) for a field, applying thresholds such as `radioThreshold`.

| Parameter | Description |
| --- | --- |
| `model` | The form model whose fields and choices are inspected. |
| `path` | The field or choice path to spec. |
| `options` | Spec options (e.g. the radio threshold). |

**Returns:** The widget spec for the path, or `undefined` when the path matches nothing.

```ts
const spec = yangFieldSpec(model, '/top/temperature');
```

### yangJsonToDocument

`@public` · Function

```ts
export declare function yangJsonToDocument(schema: CompiledYangSchema, json: unknown, options: YangJsonToDocumentOptions): Document;
```

Decode an RFC 7951 JSON body into an XML instance document for the existing validation/candidate/prefill pipeline. The JSON must carry exactly one top-level data node (a RESTCONF resource body); validate resource by resource otherwise. `options.document` supplies the DOM implementation (the engine ships without one); its documentElement is replaced by the built root. Throws `YangJsonError` with the JSON path of the offending member for unknown or malformed shapes.

| Parameter | Description |
| --- | --- |
| `schema` | The compiled schema used to decode the JSON. |
| `json` | The RFC 7951 JSON body to decode. |
| `options` | DOM implementation to build the document with. |

**Returns:** The XML `Document` decoded from the JSON.

### yangLibraryInventory

`@public` · Function

```ts
export declare function yangLibraryInventory(payload: unknown): YangLibraryInventory;
```

Modules and submodules of an ietf-yang-library payload. Accepts the RFC 7895 `modules-state` shape and the RFC 8525 `yang-library`/`module-set` shape, with or without the `ietf-yang-library` prefix, or an already-unwrapped module list. RFC 7895 section 5.2 and RFC 8525 (2019-01-04) nest the `submodule` list inside each `module` — and RFC 8525 also inside each `import-only-module` — row, and RFC 8525 lists import-only modules under their own `import-only-module` list; both are flattened into the inventory.

| Parameter | Description |
| --- | --- |
| `payload` | The RESTCONF yang-library response body (any supported shape). |

**Returns:** The flattened library inventory (modules, features, deviations).

## Variables

### capabilities

`@public` · Variable

```ts
capabilities: EngineCapabilities
```

Feature-gated behavior of the shipped engine, kept honest with the docs.

### SUBSCRIPTION_STATE_CHANGE_TYPES

`@public` · Variable

```ts
SUBSCRIPTION_STATE_CHANGE_TYPES: readonly ["subscription-started", "subscription-modified", "subscription-terminated", "subscription-suspended", "subscription-resumed", "subscription-completed", "replay-completed"]
```

Application state-change notification names of RFC 8639 §2.7 (delivered in their own SSE messages).

## Classes

### CompiledSchemaFormatError

`@public` · Class

```ts
export declare class CompiledSchemaFormatError extends Error
```

Thrown when a serialized payload is not a well-formed compiled-schema envelope (bad format, version, structure or value).

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | ( code: "format" \| "version" \| "structure" \| "unsupported-value", message: string) | Thrown when a serialized payload is not a well-formed envelope. |
| `readonly code` | "format" \| "version" \| "structure" \| "unsupported-value" | Failure category (format, version, structure or unsupported-value). |

### RestconfListingUnsupportedError

`@public` · Class

```ts
export declare class RestconfListingUnsupportedError extends RestconfRequestError
```

10.4.9.6 — a 400 `invalid-value` (RFC 8040 §4.8) on a listing read: the server does not support the `fields` parameter, an optional capability (§5.1). Typed separately from the generic request error so the hook can report "listing unsupported" instead of a request failure; `parameter` names the rejected query parameter.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | (status: number, parameter: string, details?: { errorType?: string \| undefined; errorTag?: string \| undefined; errorPath?: string \| undefined; errorAppTag?: string \| undefined; errorMessages?: readonly string[] \| undefined; }) | Constructs a new instance of the `RestconfListingUnsupportedError` class |
| `readonly parameter` | string | Name of the rejected query parameter. |

### RestconfNetworkError

`@public` · Class

```ts
export declare class RestconfNetworkError extends Error
```

§205: a request that never got an HTTP response (browser `TypeError` — CORS, DNS, offline). Because browsers hide the status and headers of blocked responses, the message carries the checklist hint instead of the generic "Failed to fetch"; the original error stays reachable as `cause`.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | (cause: unknown) | Thrown when the browser fails to reach the RESTCONF endpoint. |

### RestconfNotificationError

`@public` · Class

```ts
export declare class RestconfNotificationError extends Error
```

Thrown by {@link parseRestconfNotification} when the payload cannot be decoded into a notification — carries the machine-readable code and, for schema failures, the validation issues.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | ( message: string, code: RestconfNotificationErrorCode, issues?: readonly ValidationIssue[] \| undefined) | Thrown when a notification payload cannot be decoded. |
| `readonly code` | RestconfNotificationErrorCode | Machine-readable failure identity. |
| `readonly issues?` | readonly ValidationIssue[] \| undefined | Validation issues, when the failure came from body validation. |

### RestconfRequestError

`@public` · Class

```ts
export declare class RestconfRequestError extends Error
```

A request that failed (non-2xx). When the body carried an RFC 8040 §7 `ietf-restconf:errors` payload, the first error entry's fields populate `errorType`/`errorTag`/`errorPath` and `errorMessages` lists every entry's message; other bodies keep only the status and the raw complaint.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | (status: number, message: string, details?: { errorType?: string \| undefined; errorTag?: string \| undefined; errorPath?: string \| undefined; errorAppTag?: string \| undefined; errorMessages?: readonly string[] \| undefined; }) | Constructs a new instance of the `RestconfRequestError` class |
| `readonly errorAppTag` | string \| undefined | RFC 8040 §7 error-app-tag (undefined when absent). |
| `readonly errorMessages` | readonly string[] | Every entry's error-message from the RFC 8040 §7 payload (empty otherwise). |
| `readonly errorPath` | string \| undefined | RFC 8040 §7 error-path (undefined when absent). |
| `readonly errorTag` | string \| undefined | RFC 8040 §7 error-tag (undefined when absent). |
| `readonly errorType` | string \| undefined | RFC 8040 §7 error-type (undefined when absent). |
| `readonly status` | number | HTTP status of the failed response. |
| `readonly subscriptionError` | SubscribedNotificationError \| undefined | RFC 8650 §3.3 typed identity when the `error-app-tag` is a Table 1 subscription identity. |

### SubscriptionUriInUseError

`@public` · Class

```ts
export declare class SubscriptionUriInUseError extends Error
```

Thrown/surfaced when the publisher answers a subscription GET with 409 (RFC 8650 §3.4: another GET is active on the same URI). Never retried.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | ( uri: string) | Thrown when the publisher answers a subscription GET with 409. |
| `readonly uri` | string | Subscription URI the publisher refused. |

### YangJsonError

`@public` · Class

```ts
export declare class YangJsonError extends Error
```

RFC 7951 (JSON encoding of YANG data) ↔ XML instance trees. RESTCONF speaks RFC 7951 (`application/yang-data+json`) while the engine's validation, candidate evaluation and constraint evaluation run on XML instance documents. This adapter bridges the two so a JSON response can be decoded into a document, validated/prefilled, and written back. Encoding rules implemented (RFC 7951 §4–§6): member names are module-qualified only at namespace changes (the document root is always qualified), int64/uint64/decimal64 stay strings, `empty` is `[null]`, `bits` are space-separated strings, identityref values are qualified with the module that defines the identity, and instance-identifier strings are encoded with namespace declarations derived from RFC 7951 module-name prefixes; `anydata`/`anyxml` content converts structurally, without schema knowledge (best effort).

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | ( message: string, path: string) | Thrown when a JSON payload cannot be decoded into a YANG instance. |
| `readonly path` | string | RFC 7951 JSON path where the failure was detected. |

### YangParseInterruptedError

`@public` · Class

```ts
export declare class YangParseInterruptedError extends Error
```

Thrown when a cooperative budget fires mid-parse; distinct from a syntax error.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | ( reason: "cancelled" \| "deadline", location: SourceLocation) | Thrown when a cooperative budget fires mid-parse. |
| `readonly location` | SourceLocation | Source location where the parse stopped. |
| `readonly reason` | "cancelled" \| "deadline" | Why the parse stopped (cancelled or deadline). |

### YangSyntaxError

`@public` · Class

```ts
export declare class YangSyntaxError extends Error
```

Thrown by the parser when the input cannot be tokenized or parsed as YANG. Carries the offending source location.

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | (message: string, location: SourceLocation) | Thrown when the input cannot be tokenized or parsed. |
| `readonly location` | SourceLocation | Source location of the offending statement. |
