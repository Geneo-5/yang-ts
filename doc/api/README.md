# yang-browser-engine API

Three published surfaces, each with a narrative below and a generated contract
report (signature-level, do not edit — regenerate with `npm run docs:api`):

| Surface | Narrative | Contract report |
| --- | --- | --- |
| `yang-browser-engine` (core) | [index.md](./index.md) | [yang-browser-engine.api.md](./yang-browser-engine.api.md) |
| `yang-browser-engine/react` | [react.md](./react.md) | [yang-browser-engine-react.api.md](./yang-browser-engine-react.api.md) |
| `yang-browser-engine/next` | [next.md](./next.md) | [yang-browser-engine-next.api.md](./yang-browser-engine-next.api.md) |

The contract reports are signature-level and intentionally terse — they pin
the public surface, they are not a tutorial. The narratives explain what each
surface is for, where to start, and what is **not** there. For conformance
status per RFC area, see [`../CONFORMANCE.md`](../CONFORMANCE.md) — it is the
authority, not these pages.

Known hygiene note (same as the previous TypeDoc setup): public signatures
reference helper types that are not re-exported by the barrels (e.g.
`FormModel`, `AccessibleTree`, `CandidateReason`), so the contract reports
carry `ae-forgotten-export` warnings. Re-exporting them would change the
pinned public surface — left for the maintainer, not done unilaterally.
