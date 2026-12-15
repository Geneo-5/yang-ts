# React API — `yang-ts`

§208 — the engine's React layer, published under the `yang-ts/react` sub-path.

_Reference page generated from the commented sources by `scripts/build-api-docs.mjs` (via `npm run docs:generated`). Narratives: [react.md](../react.md). Contract report: see `doc/api/`._

## Interfaces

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

### OptimisticEditOptions

`@public` · Interface

```ts
export interface OptimisticEditOptions
```

Options for {@link useOptimisticEdit}.

| Member | Type | Description |
| --- | --- | --- |
| `client` | RestconfClient \| undefined | RESTCONF client (undefined → submits refuse locally). |
| `method?` | "PATCH" \| "PUT" \| "POST" \| "DELETE" \| undefined | PATCH (merge, 204) by default; PUT replaces (201 created / 204 replaced); POST creates (201 + Location); DELETE removes (204). |
| `model` | FormModel | The form model converts values to the RFC 7951 body (§195 contract). |
| `onIndeterminate?` | "submit" \| "block" \| undefined | `invalid` (default) and `empty-body` always block; `indeterminate` submits with its pending reasons visible so the server stays the authority. |
| `path?` | readonly YangPathSegment[] \| undefined | RESTCONF path segments to the resource (keys / leaf-list values included); default = the top-level resource itself. |
| `read?` | OptimisticReadContext \| undefined | The last read of the edit target — fills `If-Match` when its path IS the target (validators belong to one resource). |
| `resource` | { module: string; name: string; } | Target resource (module-qualified at the last step by the request builders). |
| `restconfRoot?` | string \| undefined | RESTCONF root prefix (default `/restconf`). |
| `schema?` | CompiledYangSchema \| undefined | Compiled schema — parses the create outcome's `Location` header back into segments (omit: location stays unparsed). |

### OptimisticLocalVerdict

`@public` · Interface

```ts
export interface OptimisticLocalVerdict
```

Local pass verdict: valid / invalid / indeterminate plus its problems.

| Member | Type | Description |
| --- | --- | --- |
| `problems` | readonly OptimisticProblem[] | Problems found by the local pass (empty when valid). |
| `status` | "valid" \| "invalid" \| "indeterminate" | Local verdict: valid, invalid or indeterminate. |

### OptimisticProblem

`@public` · Interface

```ts
export interface OptimisticProblem
```

One problem, projected to plain data (code + message + why it stays pending).

| Member | Type | Description |
| --- | --- | --- |
| `code` | string | Machine-readable problem code (or `pending.<kind>` for local passes). |
| `message` | string | Human-readable problem message. |
| `path` | string | Schema path the problem belongs to. |
| `pending` | boolean | True for must/when/if-feature/pending checks the local pass cannot judge. |

### OptimisticReadContext

`@public` · Interface

```ts
export interface OptimisticReadContext
```

The last read of the edit target — fills `If-Match` when its path IS the target.

| Member | Type | Description |
| --- | --- | --- |
| `etag` | string \| undefined | ETag of that read (from the ready state); undefined → no header. |
| `path` | readonly YangPathSegment[] | The data-resource path the host read (exactly what `useRestconfResource` was pointed at). |

### OptimisticServerFailure

`@public` · Interface

```ts
export interface OptimisticServerFailure
```

Server-side failure projected to plain data.

| Member | Type | Description |
| --- | --- | --- |
| `errorMessages` | readonly string[] | RFC 8040 §7 error-message entries. |
| `errorPath` | string \| undefined | RFC 8040 §7 error-path (undefined when absent). |
| `errorTag` | string \| undefined | RFC 8040 §7 error-tag (undefined when absent). |
| `errorType` | string \| undefined | RFC 8040 §7 error-type (undefined when absent). |
| `fieldErrors?` | RestconfErrorFieldTarget \| undefined | 10.1.5 resolution of the server's error-path against the model — omitted when it cannot be resolved, never guessed. |
| `httpStatus` | number \| undefined | HTTP status of the failure (undefined on transport failure). |
| `message` | string | Server error message. |
| `name` | string | Server error name. |

### OptimisticSubmitOptions

`@public` · Interface

```ts
export interface OptimisticSubmitOptions
```

Per-submit overrides (If-Match etag, extra headers, a signal).

| Member | Type | Description |
| --- | --- | --- |
| `etag?` | string | Per-submit If-Match etag override. |
| `headers?` | Record<string, string> | Extra per-submit headers. |
| `signal?` | AbortSignal | Per-submit abort signal. |

### RestconfClient

`@public` · Interface

```ts
export interface RestconfClient
```

The RESTCONF client: execute builder-produced requests through an injected fetch.

| Member | Type | Description |
| --- | --- | --- |
| `send(request` | RestconfExecutableRequest, extras?: RestconfSendOptions): Promise<RestconfClientResponse> | Execute one builder-produced request through the injected fetch. |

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

### RestconfNotificationsState

`@public` · Interface

```ts
export interface RestconfNotificationsState
```

Stream state plus the buffered notifications.

| Member | Type | Description |
| --- | --- | --- |
| `error` | string \| undefined | Discovery/EventSource failure as text; undefined while healthy. |
| `notifications` | readonly { data: string; }[] | The last `bufferSize` raw notifications (`{ data }`), oldest first. |
| `state` | RestconfStreamState | The four stream states: connecting → open, reconnecting between retries, closed once. |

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

### RestconfOperationOptions

`@public` · Interface

```ts
export interface RestconfOperationOptions
```

Options for {@link useRestconfOperation}.

| Member | Type | Description |
| --- | --- | --- |
| `headers?` | Readonly<Record<string, string>> \| undefined | Static headers forwarded to every invocation. |
| `path?` | readonly YangPathSegment[] \| undefined | Parent path for ACTIONS (keys included) — required for actions, ignored for RPCs. |
| `restconfRoot?` | string \| undefined | RESTCONF root for the invocation (default `/restconf`). |
| `signal?` | AbortSignal \| undefined | Host signal — aborting it cancels the in-flight invocation. |
| `timeoutMs?` | number \| undefined | Per-invocation request timeout in milliseconds. |

### RestconfOperationState

`@public` · Interface

```ts
export interface RestconfOperationState
```

Lifecycle of the last invocation plus its read output.

| Member | Type | Description |
| --- | --- | --- |
| `outcome` | RestconfOperationOutcome \| undefined | The last invocation outcome (undefined before the first invocation). |
| `output` | Record<string, unknown> \| undefined | Read output of the last done invocation (plain data); undefined otherwise. |
| `status` | "idle" \| "sending" \| "done" \| "error" | Lifecycle of the last invocation (idle/sending/done/error). |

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

### RestconfResourceOptions

`@public` · Interface

```ts
export interface RestconfResourceOptions
```

Options for {@link useRestconfResource}.

| Member | Type | Description |
| --- | --- | --- |
| `query?` | RestconfQueryParameters \| undefined | GET query parameters (`depth`, `content`, `with-defaults`, `fields`, …). |
| `resource?` | { module: string; name: string; } \| undefined | Extract the module-qualified node from the GET body (readRestconfData). |
| `restconfRoot?` | string \| undefined | RESTCONF root for the GET (default `/restconf`). |
| `select?` | ((body: unknown) => unknown) \| undefined | Extract the data from the parsed JSON body; defaults to readRestconfData or the raw body. |
| `send?` | RestconfSendOptions \| undefined | Extra send options (headers, signal, timeout) per request. |

### RestconfResourceState

`@public` · Interface

```ts
export interface RestconfResourceState
```

Plain serializable RESTCONF resource state (§208): data stays raw JSON.

| Member | Type | Description |
| --- | --- | --- |
| `data` | unknown | Extracted resource data (undefined while loading or on error). |
| `error` | string \| undefined | Error message text (RFC 8040 §7 messages included when the body carried them). |
| `etag` | string \| undefined | ETag of the ready read (undefined while loading or on error). |
| `httpStatus` | number \| undefined | HTTP status when the server answered (undefined for transport errors). |
| `lastModified` | string \| undefined | Last-Modified of the ready read (undefined while loading or on error). |
| `status` | "loading" \| "ready" \| "error" | Load lifecycle: loading, ready or error. |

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

### RestconfSubscriptionHookState

`@public` · Interface

```ts
export interface RestconfSubscriptionHookState
```

Lifecycle state plus buffered notifications and state changes.

| Member | Type | Description |
| --- | --- | --- |
| `error` | string \| undefined | Establish/GET failure as text; cleared on the next open; undefined while healthy. |
| `notifications` | readonly { data: string; }[] | The last `bufferSize` raw notifications (`{ data }`), oldest first. |
| `state` | RestconfSubscriptionState | The four lifecycle states: connecting → open, reconnecting between lost sessions, closed once. |
| `stateChanges` | readonly SubscriptionStateChangeNotification[] | The last `bufferSize` application state-change notifications (RFC 8639 §2.7), oldest first. Never delivered via `notifications`. |
| `subscriptionId` | number \| undefined | Current subscription identifier; undefined before the first establish and while a session is lost. |
| `uri` | string \| undefined | Current subscription URI; undefined before the first establish and while a session is lost. |

### RestconfTreeEntry

`@public` · Interface

```ts
export interface RestconfTreeEntry
```

One enumerated list entry with its expansion state.

| Member | Type | Description |
| --- | --- | --- |
| `expansion` | RestconfTreeExpansion | Per-entry expansion state; defaults to `{ status: "collapsed" }`. |
| `id` | string \| undefined | Canonical entry URI (`<parent>/<list>=<key1>,<key2>`); undefined for an incomplete entry. |
| `keys` | readonly unknown[] | Key values aligned with the list's key-statement order. |
| `status` | "complete" \| "incomplete" | "incomplete" when one or more key leaves are absent — never repaired. |

### RestconfTreeExpansion

`@public` · Interface

```ts
export interface RestconfTreeExpansion
```

Per-entry expansion state (collapsed / loading / expanded / error / gone).

| Member | Type | Description |
| --- | --- | --- |
| `data?` | unknown | Parsed expansion body; present while the entry is expanded (or was, while collapsed). |
| `error?` | unknown | The failure that ended the read; retained for "error" and "gone". |
| `etag?` | string | Cached conditional-request headers; cleared by refreshList, replaced by refresh. |
| `lastModified?` | string | Cached Last-Modified header from the last read (sent back on re-reads). |
| `status` | "collapsed" \| "loading" \| "expanded" \| "error" \| "gone" | "collapsed" keeps the cached data; "loading" is an in-flight read; "expanded" carries it; "error"/"gone" retain the failure. |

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

### UseRestconfNotificationsOptions

`@public` · Interface

```ts
export interface UseRestconfNotificationsOptions extends Omit<RestconfNotificationStreamOptions, "onNotification" | "onStateChange" | "signal">
```

Options for {@link useRestconfNotifications}.

| Member | Type | Description |
| --- | --- | --- |
| `bufferSize?` | number \| undefined | How many recent notifications to keep; default 50. Display concern — never re-opens the stream. |
| `signal?` | AbortSignal \| undefined | Host signal — aborting closes the stream. |

### UseRestconfSubscriptionOptions

`@public` · Interface

```ts
export interface UseRestconfSubscriptionOptions
```

Options for {@link useRestconfSubscription}.

| Member | Type | Description |
| --- | --- | --- |
| `bufferSize?` | number \| undefined | How many recent notifications and state-change notifications to keep; default 50. Display concern — never re-opens the subscription. |
| `client` | RestconfClient | Client used for establish-subscription and delete-subscription (identity — keep stable). |
| `credentials?` | RequestCredentials \| undefined | Cookie/session credentials forwarded to the subscription GET. |
| `encoding?` | string \| undefined | Requested encoding identityref; absent = the RPC's own encoding. |
| `fetchImpl?` | typeof fetch \| undefined | Fetch implementation for the subscription GET; falls back to globalThis.fetch. |
| `filter?` | EstablishSubscriptionFilter \| undefined | Filter applied to the stream; absent = no filter. |
| `headers?` | RestconfHeaderSource \| undefined | Extra headers for the subscription GET: static record or per-connection provider. |
| `reconnect?` | { delayMs?: number; maxDelayMs?: number; } \| undefined | Reconnect pacing (capped exponential) for lost sessions. |
| `replayStartTime?` | string \| undefined | Replay request: event records at or after this time. |
| `restconfRoot?` | string \| undefined | RESTCONF root for the RPCs; default `/restconf`. |
| `signal?` | AbortSignal \| undefined | Host signal — aborting runs the full cleanup (GET abort + delete-subscription). |
| `stopTime?` | string \| undefined | Time after which notification messages must not be sent. |
| `stream` | string | Event stream to subscribe against. |

### UseRestconfTreeOptions

`@public` · Interface

```ts
export interface UseRestconfTreeOptions
```

Options for {@link useRestconfTree}.

| Member | Type | Description |
| --- | --- | --- |
| `client` | RestconfClient | RESTCONF client used for listing and expansion reads. |
| `content?` | "config" \| "nonconfig" \| "all" | Config/nonconfig/all selector for the listing read. |
| `list` | string | Local name of the list to enumerate. |
| `parentPath` | readonly YangPathSegment[] | The container or list entry that holds the list; `[]` for a top-level list (the datastore resource). |
| `query?` | RestconfQueryParameters | Host query parameters (depth rides here — the hook does not rely on it). `fields` is refused: the listing read owns it. |
| `restconfRoot?` | string | RESTCONF root for the reads (default `/restconf`). |
| `schema` | CompiledYangSchema | Compiled schema the listing is walked against. |
| `signal?` | AbortSignal | Host cancellation signal; honored by cancelling the in-flight reads. |

### UseRestconfTreeResult

`@public` · Interface

```ts
export interface UseRestconfTreeResult
```

Listing state plus the enumerated entries.

| Member | Type | Description |
| --- | --- | --- |
| `collapse` | (id: string) => void | Mark the entry collapsed while keeping the cached data; nothing to collapse is a no-op. |
| `entries` | readonly RestconfTreeEntry[] | Enumerated list entries in server order. |
| `error?` | unknown | The failure that ended the listing (retained for "error"). |
| `expand` | (id: string) => void | Read the entry fresh and cache it; unknown or incomplete ids are a no-op. |
| `refresh` | (id: string) => void | Re-read the entry and replace the cache (same read as expand). |
| `refreshList` | () => void | Re-read the listing and replace the entries. |
| `status` | "idle" \| "loading" \| "ready" \| "error" | Listing lifecycle: idle, loading, ready or error. |

### UseValidatedGetBodyOptions

`@public` · Interface

```ts
export interface UseValidatedGetBodyOptions
```

Options for {@link useValidatedGetBody}.

| Member | Type | Description |
| --- | --- | --- |
| `body?` | unknown \| undefined | RFC 7951 JSON body (one top-level data node); absent → the hook stays idle. |
| `deadlineMs?` | number \| undefined | Wall-clock budget in milliseconds over the whole validation. |
| `includeState?` | boolean \| undefined | validateDataTree option: state `config false` data participates. Default true. |
| `parseXml?` | ((text: string) => Document) \| undefined | Parser for the almost-empty placeholder document; defaults to the browser `DOMParser`. Required off-browser. |
| `schema` | CompiledYangSchema | Compiled schema to validate against (identity — keep stable). |
| `signal?` | AbortSignal \| undefined | Host signal — aborting cancels the task and surfaces `cancelled`. |
| `worker?` | YangWorkerTransport \| undefined | Worker to delegate to; absent → tasks run on the main thread (fallback). |

### UseYangLocationOptions

`@public` · Interface

```ts
export interface UseYangLocationOptions
```

Options for {@link useYangLocation}.

| Member | Type | Description |
| --- | --- | --- |
| `mode?` | YangLocationMode \| undefined | URL state mode (`"hash"` default \| `"search"`). |

### UseYangRestconfSchemaOptions

`@public` · Interface

```ts
export interface UseYangRestconfSchemaOptions
```

Options for {@link useYangRestconfSchema}.

| Member | Type | Description |
| --- | --- | --- |
| `baseUrl` | string | Server origin, e.g. `https://host`. |
| `budget?` | ModuleSetBudget \| undefined | Resolution budget; absent = unlimited — pass explicit values for untrusted servers. |
| `fetchImpl?` | typeof fetch \| undefined | Fetch implementation; defaults to globalThis.fetch when available. |
| `getSchema?` | boolean \| undefined | Opt in to the RFC 6022 get-schema fallback (forwarded to the loader). |
| `libraryResource?` | string \| undefined | YANG Library resource; default `"auto"` (10.2.3 detection). |
| `parseXml?` | ((text: string) => Document) \| undefined | XRD parser for discovery outside the browser. |
| `restconfRoot?` | string \| undefined | Pin the RESTCONF root explicitly; absent = discover it (10.2.2). |
| `rootSource` | string | YANG text of the root module — host-owned. |
| `schemaSource?` | ((module: { name: string; revision?: string; namespace?: string; }) => Promise<string \| undefined> \| string \| undefined) \| undefined | Host-owned schema source, forwarded to the loader (identity — keep stable). |
| `schemaUrlTemplate?` | ((module: { name: string; revision?: string; namespace?: string; }) => string) \| undefined | Schema source template, forwarded to the loader (identity — keep stable). |
| `signal?` | AbortSignal \| undefined | Host signal — aborting stops the run cooperatively; the hook stays in its current state. |

### ValidatedGetBodyState

`@public` · Interface

```ts
export interface ValidatedGetBodyState
```

Lifecycle of the validation task plus its verdict.

| Member | Type | Description |
| --- | --- | --- |
| `error` | string \| undefined | Failure as text (missing parser, adapter locator, runner error); undefined while healthy. |
| `result` | InstanceValidationResult \| undefined | The validation verdict; undefined while idle/running/cancelled and on error. |
| `status` | "idle" \| "running" \| "done" \| "error" \| "cancelled" | idle (no body) → running → done (verdict rides in `result`) \| error \| cancelled. |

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

### YangCompileRequest

`@public` · Interface

```ts
export interface YangCompileRequest
```

Compile raw module/submodule sources into one compiled schema.

| Member | Type | Description |
| --- | --- | --- |
| `enabledFeatures?` | readonly string[] | Compiler options minus anything non-cloneable (budget kept; loaders cannot cross the boundary). |
| `id` | number | Request identifier (echoed in the reply). |
| `kind` | "compile" | Always `compile`. |
| `maxSchemaNodes?` | number | Resource budget for untrusted modules (expansion stops with one `budget-exceeded` diagnostic). |
| `sources` | readonly string[] | Complete source texts; the worker parses each and resolves the closure (no loader: pass everything inline). |

### YangCompileResult

`@public` · Interface

```ts
export interface YangCompileResult
```

Compile diagnostics surface as a result, never an error: they are data.

| Member | Type | Description |
| --- | --- | --- |
| `diagnostics` | readonly CompilerDiagnostic[] | Compiler findings (budget trips included). |
| `schema` | unknown | Compiled schema (plain data). |

### YangFieldProps

`@public` · Interface

```ts
export interface YangFieldProps
```

Props for {@link YangField}: model + addressed path + value contract.

| Member | Type | Description |
| --- | --- | --- |
| `className?` | string | Single styling passthrough: applied to the emitted control (input/select), or to the fieldset for group widgets. |
| `model` | FormModel \| undefined | Compiled form model; absent → `undefined`. |
| `name?` | string | Radio/fieldset name; defaults to the addressed path (leaf-list entries pass their own discriminator). |
| `onChange` | (value: YangFieldValue) => void | Called with the new value on every edit. |
| `options?` | YangFieldSpecOptions | Auto-widget overrides (radioThreshold); absent = the default threshold. |
| `path` | string \| undefined | Form path to spec (e.g. `/oven/turned-on`); absent → `undefined`. |
| `value` | YangFieldValue | Current field value (scalar, list of records, or choice discriminator). |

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

### YangLocation

`@public` · Interface

```ts
export interface YangLocation
```

Selected path plus the writer for it.

| Member | Type | Description |
| --- | --- | --- |
| `path` | string \| null | The data-resource path; null when none is selected. |
| `setPath` | (path: string \| null) => void | Write the state (pushState — back walks selections); null clears it. |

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

### YangProviderProps

`@public` · Interface

```ts
export interface YangProviderProps
```

Props for {@link YangProvider}: an already-compiled schema or a compile factory.

| Member | Type | Description |
| --- | --- | --- |
| `children?` | ReactNode \| undefined | Subtree rendered with the exposed schema. |
| `compile?` | (() => Promise<CompiledYangSchema>) \| undefined | Compilation to run in an effect on mount (§209): the first render shows a loading state and the result hydrates without mismatch. Re-runs when the factory identity changes; results of stale runs are dropped. |
| `schema?` | CompiledYangSchema \| undefined | An already-compiled schema: the provider exposes it from the first render (server render and hydration match — §209). Takes precedence over `compile`. |

### YangRunner

`@public` · Interface

```ts
export interface YangRunner
```

One long-lived runner; reuse it across tasks.

| Member | Type | Description |
| --- | --- | --- |
| `cancelAll()` | void | Reject everything still pending (shutdown); the transport itself is left alone. |
| `candidates(schema` | CompiledYangSchema, instanceXml: string, path: string): YangRunnerTask<CandidateResult> | Evaluate finite-domain candidates at a path. |
| `compile(sources` | readonly string[], options?: { enabledFeatures?: readonly string[]; maxSchemaNodes?: number; }): YangRunnerTask<YangCompileResult> | Compile inline sources; settles with `{ schema, diagnostics }`. |
| `formModel(schema` | CompiledYangSchema): YangRunnerTask<FormModel> | Build the form model for a compiled schema. |
| `validate(schema` | CompiledYangSchema, instanceXml: string, options?: { includeState?: boolean; deadlineMs?: number; }): YangRunnerTask<InstanceValidationResult> | Validate instance XML against a compiled schema. |
| `validateJson(schema` | CompiledYangSchema, json: unknown, options?: { includeState?: boolean; deadlineMs?: number; }): YangRunnerTask<InstanceValidationResult> | Validate an RFC 7951 JSON body: the task turns it into a document and validates it. |

### YangRunnerOptions

`@public` · Interface

```ts
export interface YangRunnerOptions
```

Options for {@link createYangRunner}.

| Member | Type | Description |
| --- | --- | --- |
| `parseXml(text` | string): Document | Parser for instance XML (main-thread fallback and worker host glue both need one). |
| `worker?` | YangWorkerTransport \| undefined | Worker to delegate to; absent → tasks run on the main thread (fallback). |

### YangRunnerTask

`@public` · Interface

```ts
export interface YangRunnerTask<T> extends Promise<T>
```

A task promise that can be cancelled (settles as a `YangTaskCancelledError`).

| Member | Type | Description |
| --- | --- | --- |
| `cancel()` | void | Cancel the task (settles as a `YangTaskCancelledError`). |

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

### YangTaskEnvironment

`@public` · Interface

```ts
export interface YangTaskEnvironment
```

The host supplies the DOM parser (browser `DOMParser`, xmldom in tests/SSR).

| Member | Type | Description |
| --- | --- | --- |
| `parseXml(text` | string): Document | Parser for instance XML (main-thread fallback and worker host glue both need one). |
| `signal?` | AbortSignal \| undefined | Optional cooperative cancellation for `validate` (checked at every element visit). |

### YangValidateJsonRequest

`@public` · Interface

```ts
export interface YangValidateJsonRequest
```

Validate an RFC 7951 JSON body: the task turns it into a document (adapter) and validates it.

| Member | Type | Description |
| --- | --- | --- |
| `deadlineMs?` | number | Validation deadline in milliseconds. |
| `id` | number | Request identifier (echoed in the reply). |
| `includeState?` | boolean | validateDataTree options (plain subset: includeState, deadlineMs). |
| `json` | unknown | The RFC 7951 JSON body (one top-level data node). |
| `kind` | "validate-json" | Always `validate-json`. |
| `schema` | unknown | The compiled schema is plain data and clones natively through postMessage. |

### YangWorkerCancelledReply

`@public` · Interface

```ts
export interface YangWorkerCancelledReply
```

The task was cancelled before completion (or after a `cancel`).

| Member | Type | Description |
| --- | --- | --- |
| `id` | number | Request identifier the reply answers. |
| `type` | "cancelled" | Always `cancelled`. |

### YangWorkerErrorReply

`@public` · Interface

```ts
export interface YangWorkerErrorReply
```

Failed reply: name/message only (Error objects do not clone usefully).

| Member | Type | Description |
| --- | --- | --- |
| `id` | number | Request identifier the reply answers. |
| `message` | string | Failure detail safe to surface to the host (no stack, no internals). |
| `name` | string | Error name (Error objects do not clone usefully). |
| `type` | "error" | Always `error`. |

### YangWorkerResultReply

`@public` · Interface

```ts
export interface YangWorkerResultReply
```

Successful reply for request `id`.

| Member | Type | Description |
| --- | --- | --- |
| `id` | number | Request identifier the reply answers. |
| `type` | "result" | Always `result`. |
| `value` | unknown | Task result (plain data). |

### YangWorkerSchemaPayload

`@public` · Interface

```ts
export interface YangWorkerSchemaPayload
```

Schema-carrying request payload (validate / candidates / form-model).

| Member | Type | Description |
| --- | --- | --- |
| `deadlineMs?` | number | Validation deadline in milliseconds. |
| `id` | number | Request identifier (echoed in the reply). |
| `includeState?` | boolean | validateDataTree options (plain subset: includeState, deadlineMs). |
| `instance?` | string | Instance XML text — parsed inside the task handler with the host's parser. |
| `kind` | "validate" \| "candidates" \| "form-model" | `validate`, `candidates` or `form-model`. |
| `path?` | string | Candidate path (schema-node path, e.g. `/interfaces/interface/speed`). |
| `schema` | unknown | The compiled schema is plain data and clones natively through postMessage. |

### YangWorkerTransport

`@public` · Interface

```ts
export interface YangWorkerTransport
```

Minimal Worker-like surface (browser `Worker` satisfies it; tests emulate).

| Member | Type | Description |
| --- | --- | --- |
| `get onmessage()` | ((event: { data: YangWorkerReply; }) => void) \| null; set onmessage(handler: ((event: { data: YangWorkerReply; }) => void) \| null) | Reply handler (get/set fuse into one member). |
| `postMessage(message` | YangWorkerRequest): void | Send a worker request. |
| `terminate()` | void | Release the underlying channel and stop delivering replies. |

## Type aliases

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

### OptimisticEditOutcome

`@public` · TypeAlias

```ts
export type OptimisticEditOutcome = {
    kind: "blocked";
    reason: "invalid" | "on-indeterminate" | "empty-body";
    verdict: OptimisticLocalVerdict;
} | {
    kind: "done";
    status: number;
    etag: string | undefined;
    location?: readonly YangPathSegment[];
    verdict: OptimisticLocalVerdict;
} | {
    kind: "cancelled";
} | {
    kind: "failed";
    verdict: OptimisticLocalVerdict;
    server: OptimisticServerFailure;
};
```

Outcome of one submit — plain data throughout (§211's reconcile shape).

### OptimisticEditState

`@public` · TypeAlias

```ts
export type OptimisticEditState = {
    status: "idle" | "blocked" | "sending" | "done" | "failed";
    outcome: OptimisticEditOutcome | undefined;
};
```

Lifecycle of the last optimistic submit.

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

### RestconfOperationOutcome

`@public` · TypeAlias

```ts
export type RestconfOperationOutcome = {
    kind: "done";
    status: number;
    output: Record<string, unknown> | undefined;
} | {
    kind: "cancelled";
} | {
    kind: "failed";
    message: string;
    name: string;
    httpStatus: number | undefined;
    errorType: string | undefined;
    errorTag: string | undefined;
    errorMessages: readonly string[];
};
```

Outcome of one RPC/action invocation — plain data.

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

### YangFieldValue

`@public` · TypeAlias

```ts
export type YangFieldValue = boolean | string | readonly string[] | number | readonly [null] | undefined;
```

§212 value contract: switch boolean; presence [null] | undefined; radio/select string; checkbox-group bit-name array; number number | undefined; text string.

### YangLocationMode

`@public` · TypeAlias

```ts
export type YangLocationMode = "hash" | "search";
```

URL channel carrying the selected data-resource path.

### YangRestconfSchemaState

`@public` · TypeAlias

```ts
export type YangRestconfSchemaState = {
    status: "loading";
} | {
    status: "ready";
    schema: CompiledYangSchema;
    inventory: YangLibraryInventory;
    mismatches: SchemaRevisionMismatch[];
    diagnostics: readonly ModuleSetDiagnostic[];
} | {
    status: "error";
    error: string;
};
```

Lifecycle of the discovered + compiled schema.

### YangSchemaState

`@public` · TypeAlias

```ts
export type YangSchemaState = {
    status: "loading";
} | {
    status: "ready";
    schema: CompiledYangSchema;
} | {
    status: "error";
    error: string;
};
```

Plain serializable state: the compiled schema renders fine, errors become text (never Error objects) so `JSON.stringify`/debuggers show honest values.

### YangWidget

`@public` · TypeAlias

```ts
export type YangWidget = "switch" | "presence" | "radio-group" | "select" | "checkbox-group" | "number" | "text" | "unsupported";
```

The native widget a YANG field maps to — switch, presence, radio-group, select, checkbox-group, number, text, or unsupported.

### YangWorkerReply

`@public` · TypeAlias

```ts
export type YangWorkerReply = YangWorkerResultReply | YangWorkerErrorReply | YangWorkerCancelledReply;
```

Reply to a {@link YangWorkerRequest}: result, error or cancelled.

### YangWorkerRequest

`@public` · TypeAlias

```ts
export type YangWorkerRequest = YangCompileRequest | YangWorkerSchemaPayload | YangValidateJsonRequest | {
    kind: "cancel";
    id: number;
};
```

Every message the engine worker understands.

## Functions

### compileSources

`@public` · Function

```ts
export declare function compileSources(request: YangCompileRequest): Promise<YangCompileResult>;
```

Compiled schema (incl. diagnostics) for a set of inline sources.

| Parameter | Description |
| --- | --- |
| `request` | `sources` (complete YANG texts)/`enabledFeatures`/`maxSchemaNodes`. |

**Returns:** `{ schema, diagnostics }`.

### createYangRunner

`@public` · Function

```ts
export declare function createYangRunner(options: YangRunnerOptions): YangRunner;
```

Create a long-lived task runner (worker or main-thread fallback).

| Parameter | Description |
| --- | --- |
| `options` | `worker` (absent → tasks run on the main thread) plus `parseXml` for instance XML. |

**Returns:** Long-lived runner: `submit`/`cancel` per task, settling as results, errors or cancellations.

### handleYangTask

`@public` · Function

```ts
export declare function handleYangTask(request: YangWorkerRequest, env: YangTaskEnvironment): Promise<unknown>;
```

Dispatch one request to the engine; throws on unknown kinds (protocol bugs are loud).

| Parameter | Description |
| --- | --- |
| `request` | Worker request (`compile`/`validate`/`candidates`/`form-model`/`validate-json`/`cancel`). |
| `env` | `parseXml` plus optional cooperative `signal`. |

**Returns:** Task result: schema+diagnostics, validation verdict, candidates, form model…

### spawnYangWorker

`@public` · Function

```ts
export declare function spawnYangWorker(options?: {
    name?: string;
}): Worker;
```

Spawn the module worker next to its own chunk (bundler-recognized spelling).

| Parameter | Description |
| --- | --- |
| `options` | Optional worker `name`. |

**Returns:** Module `Worker` next to its chunk.

### useCandidates

`@public` · Function

```ts
export declare function useCandidates(instance: Document | undefined, path: string | undefined, options?: CandidateOptions): CandidateResult | undefined;
```

Contextual candidates for one node path (enum/bits/boolean domains).

| Parameter | Description |
| --- | --- |
| `instance` | RFC 7951 XML document. |
| `path` | Node path to compute candidates for; absent → `undefined`. |
| `options` | `bitsSelection`/`signal`/`deadlineMs` passthrough to `evaluateCandidates`. |

**Returns:** Contextual candidates; `undefined` while loading/errored or without instance/path.

### useDataValidation

`@public` · Function

```ts
export declare function useDataValidation(instance: Document | undefined, options?: InstanceValidationOptions): InstanceValidationResult | undefined;
```

Tree-level validation of an instance document against the provider's schema.

| Parameter | Description |
| --- | --- |
| `instance` | RFC 7951 XML document to validate; absent → `undefined`. |
| `options` | `includeState`/`mounts`/`signal`/`deadlineMs` passthrough to `validateDataTree`. |

**Returns:** Tree-level verdict; `undefined` while loading/errored or without an instance.

### useFieldValidation

`@public` · Function

```ts
export declare function useFieldValidation(field: FormField | undefined, value: unknown, crossReference?: Parameters<typeof validateFormValue>[2]): FormValidationResult | undefined;
```

Form-level validation of one field value; `undefined` without a field.

| Parameter | Description |
| --- | --- |
| `field` | The field to validate; absent → `undefined`. |
| `value` | Raw field value. |
| `crossReference` | Optional cross-field reference; absent = field-local validation only. |

**Returns:** Validation verdict; `undefined` without a field.

### useFormModel

`@public` · Function

```ts
export declare function useFormModel(options?: FormModelOptions): FormModel | undefined;
```

Form metadata of the current schema; `undefined` while loading/errored.

| Parameter | Description |
| --- | --- |
| `options` | `module`/`modules` filter for the form model; absent = the whole schema. |

**Returns:** Form metadata of the current schema; `undefined` while loading/errored.

### useOptimisticEdit

`@public` · Function

```ts
export declare function useOptimisticEdit(options: OptimisticEditOptions): {
    submit: (values: FormValues, submitOptions?: OptimisticSubmitOptions) => Promise<OptimisticEditOutcome>;
    status: "idle" | "blocked" | "sending" | "done" | "failed";
    outcome: OptimisticEditOutcome | undefined;
};
```

Submit form values optimistically with local validation and reconciliation.

| Parameter | Description |
| --- | --- |
| `options` | `client`/`model`/`resource`/`path`/`method`/`schema`/`etag`/`headers`/`signal`/`onIndeterminate`. |

**Returns:** Lifecycle state plus `submit(values, submitOptions?)`.

### useRestconfNotifications

`@public` · Function

```ts
export declare function useRestconfNotifications(options: UseRestconfNotificationsOptions): RestconfNotificationsState & {
    close: () => void;
};
```

Subscribe to a RESTCONF notification stream with bounded buffering.

| Parameter | Description |
| --- | --- |
| `options` | `baseUrl`/`restconfRoot`/`encoding`/`bufferSize`/`reconnect`/`query`/`fetchImpl`/`stream`/`createEventSource`/`signal`. |

**Returns:** Bounded notification buffer plus connection state and a `close()`.

### useRestconfOperation

`@public` · Function

```ts
export declare function useRestconfOperation(client: RestconfClient | undefined, operation: FormRpcOperation | undefined, options?: RestconfOperationOptions): RestconfOperationState & {
    invoke: (input?: Record<string, unknown>) => Promise<RestconfOperationOutcome>;
    cancel: () => void;
};
```

Invoke a RESTCONF RPC or action and buffer the outcome.

| Parameter | Description |
| --- | --- |
| `client` | RESTCONF client; absent → `invoke` reports a missing-client outcome. |
| `operation` | RPC/action to invoke; absent → idle. |
| `options` | `path` (actions only)/`restconfRoot`/`headers`/`timeoutMs`/`signal`. |

**Returns:** State plus `invoke(input?)` and `cancel()`.

### useRestconfResource

`@public` · Function

```ts
export declare function useRestconfResource(client: RestconfClient | undefined, path: readonly YangPathSegment[], options?: RestconfResourceOptions): RestconfResourceState & {
    refetch: () => void;
};
```

GET a RESTCONF data resource with loading/error state and an explicit `refetch`.

| Parameter | Description |
| --- | --- |
| `client` | RESTCONF client; absent → idle state. |
| `path` | Path segments to the resource (keys / leaf-list values included). |
| `options` | `resource`/`select` extraction, `send` options, `restconfRoot` and `query` for the GET. |

**Returns:** Loading/error/data state plus an explicit `refetch`.

### useRestconfSubscription

`@public` · Function

```ts
export declare function useRestconfSubscription(options: UseRestconfSubscriptionOptions): RestconfSubscriptionHookState & {
    close: () => void;
};
```

Establish a RESTCONF subscription and buffer its notifications.

| Parameter | Description |
| --- | --- |
| `options` | `baseUrl`/`restconfRoot`/`filter`/`encoding`/`bufferSize`/`reconnect`/`query`/`fetchImpl`/`stream`/`createEventSource`/`signal`. |

**Returns:** Bounded notification buffer plus state-change buffer, subscription id/uri and a `close()`.

### useRestconfTree

`@public` · Function

```ts
export declare function useRestconfTree(options: UseRestconfTreeOptions): UseRestconfTreeResult;
```

Enumerate a RESTCONF list and expand entries on demand.

| Parameter | Description |
| --- | --- |
| `options` | `client`/`schema`/`parentPath`/`list`/`content`/`query`/`restconfRoot`/`signal`. |

**Returns:** Listing state plus per-entry expansions and `refreshList`/`expand`/`collapse`/`refresh`.

### useValidatedGetBody

`@public` · Function

```ts
export declare function useValidatedGetBody(options: UseValidatedGetBodyOptions): ValidatedGetBodyState & {
    cancel: () => void;
};
```

Validate an RFC 7951 body against a compiled schema (main thread or worker).

| Parameter | Description |
| --- | --- |
| `options` | `schema`/`body`/`worker`/`parseXml`/`includeState`/`mounts`/`signal`/`deadlineMs`. |

**Returns:** Validation state plus a `cancel()`.

### useYangField

`@public` · Function

```ts
export declare function useYangField(model: FormModel | undefined, path: string | undefined, options?: YangFieldSpecOptions): YangFieldSpec | undefined;
```

The auto-widget decision as a hook: memoized over (model, path, radioThreshold) so a fresh options literal does not recompile.

| Parameter | Description |
| --- | --- |
| `model` | Compiled form model (from {@link useFormModel} or a provider); absent → `undefined`. |
| `path` | Form path to spec (e.g. `/oven/turned-on`); absent → `undefined`. |
| `options` | `radioThreshold` override; absent = the default threshold. |

**Returns:** Widget spec (control, target, label, help…) or `undefined` while model/path are absent.

### useYangLocation

`@public` · Function

```ts
export declare function useYangLocation(options?: UseYangLocationOptions): YangLocation;
```

Read and write the selected data-resource path through the URL.

| Parameter | Description |
| --- | --- |
| `options` | `mode` override (`"hash"` default \| `"search"`). |

**Returns:** `{ path, setPath }` — the selected path plus its writer (pushState; null clears it).

### useYangRestconfSchema

`@public` · Function

```ts
export declare function useYangRestconfSchema(options: UseYangRestconfSchemaOptions): YangRestconfSchemaState;
```

Discover the server, load its YANG Library and compile the root module.

| Parameter | Description |
| --- | --- |
| `options` | `baseUrl`/`rootSource`/`restconfRoot`/`libraryResource`/`fetchImpl`/`parseXml`/`schemaSource`/`schemaUrlTemplate`/`getSchema`/`signal`/`budget`. |

**Returns:** Discovery/compile state (`loading` | `ready` | `error`).

### useYangSchema

`@public` · Function

```ts
export declare function useYangSchema(): YangSchemaState;
```

Current schema state; using hooks outside a provider reports an explicit error state.

**Returns:** `{ status: "loading" }` | `{ status: "ready"; schema }` | `{ status: "error"; error }`.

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

### validateOptimisticValues

`@public` · Function

```ts
export declare function validateOptimisticValues(fields: readonly FormField[], values: FormValues): OptimisticLocalVerdict;
```

Validate submitted values against the model's fields (local pass).

| Parameter | Description |
| --- | --- |
| `fields` | Model fields to validate. |
| `values` | Submitted values. |

**Returns:** Local verdict: `status` (`valid` | `indeterminate` | `invalid`) plus the problems found.

### YangField

`@public` · Function

```ts
export declare function YangField(props: YangFieldProps): ReactElement | null;
```

The balise: renders the widget `yangFieldSpec` picks for `path`, controlled over §212. Renders `null` on an unknown path — never a guessed verdict.

| Parameter | Description |
| --- | --- |
| `props` | `model`/`path`/`name`/`options` plus controlled `value`/`onChange`/`disabled`/`required`/`className`. |

**Returns:** The rendered control, or `null` on an unknown path.

### YangProvider

`@public` · Function

```ts
export declare function YangProvider(props: YangProviderProps): ReactElement;
```

Exposes a compiled schema; initialization happens in an effect, never in render.

| Parameter | Description |
| --- | --- |
| `props` | `schema` (exposed from the first render) or `compile` (run in an effect; stale runs dropped) plus `children`. |

**Returns:** Context provider element.

## Variables

### SUBSCRIPTION_STATE_CHANGE_TYPES

`@public` · Variable

```ts
SUBSCRIPTION_STATE_CHANGE_TYPES: readonly ["subscription-started", "subscription-modified", "subscription-terminated", "subscription-suspended", "subscription-resumed", "subscription-completed", "replay-completed"]
```

Application state-change notification names of RFC 8639 §2.7 (delivered in their own SSE messages).

### YANG_WORKER_REQUEST_KINDS

`@public` · Variable

```ts
YANG_WORKER_REQUEST_KINDS: readonly ["compile", "validate", "candidates", "form-model", "validate-json", "cancel"]
```

Names the engine worker understands — check with `isYangWorkerRequest` in custom hosts.

## Classes

### YangTaskCancelledError

`@public` · Class

```ts
export declare class YangTaskCancelledError extends Error
```

Error the runner recognizes as a cancelled task (maps to a `cancelled` reply).

| Member | Type | Description |
| --- | --- | --- |
| `constructor` | () | Constructs a new instance of the `YangTaskCancelledError` class |
