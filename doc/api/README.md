# yang-ts API

Three published surfaces, each with a narrative below and a generated
reference page (signature-level, do not edit — regenerate with
`npm run docs:generated`):

| Surface | Narrative | Reference (generated) |
| --- | --- | --- |
| `yang-ts` (core) | [index.md](./index.md) | [generated/index.md](./generated/index.md) |
| `yang-ts/react` | [react.md](./react.md) | [generated/react.md](./generated/react.md) |
| `yang-ts/next` | [next.md](./next.md) | [generated/next.md](./generated/next.md) |

The narratives teach how to **use** the system end to end: install, compile,
validate, build forms, talk RESTCONF, and wire it into React or a static
Next.js export. The generated pages pin the public surface — résumés,
parameters, returns, members and examples — straight from the commented
sources. For conformance status per RFC area, see
[`../CONFORMANCE.md`](../CONFORMANCE.md) — it is the authority, not these pages.

Both come from `npm run docs:generated` (build + doc model + generator) —
never by CI. If api-extractor prints a warning during regeneration, stop and
fix the source instead of trusting the surface.
