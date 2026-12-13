# React — `yang-browser-engine/react`

Headless React bindings (`>=18 <20`). No component kit — the single native-element
`<YangField>` is the deliberate exception. Everything else is hooks and a
worker runner, so the engine stays embeddable in any UI.

## Where to start

- **Schema**: `YangProvider` + `useYangSchema` load and cache a compiled
  schema; `useYangRestconfSchema` discovers and compiles a server's library.
- **Forms**: `useFormModel` builds a form from a schema; `useFieldValidation` /
  `useDataValidation` check values; `useCandidates` probes legal values.
- **RESTCONF**: `useRestconfResource` loads a resource; `useRestconfOperation`
  runs RPCs/actions; `useValidatedGetBody` builds a validated GET body;
  `useOptimisticEdit` applies an edit optimistically with server-failure
  rollback; `useRestconfTree` walks a datastore tree.
- **Live**: `useRestconfNotifications` streams notifications;
  `useRestconfSubscription` manages subscription lifecycle;
  `useYangLocation` tracks browser location for schema selection.
- **Workers**: `createYangRunner` + `spawnYangWorker` move compilation off the
  main thread; `handleYangTask` / `compileSources` / `YANG_WORKER_REQUEST_KINDS`
  are the worker-side protocol.

Signature-level surface: [yang-browser-engine-react.api.md](./yang-browser-engine-react.api.md).
