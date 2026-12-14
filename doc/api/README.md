# yang-browser-engine API

Three published surfaces, each with a narrative below and a generated contract
report (signature-level, do not edit — regenerate with `npm run docs:api`):

| Surface | Narrative | Contract report |
| --- | --- | --- |
| `yang-browser-engine` (core) | [index.md](./index.md) | [yang-browser-engine.api.md](./yang-browser-engine.api.md) |
| `yang-browser-engine/react` | [react.md](./react.md) | [yang-browser-engine-react.api.md](./yang-browser-engine-react.api.md) |
| `yang-browser-engine/next` | [next.md](./next.md) | [yang-browser-engine-next.api.md](./yang-browser-engine-next.api.md) |

The contract reports pin the public surface — they are signature-level and
intentionally terse, not a tutorial. The narratives teach how to **use** the
system end to end: install, compile, validate, build forms, talk RESTCONF,
and wire it into React or a static Next.js export. For conformance status per
RFC area, see [`../CONFORMANCE.md`](../CONFORMANCE.md) — it is the authority,
not these pages.

Both reports carry zero API Extractor warnings as of the last regeneration;
if yours shows any, regenerate with `npm run docs:api` and check the console
output before trusting the surface.
