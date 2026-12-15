# Core — `yang-browser-engine`

The browser-first YANG 1.1 engine. Accepts module text and configuration;
transport and UI stay at the edges. No Node, no network at import time —
the RESTCONF client takes a caller-supplied `fetch`-like source, so the same
code runs in a browser, a worker, or Node.

Reference (generated from the commented sources, signature-level):
[generated/index.md](./generated/index.md).

## Install

```sh
npm install yang-browser-engine
```

Import from the root — no sub-path needed for the core:

```ts
import { parseYang, resolveModuleSet, compileYangModules } from 'yang-browser-engine';
```

## The pipeline, end to end

### 1. Parse

`parseYang(source, options?)` turns YANG text into a `YangModule`. It throws
on syntax errors; it does not resolve imports or check semantics.

### 2. Resolve

`resolveModuleSet(roots, loader, constraints?)` walks the transitive import
closure. `loader` is your job — it receives a module name and must return the
parsed `YangModule` (or throw). `constraints.budget` caps the work.

### 3. Compile

`compileYangModules(moduleSet, options?)` produces a `CompiledYangSchema`.
Always inspect `schema.diagnostics` before trusting it — the compiler reports
problems instead of throwing. The schema is serializable
(`serializeCompiledSchema` / `deserializeCompiledSchema`), so it can be built
once and shipped to a worker or a static page.

### 4. Validate

`validateDataTree(schema, instance, options?)` checks an XML `Document`
against the compiled schema. It never throws for invalid data — read
`result.status` and `result.issues`. `evaluateCandidates(schema, instance,
path, options?)` probes which choice/case candidates apply at a node;
`buildAccessibleTree` + `createConstraintEvaluator` power XPath-style
evaluation.

### 5. Forms

`createFormModel(schema | module, options?)` flattens a compiled schema into
a field list — the entry point for generated forms. Then:

- `yangFieldSpec(model, path, options?)` picks the widget (text, number,
  select, radio, ...) for a field;
- `validateFormValue(field, value, crossReference?)` checks one value;
- `canonicalFormOf(field, value)` renders it in the canonical on-the-wire form;
- `activeCaseFields(model, selected?)` / `activeRequiredValues` /
  `listEntryFields` / `withListEntry` drive case and list-entry binding;
- `formValuesToRestconfBody(model, values)` / `formPathToYangPathSegments`
  map form state back to RESTCONF requests.

### 6. RESTCONF

`createRestconfClient({ baseUrl, fetchImpl?, headers?, ... })` builds a client;
the `createRestconf*Request` family builds and sends requests. Discovery walks
a server's library: `discoverRestconfRoot` / `readSchemaMounts` /
`discoverMountPointInstances` / `prepareSchemaMounts`; `compileMountedSchema` +
`createMountedSchemaCache` compile what it serves. Live updates:
`createRestconfNotificationStream` + the subscription helpers. YANG patches:
`createRestconfYangPatchRequest`.

## What is not here

- No NETCONF transport, no XML encoding (JSON only), no authentication flows
  (the host supplies headers through the client's header source).
- No React or Next.js code — those ship under their own sub-paths.
- Conformance is **partial** in places — see
  [`../CONFORMANCE.md`](../CONFORMANCE.md) before trusting a row.

Signature-level surface: [yang-browser-engine.api.md](./yang-browser-engine.api.md).
