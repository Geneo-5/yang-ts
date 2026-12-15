# yang-ts API

Three published surfaces, each with a narrative below and a generated contract
report (signature-level, do not edit — regenerate with `npm run docs:api`):

| Surface | Narrative | Reference (generated) | Contract report |
| --- | --- | --- | --- |
| `yang-ts` (core) | [index.md](./index.md) | [generated/index.md](./generated/index.md) | [yang-ts.api.md](./yang-ts.api.md) |
| `yang-ts/react` | [react.md](./react.md) | [generated/react.md](./generated/react.md) | [yang-ts-react.api.md](./yang-ts-react.api.md) |
| `yang-ts/next` | [next.md](./next.md) | [generated/next.md](./generated/next.md) | [yang-ts-next.api.md](./yang-ts-next.api.md) |

The contract reports pin the public surface — they are signature-level and
intentionally terse, not a tutorial. The narratives teach how to **use** the
system end to end: install, compile, validate, build forms, talk RESTCONF,
and wire it into React or a static Next.js export. For conformance status per
RFC area, see [`../CONFORMANCE.md`](../CONFORMANCE.md) — it is the authority,
not these pages.

The generated reference pages come from the commented sources via
`npm run docs:generated` (build + reports + generator) — never by CI. They
are signature-level with résumés, parameters, returns, members and examples;
narratives teach the guided path, generated pages are the reference.

Both reports carry zero API Extractor warnings as of the last regeneration;
if yours shows any, regenerate with `npm run docs:api` and check the console
output before trusting the surface.
