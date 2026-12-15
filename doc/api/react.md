# React — `yang-browser-engine/react`

Headless React bindings (`>=18 <20`). No component kit — the single native-element
`<YangField>` is the deliberate exception. Everything else is hooks and a
worker runner, so the engine stays embeddable in any UI.

Reference (generated from the commented sources, signature-level):
[generated/react.md](./generated/react.md).

## Install

```sh
npm install yang-browser-engine react react-dom
```

```ts
import { YangProvider, useFormModel, useFieldValidation } from 'yang-browser-engine/react';
```

## The wiring, end to end

### 1. Provide a schema

`YangProvider` loads and caches a compiled schema; `useYangSchema` reads it.
For a live server, `useYangRestconfSchema` discovers and compiles the server's
library instead of taking a pre-built schema.

### 2. Build a form

`useFormModel` turns the provided schema into a flat field list — the React
entry point for generated forms. `<YangField>` renders one field natively;
everything else is yours to render from the model.

### 3. Validate

`useFieldValidation` checks one field value; `useDataValidation` checks a whole
tree; `useCandidates` probes legal values for a node.

### 4. Talk RESTCONF

- `useRestconfResource` loads a resource;
- `useRestconfOperation` runs RPCs/actions;
- `useValidatedGetBody` builds a validated GET body;
- `useOptimisticEdit` applies an edit optimistically with server-failure rollback;
- `useRestconfTree` walks a datastore tree.

### 5. Live updates

`useRestconfNotifications` streams notifications; `useRestconfSubscription`
manages subscription lifecycle; `useYangLocation` tracks browser location for
schema selection.

### 6. Workers

`createYangRunner` + `spawnYangWorker` move compilation off the main thread;
`handleYangTask` / `compileSources` / `YANG_WORKER_REQUEST_KINDS` are the
worker-side protocol.

## What is not here

- No opinionated component kit, no CSS, no routing — bring your own UI.
- Conformance is **partial** in places — see
  [`../CONFORMANCE.md`](../CONFORMANCE.md) before trusting a row.

Signature-level surface: [yang-browser-engine-react.api.md](./yang-browser-engine-react.api.md).
