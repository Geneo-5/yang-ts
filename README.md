# yang-browser-engine

Browser-first TypeScript foundation for compiling YANG 1.1 schemas and exposing them to user interfaces. The engine parses YANG, resolves module sets, compiles an effective schema, evaluates `must`/`when` constraints and validates instance data, but it is not a complete or conformance-tested YANG implementation: see [Status](#status).

```ts
import { parseYang } from "yang-browser-engine";

const module = parseYang(`module demo { yang-version 1.1; namespace "urn:demo"; prefix d; }`);
console.log(module.argument); // demo
```

The package parses the generic YANG statement grammar into a source-located AST, resolves module import/include closures through an injected async loader, and has an **initial semantic compiler** for source-linked schema trees, use-site grouping expansion with refinements, augments, deviations, identities and optional `if-feature` filtering. It also includes a form helper that turns the compiled schema into typed field metadata (data, RPC/action input/output, choice/case structure) with local type checks, and optional browser entries: a RESTCONF client, RFC 8040 §6 notification streams, a precompile CLI and headless React bindings. The package evaluates compiled `must`/`when` expressions over RFC 7950 accessible trees (XPath 1.0 through the `xpath` package) and validates instance data and finite-domain candidate values with valid/invalid/indeterminate results. These layers are partial: complete RFC 7950 semantics are not implemented, and the remaining defects and milestones are listed in [ROADMAP.md](./ROADMAP.md). See [ARCHITECTURE.md](./doc/ARCHITECTURE.md) for scope and design, [ROADMAP.md](./ROADMAP.md) for milestones, and [TESTING.md](./doc/TESTING.md) for validation gates and coverage policy.

## Module dependencies

```ts
import { parseYang, resolveModuleSet } from "yang-browser-engine";

const root = parseYang(rootYangText);
const moduleSet = await resolveModuleSet([root], {
  async loadModule(name, revision) {
    // Return YANG source text, parsed modules, candidate revisions, or undefined.
    return moduleStore.get(name, revision);
  },
  async loadSubmodule(name, revision) {
    return submoduleStore.get(name, revision);
  },
});
moduleSet.modules;      // Stable module closure, sorted by name and revision
moduleSet.submodules;   // Included submodules
moduleSet.diagnostics;  // Missing, ambiguous, cyclic, or malformed dependencies
```

The loader is transport-neutral, so browser applications can supply bundled modules, IndexedDB, or their own fetch/YANG Library integration. Unpinned imports select the newest available revision; pinned `revision-date` imports require that exact revision.

For a feature-specific effective tree, pass enabled feature identities to `compileYangModules`:

```ts
import { compileYangModules } from "yang-browser-engine";

const schema = compileYangModules(moduleSet, {
  enabledFeatures: new Set(["ietf-interfaces:if-mib", "ietf-if-extensions:loopback"]),
});
```

Feature-expression evaluation supports `not`, `and`, `or`, parentheses, and imported prefixes. Omitting `enabledFeatures` retains all feature-gated nodes and records their requirements in the IR.

## Form helper

```ts
import { createFormModel, parseYang, validateFormValue } from "yang-browser-engine";

const module = parseYang(ovenYangSource);
const form = createFormModel(module);
const timing = form.fields.find(field => field.path === "/insert-food/input/time")!;

timing.options; // [{ value: "now", label: "now", description: "..." }, ...]
timing.help;    // YANG description, when present

const result = validateFormValue(timing, "now");
// result.status: "valid" | "invalid" | "indeterminate"
// result.errors: displayable local validation errors
// result.pending: must/when/if-feature or unsupported checks not evaluated
```

The form helper is built on the compiled schema (`CompiledYangSchema`), so `uses`, augments and deviations arrive already applied, choices are exposed with their case structure and `form.operations` lists rpcs **and** actions. Pass a parsed module to `createFormModel` as a compatibility entry — it is then compiled on the fly (pass `modules` to resolve imported typedefs). Type/range/length checks are performed locally. Patterns outside the supported XML Schema/JavaScript subset, leafref/identityref values checked without a `FormCrossReference` context, and unresolved types are marked indeterminate; `must`, `when` and `if-feature` expressions are returned as pending with their YANG `error-message` when available. This avoids presenting partial checks as full model validation. Range, length, pattern, fraction-digits, identityref-base and bits restrictions travel on a serializable descriptor carried by the field, so copies, clones and reactive proxies keep validating. Notification payloads are not modeled as form fields (they arrive by stream).

## RPC and RESTCONF helpers

`createFormModel` exposes RPCs in `form.operations`, with separate `inputFields` and `outputFields`. Helpers prepare RESTCONF paths and JSON envelopes; they never perform network requests:

```ts
import { createRestconfRpcRequest, nodeToRestconfDataPath } from "yang-browser-engine";

const insertFood = form.operations.find(operation => operation.name === "insert-food")!;
const request = createRestconfRpcRequest(insertFood, { time: "now" });
// POST /restconf/operations/oven:insert-food
// { "oven:input": { "time": "now" } }

const uri = nodeToRestconfDataPath([
  { module: "ietf-interfaces", name: "interfaces" },
  { module: "ietf-interfaces", name: "interface", keys: [{ name: "name", value: "eth0" }] },
]);
// /restconf/data/ietf-interfaces:interfaces/interface=eth0

const target = [
  { module: "ietf-interfaces", name: "interfaces" },
  { module: "ietf-interfaces", name: "interface", keys: [{ name: "name", value: "eth0" }] },
];
const get = createRestconfGetRequest(target);
const set = createRestconfSetRequest(target, {
  module: "ietf-interfaces", name: "interface", data: { name: "eth0", enabled: true },
});
const update = createRestconfUpdateRequest(target, {
  module: "ietf-interfaces", name: "interface", data: { enabled: false },
});
const remove = createRestconfDeleteRequest(target);
const filtered = createRestconfGetRequest([], "/restconf", {
  content: "config", depth: 2, fields: "ietf-interfaces:interfaces/interface(name,enabled)",
  filter: "/ietf-interfaces:interfaces/interface[enabled='true']",
});
```

`nodeToXPath(contextModule, path)` is a separate helper for YANG XPath expressions and uses prefixes declared by the context module. RESTCONF data resource paths follow RFC 8040 URI rules; they are not XPath strings. The current helpers build paths from caller-supplied schema path segments and do not yet compile a schema or verify that nodes and list keys exist.

For collection/resource operations, `createRestconfGetRequest` prepares GET, `createRestconfAddRequest(parent, resource)` prepares POST creation under a parent, `createRestconfSetRequest` prepares PUT replacement, `createRestconfUpdateRequest` prepares plain PATCH merge, and `createRestconfDeleteRequest` prepares DELETE. `readRestconfData(response, module, name)` unwraps a JSON response node. In RESTCONF, POST creates a child resource; PATCH performs a partial merge update. There is no general POST update operation. These methods and JSON envelopes follow [RFC 8040 §§4.4–4.7](https://datatracker.ietf.org/doc/html/rfc8040#section-4).

Every RESTCONF request builder accepts an optional `RestconfQueryParameters` record after the RESTCONF root argument. Values are URL-encoded; standard parameters such as `content`, `depth`, `fields`, and `filter` can be passed along with server extensions. The helper leaves method/parameter compatibility to the caller and server (for example, `insert` and `point` apply to ordered-by-user list or leaf-list edits).

RFC 8527 NMDA datastore resources are available through `nodeToRestconfDatastorePath` and `createRestconfDatastoreRequest`. Use the namespace-qualified identities `ietf-datastores:operational`, `ietf-datastores:running`, and `ietf-datastores:intended`; custom datastore identities can also be passed module-qualified. `createRestconfNmdaProbeRequest()` prepares a `HEAD /restconf/ds/ietf-datastores:operational` capability probe. On operational datastore GETs, `{ "with-origin": true }` emits the presence-only `?with-origin` flag; `false` omits it. The helper exposes datastore requests and does not discover server capabilities or enforce whether a datastore is writable. NMDA server support is advertised through the operational datastore resource and YANG Library as specified by [RFC 8527](https://datatracker.ietf.org/doc/html/rfc8527).

## Precompiling schemas

Compilation is the expensive step; `yang-browser-engine precompile` does it at build time so the browser only loads the result:

```sh
npx yang-browser-engine precompile src/yang/*.yang --features my-module:my-feature --out public
```

It writes `public/yang-schema.json` (the versioned serialized schema), verbatim copies under `public/yang-modules/`, and `public/yang-manifest.json` (module name/revision/namespace/file inventory). In the browser, load and revive the bundle without the parser or compiler:

```ts
import { deserializeCompiledSchema } from "yang-browser-engine";
const payload = JSON.parse(await (await fetch("yang-schema.json")).text());
const schema = deserializeCompiledSchema(payload); // → CompiledYangSchema
```

`deserializeCompiledSchema` throws `CompiledSchemaFormatError` with a `code` (`format`, `version`, `structure`) when the artifact is stale or corrupt — recompile with the matching release. Parse errors, module-set diagnostics and compile diagnostics make the CLI exit 2 and write nothing.

`readSchemaMounts(client)` reads the `/schema-mounts` container (RFC 8528 §3.2) through a RESTCONF client: it returns the namespace prefix → URI map and the mount-point entries keyed `module:label` (`config`, `inline` | `shared-schema`, `parent-reference`), answers with no mounts when the container is missing, and propagates any other failure. Pass `{ path }` to read an NMDA operational datastore instead of the default `/restconf/data/` subtree.

`discoverMountPointInstances(schema, document)` walks a loaded operational document against the compiled schema and produces, for every mount-point instance, its `module:label` key and its RESTCONF data path with list keys (`YangPathSegment[]`). Descent stops at each mount-point element (mounted data is not parent-defined); a path whose key leaves cannot be read is reported with a reason, never invented.

`readMountedYangLibrary(client, instancePath, { libraryResource?, datastore? })` reads the YANG Library copied into one mount-point instance (RFC 8528 §3.3/§6): it probes `ietf-yang-library:yang-library` (RFC 8525) first and falls back to `ietf-yang-library:modules-state` (RFC 7895) on a 404 — a fixed `libraryResource` overrides the order — and answers the flattened inventory plus the cache id (`content-id` / `module-set-id`) and the flavour that answered. Pass `datastore: "ietf-datastores:operational"` to read an NMDA operational datastore instead of the `/restconf/data/` subtree. It answers `undefined` when the instance carries no library data and propagates any other failure; compilation and verdicts belong to the preparation step.

`compileMountedSchema(inventory, { baseUrl, kind, id?, instancePath?, cache?, fetchImpl? })` compiles one mount-point instance's schema through the existing pipeline: it fetches each implement module's source from its library `location` (deviation modules included, as roots), resolves the transitive closure with a location-only loader, and hands the set to `compileYangModules` with the inventory's compile inputs (features and deviations, 10.2.1). It answers `{ status: "compiled", schema }` — compile diagnostics stay on `schema.diagnostics` for the host — or `{ status: "unavailable", reason }` when a root carries no location, cannot be fetched or parsed, or resolution reports a diagnostic; it never invents a schema. The cache of rule (c) answers by base URL plus `content-id`/`module-set-id` for a shared-schema mount and by base URL plus instance path plus id for an inline mount (same id does not guarantee equal contents inline); pass `cache: createMountedSchemaCache()` to share compilations across instances.

`prepareSchemaMounts({ client, schema, document, datastore?, libraryResource?, baseUrl, cache?, fetchImpl?, signal?, maxInstances? })` is the preparation step of RFC 8528 rule (a): it reads `/schema-mounts` (2.9.1), discovers the mount-point instances in a loaded operational document (2.9.2), reads each instance's YANG Library (2.9.3) and compiles it (2.9.4), then answers a **synchronous** `MountedSchemaProvider` plus a per-instance report. The verdicts of rule (d) live here: no `/schema-mounts` entry → `void` (the provider answers `undefined`, the engine reports `schema-mount-void`); an instance that cannot be read or compiled → `unavailable` (the provider answers a thenable, which the synchronous validator maps to `pending.schema-mount-unavailable` — indeterminate, never invalid). `config` and `parent-reference` (with the `namespace` map) are copied into each `MountedSchemaResult`. Provider granularity is one answer per mount-point node: a shared-schema compile serves every instance (one compile per content-id), an inline compile serves only a single-instance mount point — several inline instances may carry different schemas, so those answer unavailable rather than serve a guessed one. One `signal` threads through the whole preparation (/schema-mounts, every library probe, every schema fetch) and rejects promptly when aborted — retries come from the client's own rules, configured at client creation; module-source fetches are plain GETs and carry no retry. A shared-schema library is read once per mount point (all instances MUST carry the same content-id), falling back to per-instance reads if the anchored read fails; `maxInstances` bounds the number of YANG Library reads performed — void and path-less instances never consume it, and instances beyond the budget are reported unavailable with the budget named, never served.

For devices whose models are not known at build time, `createRestconfModuleLoader` fetches the device's YANG Library and compiles in the browser. Check a precompiled bundle against the device before using it: `compileInputsFromInventory(inventory)` turns a device inventory into compiler inputs — a flat `module:feature` `enabledFeatures` set (implement entries only) and the deviation module names to load alongside the implement modules (deduped, self-references kept for the compiler to judge). Feature names are unqualified in the library and are attributed to the entry's module.

`findSchemaLibraryMismatches(schema, yangLibraryInventory(payload))` returns the actionable differences (revision drift, modules the device dropped, `implement` modules the bundle lacks). The page chooses precompiled or discovered explicitly — a non-empty mismatch list is a decision, not an error the engine makes for you.

## RESTCONF JSON ↔ instance trees

RESTCONF bodies are RFC 7951 JSON; the engine validates XML documents. The adapter bridges both ways:

```ts
import { yangJsonToDocument, documentToYangJson } from "yang-browser-engine";

const doc = yangJsonToDocument(schema, body, { document: new DOMParser().parseFromString("<x/>", "application/xml") });
const verdict = validateDataTree(schema, doc);          // validate the RESTCONF response
const edited = documentToYangJson(schema, doc);         // send it back as a PUT body
```

Module-qualified member names appear only at namespace changes; int64/uint64/decimal64 stay strings; `empty` is `[null]`; `bits` are space-separated strings; unknown or ambiguous members raise `YangJsonError` naming the JSON path.

## Running the requests: RESTCONF client, notifications, React

The request builders are paired with an optional browser client and React bindings, both shipped as optional entries that never enter the compiler core:

- `createRestconfClient({ baseUrl, fetchImpl, headers, credentials, signal })` executes builder-produced requests through an injected `fetch` (no global access at import time), maps RFC 8040 `ietf-restconf:errors` to typed `RestconfRequestError`s, reads `Location`/`ETag`/`Last-Modified`, supports timeouts, opt-in retry for idempotent methods only, and wraps browser network failures (`TypeError`, CORS preflight) in a `RestconfNetworkError` carrying the CORS checklist.
- `createRestconfNotificationStream` subscribes to RFC 8040 §6 SSE streams discovered from `ietf-restconf-monitoring:restconf-state`, with capped exponential reconnect and cleanup.
- `yang-browser-engine/react` (optional peer dependency) exposes `YangProvider`/`useYangSchema` plus headless hooks — `useFormModel`, `useFieldValidation`, `useDataValidation`, `useCandidates`, `useRestconfResource`, `useRestconfOperation`, `useRestconfNotifications`, `useYangRestconfSchema`, `useRestconfSubscription`, `useValidatedGetBody`, `useYangLocation`, `useOptimisticEdit`, `useRestconfTree` — the single native-element balise `<YangField>` (with `yangFieldSpec`/`useYangField`; accepts a `className` passthrough onto the emitted control or group fieldset), and `createYangRunner`/`spawnYangWorker` to run compilation and validation in a Web Worker with a main-thread fallback. Tested range: `react >=18 <20` (React 18 leg: type-check, jsdom suites and the Pages Router e2e; React 19: the full gate).

See [GUIDE.md](./doc/GUIDE.md) for end-to-end usage of each.

## Browser example

After building, serve the repository root over HTTP and open [`examples/browser-usage.html`](./examples/browser-usage.html). It parses the Sysrepo oven model in the browser (through the bundled `dist/browser.js` emitted by `npm run build`), populates the `insert-food` timing enum, validates the selected value, and previews the corresponding RESTCONF RPC request. The example does not send the request, resolve typedefs, apply augments, or evaluate `must`/`when` constraints.

## Next.js static-export example

[`examples/next-static/`](./examples/next-static/) is a runnable App Router console. It discovers the `oven` module from a RESTCONF YANG Library, builds configuration and RPC forms in the browser, validates type restrictions, and sends a PATCH or RPC request. Start its in-memory API with `npm run next-static:serve`, then follow [NEXTJS.md](./doc/NEXTJS.md) to build and serve the export — the export must be served over HTTP (e.g. `npx serve examples/next-static/out`), never opened as a `file://` document. The E2E commands build the site and run Chromium checks at the root and under `/yang-console`.

## Status

This is a pre-1.0 engine, not a conformance-tested YANG implementation. Where an area is only partly implemented, the engine reports `indeterminate`/`pending` instead of a pass; the correctness review of 2026-11-26 closed the review findings (leafrefs through typedefs, `choice`/`case` validation, `unique` semantics, identityref XML prefixes, partial-pattern handling — see `doc/CONFORMANCE.md`).

- [CONFORMANCE.md](./doc/CONFORMANCE.md) records the status of each RFC area and its known gaps; it is the authority on what is implemented.
- [GUIDE.md](./doc/GUIDE.md) is the end-to-end usage guide (pipeline, validation, forms, RFC 7951 JSON, RESTCONF, precompilation, untrusted-source safety).
- [ROADMAP.md](./ROADMAP.md) lists the open defects by stage and the priority order for fixing them.
- `capabilities` in the bundle reports possession of a feature layer, not conformance; `validation` is `partial` (see `doc/CONFORMANCE.md` for the exact rows).
- The optional YANG Library loader (`createRestconfModuleLoader`) reads RFC 7895/8525 payloads — `baseUrl` is the server origin and `restconfRoot` (default `/restconf`) carries the root (a root-suffixed `baseUrl` keeps working, deprecated), including RFC 8525 nested `submodule` lists and `import-only-module` entries — and forwards `AbortSignal`s; its request shapes are covered by simulated fetches and the in-memory HTTP mock used by the Next.js E2E example.
- Resource budgets cover module loading (counts, source characters, deadline, `maxDepth`), grouping/`uses` fan-out (`maxSchemaNodes`) and validation/candidate evaluation (`deadlineMs`, `AbortSignal`); pattern compilation is guarded against oversized and ReDoS-shaped regexes. A single XPath expression still cannot be interrupted mid-evaluation — long-running stores need the host's worker isolation (see `createYangRunner`).

## Development

Requires Node.js 24+ for development tooling (`engines.node`). `npm test` is self-sufficient — a `pretest` hook builds `dist/` first (the real-browser suite additionally needs `npx playwright install chromium`, installed as a dev-time action; without it the suite announces its own skip). The published runtime is ESM targeting ES2022 and uses no Node APIs.

```sh
npm install
npm test        # builds first via pretest
npm run build   # dist + examples/standalone.html
npm run typecheck
```
