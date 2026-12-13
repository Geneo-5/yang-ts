# yang-browser-engine

Browser-first TypeScript foundation for compiling YANG 1.1 schemas and exposing them to user interfaces: parse, resolve module sets, compile an effective schema, evaluate `must`/`when` constraints, validate instance data, build typed forms and talk to RESTCONF servers — all in the browser, with no Node APIs at runtime.

It is pre-1.0 and **not a conformance-tested YANG implementation**. Where an area is only partly implemented, the engine reports `indeterminate`/`pending` instead of a pass. [doc/CONFORMANCE.md](./doc/CONFORMANCE.md) is the authority on what is implemented and what is not.

```ts
import { parseYang, resolveModuleSet, compileYangModules, validateDataTree } from "yang-browser-engine";

const root = parseYang(myYangSource);
const moduleSet = await resolveModuleSet([root], { loadModule, loadSubmodule });
const schema = compileYangModules(moduleSet);
const verdict = validateDataTree(schema, myXmlDocument); // valid | invalid | indeterminate
```

## Install

```sh
npm install yang-browser-engine
```

Three entry points, locked by `tests/public-api.test.ts`:

| Import | What it is | API reference |
| --- | --- | --- |
| `yang-browser-engine` | Core: parser, module resolution, compiler, forms, validation, RESTCONF client/notifications, precompile CLI | [doc/api/index](./doc/api/index.md) |
| `yang-browser-engine/react` | Headless React bindings (`>=18 <20`): schema/form/validation hooks, optimistic edit, worker glue | [doc/api/react](./doc/api/react.md) |
| `yang-browser-engine/next` | Build-time helper for Next.js static exports | [doc/api/next](./doc/api/next.md) |

## Documentation

- [doc/GUIDE.md](./doc/GUIDE.md) — end-to-end usage: pipeline, validation, forms, RFC 7951 JSON, RESTCONF, precompilation, untrusted-source safety
- [doc/ARCHITECTURE.md](./doc/ARCHITECTURE.md) — scope and design
- [doc/CONFORMANCE.md](./doc/CONFORMANCE.md) — what is implemented, what is partial, known gaps
- [doc/TESTING.md](./doc/TESTING.md) — validation gates and coverage policy
- [doc/NEXTJS.md](./doc/NEXTJS.md) — static-export deployment recipe
- [ROADMAP.md](./ROADMAP.md) — open defects by stage
- [examples/](./examples/) — browser, Next.js static-export and RESTCONF demo servers

## Development

Requires Node.js 24+. `npm test` builds first via a `pretest` hook; the real-browser suite additionally needs `npx playwright install chromium` (it announces its own skip without it).

```sh
npm install
npm test          # typecheck + lint + suites via the gate
npm run build     # dist + examples/standalone.html
npm run docs:api  # regenerate the API contract reports in doc/api/ (api-extractor)
```
