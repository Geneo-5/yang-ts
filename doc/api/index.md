# Core — `yang-browser-engine`

The browser-first YANG 1.1 engine. Accepts module text and configuration;
transport and UI stay at the edges. No Node, no network at import time —
the RESTCONF client takes a caller-supplied `fetch`-like source, so the same
code runs in a browser, a worker, or Node.

## Where to start

- **Parse + resolve + compile**: `parseYang` → `resolveModuleSet` →
  `compileYangModules`. The compiler produces a `CompiledYangSchema` you can
  serialize (`serializeCompiledSchema` / `deserializeCompiledSchema`) and
  ship to a worker or a static page.
- **Validate**: `validateDataTree` checks an instance against the compiled
  schema; `evaluateCandidates` probes legal values for a node;
  `buildAccessibleTree` + `createConstraintEvaluator` power XPath-style
  evaluation.
- **Forms**: `createFormModel` turns a compiled schema into a flat field list;
  `validateFormValue` / `canonicalFormOf` check and normalize values;
  `activeCaseFields` / `activeRequiredValues` / `listEntryFields` /
  `withListEntry` drive case and list-entry binding; `formValuesToRestconfBody`
  / `formPathToYangPathSegments` map form state back to RESTCONF requests.
- **RESTCONF**: `createRestconfClient` + the `createRestconf*Request` family
  build and send requests; `discoverRestconfRoot` / `readSchemaMounts` /
  `discoverMountPointInstances` / `prepareSchemaMounts` walk a server's
  library; `compileMountedSchema` + `createMountedSchemaCache` compile what
  it serves; `createRestconfNotificationStream` + subscriptions drive live
  updates; `createRestconfYangPatchRequest` applies YANG patches.

## What is not here

- No NETCONF transport, no XML encoding (JSON only), no authentication flows
  (the host supplies headers through the client's header source).
- No React or Next.js code — those ship under their own sub-paths.
- Conformance is **partial** in places — see
  [`../CONFORMANCE.md`](../CONFORMANCE.md) before trusting a row.

Signature-level surface: [yang-browser-engine.api.md](./yang-browser-engine.api.md).
