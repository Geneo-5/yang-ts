# Static-export recipe (Next.js)

How to deploy the engine in a Next.js site built with `output: 'export'` —
prerendered static files, no server runtime, the whole application running in
the browser against a RESTCONF API (RFC 8040, optionally RFC 8527 NMDA).
The engine stays framework-neutral; this recipe is about the build and
deployment constraints around it. A runnable App Router example is in
`examples/next-static/` (ROADMAP Stage 8.6, Next.js 16.4.6). The example is
built and tested with React 19 and Next.js 16; it is not run on React 18 — the
React 18 CI leg exercises type-checking and the jsdom suites plus the Pages
Router route alone (`node scripts/next-static-e2e.mjs pages`), because the App
Router of Next 16 executes its own bundled React rather than the installed one.
A second CI leg runs the same example on Next.js 15 (`next@^15`, installed with
`--no-save` plus a major-15 guard): it proves type-checking, the jsdom suites
and the init acceptance (which spawns the repo's `next` binary) and the static
export under both e2e variants — lint and coverage stay in the main job, as
they cannot vary with the Next major. Its E2E checks
build and serve the exported files, discover the oven module through the mock
YANG Library, validate and PATCH configuration, and invoke an RPC in Chromium.
The separate `next-static:e2e:basepath` run repeats that path under
`/yang-console`.

From the repository root, start the mock in one terminal and build the site:

```sh
npm run next-static:serve
npm run next-static:build
```

The export is written to `examples/next-static/out/` and **must be served over
HTTP** — opened as a `file://` document, the absolute `/_next/...` chunks,
`yang-config.json` and the RESTCONF origin all fail and the page stays inert.
Serve it yourself (for example `npx serve examples/next-static/out` or
`python3 -m http.server -d examples/next-static/out 3000`) and open it at
`http://localhost:3000/`; never double-click `out/index.html`. The browser reads
`public/yang-config.json` on connect (origin and root, revalidated on every
load); edit that file to point at another RESTCONF API — no rebuild needed. To
build under a URL prefix, set
`NEXT_PUBLIC_BASE_PATH` (for example `/yang-console`). The integration gates
are `npm run next-static:e2e` and `npm run next-static:e2e:basepath`; both need
the Playwright Chromium browser installed. `npm run next-static:check` checks
the server-free export and the dynamic engine chunk's 260 KiB raw-size budget.

Verify Next.js-specific behavior against the official documentation of the
version in use; the example pins Next.js as a development dependency.

## Build-time versus runtime

A static export freezes some values into the exported files and leaves others
free to change per deployment:

- **Build-time** — baked into the export, unchangeable without a rebuild:
  `basePath`/`assetPrefix` (Next.js inlines them and its documentation says the
  value cannot change without a rebuild), the `NEXT_PUBLIC_BASE_PATH` constant
  that `yangAssetUrl` reads, and the CSP `<meta>` directives (when the init
  command of ROADMAP 10.5.7 generates them — a static export has no response
  headers, so the meta is the only carrier, and it bounds the origins the
  engine may talk to; see §5).
- **Runtime** — read from `public/yang-config.json` on every connect through
  `loadYangRuntimeConfig()` (RESTCONF origin, root, optional schema URL),
  revalidated with `cache: 'no-cache'` so a redeployed file takes effect
  without a rebuild. The config selects among origins; the CSP bounds them —
  the engine cannot read the CSP, so an origin the CSP forbids surfaces as a
  network failure of the client, not as a config error.

The rule: changing `basePath`, the CSP meta or any other build-time value
means a rebuild and a redeploy; changing `yang-config.json` means a redeploy of
the static files only — the page picks it up on the next connect.

## 1. Configuration: `withYangEngine`

```js
// next.config.mjs
import { withYangEngine } from "yang-browser-engine/next";

export default withYangEngine(
  { reactStrictMode: true },
  { basePath: process.env.NEXT_PUBLIC_BASE_PATH },
);
```

The helper sets what a static export needs — `output: 'export'`,
`images.unoptimized: true` — and refuses configs that contradict it
(an `output` other than `export`, an enabled image optimizer), because a bad
build would only fail at deploy time otherwise. Everything else passes
through untouched: no `rewrites`/`redirects`/`headers` keys are added (they do
not exist in static export either), no server runtime is invented, and the
input object is never mutated. The `basePath` option applies to both
`basePath` and `assetPrefix` when the caller has not set them: a site served
under a sub-path of the device or gateway needs both to resolve its chunks
and public assets; it also writes the inlined `env.NEXT_PUBLIC_BASE_PATH`
constant that `yangAssetUrl` reads (an explicit caller entry is never
overridden). The `trailingSlash` option forwards that key when the caller has
not set it — it has no implicit default: an omitted option keeps Next.js's own
default (`false`), so existing configs build exactly as before.

In a monorepo that compiles the engine from TypeScript sources, add
`transpilePackages: ["yang-browser-engine"]` yourself; consuming the published
package (compiled to ES2022) needs no transpilation.

## Starting from scratch: `yang-browser-engine init next`

`yang-browser-engine init next <dir> [--connect-src <origin>]...` generates a
minimal but real static-export Next.js app — not a stub:

- `next.config.mjs` through `withYangEngine` (`output: 'export'`,
  `images.unoptimized: true`, `trailingSlash: true`);
- `app/layout.tsx` carrying the CSP `<meta http-equiv="Content-Security-Policy">`
  — the only delivery mechanism in a static export (Headers is an unsupported
  feature there);
- `app/page.tsx`, a client-only console (`"use client"` + dynamic `import()`
  inside the connect handler, so prerendering sees only the button) that
  discovers the YANG Library, compiles the implemented module, mounts the form
  model and reports module/field/operation counts plus default-value validation
  status — no editor, no RPC UI (the example stays the full demo);
- `package.json` with `build`, `dev`, `precompile` and `check-export` scripts;
- a strict `tsconfig.json`;
- `public/yang-config.json` **only when `--connect-src` is given** — pinning the
  first origin (`restconfRoot: "/restconf"`). Without it the app is a
  same-origin deployment: the page falls back to the page's own origin, exactly
  as `loadYangRuntimeConfig` does on a 404.

`--connect-src` is repeatable and takes canonical http(s) origins (the same
validation the runtime config applies). The generator writes the **superset**
into the CSP meta — `default-src 'self'; script-src 'self'; style-src 'self';
worker-src 'self'; connect-src 'self' <origins…>`, no `unsafe-eval` — and pins
the first origin in `public/yang-config.json`. The two are complementary, not
redundant: **the runtime config selects WHICH of the allowed origins the engine
uses; the CSP meta bounds them.** A meta tag is prerendered HTML and cannot
adapt per deployment, so the origin is generate-time: a deployment pointing at
an origin that is not in the meta must **regenerate and redeploy** — the same
rebuild class of constraint as `basePath` (a config change is a redeploy; an
origin change is a rebuild). `init next` refuses a non-empty directory and
validates every origin before writing anything.

## 2. What a static export cannot do (plan around it)

- No API routes, no middleware, no `rewrites`/`redirects`/`headers`, no ISR,
  no default image optimizer. Every data-dependent operation runs on the
  client: the RESTCONF calls, the YANG Library discovery, validation, editing.
- Pages are prerendered **at build time**, where there is no DOM and no
  `DOMParser`. The engine ships `sideEffects: false` and touches no browser
  global at import time, so importing it in a prerendered module tree is safe;
  the moment anything calls `DOMParser`, the browser-only entry must be used
  (see App Router below).
- Routes that need runtime data — a data-node path, a list key — cannot be
  dynamic path segments: dynamic routes would need `generateStaticParams` for
  values known only at runtime. Use query parameters or the hash instead —
  `useYangLocation()` carries the state without `useSearchParams` or a
  `<Suspense>` boundary (see §3). E.g. `/interfaces/edit?yang-path=ietf-interfaces:interfaces/interface=eth0`.
- `NEXT_PUBLIC_*` values are inlined into the public bundle: no secrets, no
  tokens, no RESTCONF credentials in them — the RESTCONF client keeps tokens
  in memory (`GUIDE.md` §9) and never reads env vars itself.
- Calls to the RESTCONF API are cross-origin unless the static files are
  served by the same origin (or the same reverse proxy): deployment must
  provide CORS (allowed origin; `Authorization`/`Content-Type`/`Accept`
  headers; `PUT`/`PATCH`/`DELETE`/`OPTIONS` methods; exposed `ETag`,
  `Location`, `Last-Modified`) or same-origin hosting. The engine's
  `RestconfNetworkError` carries the CORS checklist when a browser blocks the
  preflight. An HTTPS page cannot call a plain-HTTP RESTCONF endpoint
  (mixed content). RFC 8040 §2.1 and RFC 8650 §3.1 require the session to be
  established over TLS: the engine neither verifies nor blocks a non-`https:`
  origin — transport security and authentication are the server's and the
  host's choice, never the package's.

## 3. Routing guidance

- **Data-node paths and list keys live in search parameters or the hash**, not
  in path segments (see above). `useYangLocation()` (`yang-browser-engine/react`)
  carries the selected data-resource path through `window.location` and
  `popstate`/`hashchange` — no `useSearchParams`, no `<Suspense>` boundary, no
  router, any `basePath`. Next.js's API reference is explicit about why that
  matters: "If a route is prerendered, calling useSearchParams will cause the
  Client Component tree up to the closest Suspense boundary to be client-side
  rendered" and "We recommend wrapping the Client Component that uses
  useSearchParams in a `<Suspense/>` boundary." Two modes, host-selectable via
  `{ mode }` (default `"hash"`):
  - **`hash`** — the whole fragment IS the state (no key); in-page anchors are
    ceded to the path state — do not mix both in one page. The fragment
    survives redirects by MUST (RFC 7231 §7.1.2) and never reaches a server
    (RFC 7230 §5.3.1).
  - **`search`** — the state travels under the namespaced `yang-path` key;
    unrelated query state is preserved and cannot collide.
  The state is the remainder after `<root>/data/` (module-qualified first
  segment, percent-encoded keys — the 10.1.4 round-trip contract); the origin
  and root live in `public/yang-config.json`, never in the URL state.
- `trailingSlash: true` produces `out/page/index.html` files that static
  hosts (devices, gateways, Caddy) serve without extra rewrite rules;
  `trailingSlash: false` produces `page.html` and needs the host to try
  extensions. Pick `true` for static hosting appliances — pass it through the
  `trailingSlash` option (it has no implicit default; an omitted option keeps
  Next.js's own default, `false`).
- `basePath`/`assetPrefix` must match the deployment path (see §1); the
  RESTCONF base URL and the precompiled-schema URL are runtime configuration —
  they live in `public/yang-config.json` (origin, root, `schemaUrl`), never in
  a `NEXT_PUBLIC_` constant (a `NEXT_PUBLIC_` constant is fine for a URL, never
  for credentials).

## 4. Where the engine runs (App Router and Pages Router)

- **App Router**: no Server Component may call the engine's browser-dependent
  entries (`DOMParser`, `createFormModel` on a live document, worker glue).
  The `yang-browser-engine/react` entry carries the `"use client"` directive
  itself (every module that imports `react` does too — `tests/react-client-directive.test.ts`
  pins it over the build output), so a Server Component that imports the entry
  gets a clear client boundary instead of a hooks error; engine-consuming
  components still mark themselves `"use client"` and let `YangProvider`
  initialize the engine in an effect — the first prerendered render shows the
  provider's `loading` state, so hydration cannot mismatch (guaranteed by
  `tests/react-hooks.test.ts`).
  Optionally wrap the page in `next/dynamic(..., { ssr: false })` to skip the
  prerendered placeholder entirely.
- **Pages Router**: same rule — `dynamic import(() => import('…'), { ssr:
  false })` around the engine-consuming component; static prerendering only
  ever sees the loading placeholder. `examples/next-static` ships both routers
  in one app (App Router at `/`, Pages Router at `/console` mounting the same
  `app/yang-console.tsx` through `dynamic(..., { ssr: false })`), built and
  exercised by the same `next-static:e2e` commands — the E2E visits both pages
  with the same assertions. One recorded consequence: the two-router build
  emits **one lazy engine chunk per router** (two identical-size chunks in the
  example), so the export audit is invoked with `expectedChunks: 2` — each
  chunk still has to stay within the per-chunk budget, and the server-free
  guarantee (no server artifacts, no engine code in the prerendered HTML or
  its initial chunks) is unchanged. `yang-browser-engine check-export` exposes
  the same knob as `--expected-chunks <n>` (default 1).
- The compiler/validation boundary: `createYangRunner({ worker:
  spawnYangWorker() })` moves compilation and validation to a module worker
  (bundler-native `new Worker(new URL(…), { type: "module" })` — webpack 5 and
  turbopack emit the worker chunk automatically, base path included). The spec
  limits a single synchronous XPath expression's interruptibility — the worker
  plus `task.cancel()` is the escape hatch for long-running stores.

## 5. Content-Security-Policy notes

The engine performs no `eval` and no `new Function` — the pattern subset that
would need dynamic compilation stays `pending`/`indeterminate` by design, so a
CSP without `unsafe-eval` is supportable. The directives that matter:

- `connect-src`: every origin the engine talks to through the injected fetch —
  the RESTCONF origin (and `EventSource` for notification streams), the origin
  of the subscription `uri` returned by `establish-subscription` (an absolute
  URI that may differ from the RESTCONF origin — RFC 8650 §3.3), plus the
  origin serving the precompiled `yang-schema.json` when it differs from the
  page's.
- `worker-src 'self'`: module workers are spawned from the exported bundle
  itself.
- `script-src 'self'`: nothing beyond the static chunks; the engine adds no
  inline scripts.
- No `eval` with the `wasm-unsafe-eval` exception or trusted-types escape
  hatches is needed.

## 6. Engine assets at deploy time

- **Precompiled schema** (recommended): `yang-browser-engine precompile
  <sources> --out public/` writes `yang-schema.json`, verbatim module texts
  and `yang-manifest.json` into `public/`, so the browser fetches them as
  static files (`deserializeCompiledSchema`; under `basePath` the URL needs
  the prefix). Audit the bundle against the device with
  `findSchemaLibraryMismatches` before trusting it.
- **Fallback**: load the module set from the server's YANG Library with
  `createRestconfModuleLoader` and compile in the browser — same pages, no
  build-time artifact needed, at the cost of parsing untrusted-sized sources
  in the client (see the budgets in `GUIDE.md` §10).
- **Audit the export** (`yang-browser-engine check-export`): after every
  `next build`, prove the output is still server-free and within budget —
  no server runtime artifacts (`*.nft.json`, `/server/`, `*.node`), no engine
  code in the prerendered HTML or its initial chunks, exactly the expected
  number of dynamically split engine chunks (one per router that pulls the
  engine — `--expected-chunks <n>`, default 1) each within the raw-size
  budget (default 260 KiB, `--budget <bytes>`). The marker text that flags
  engine code can be overridden with `--marker <text>` and a `basePath` with
  `--base-path <prefix>`. Exit codes: `0` clean, `1` usage or missing
  directory, `2` audit findings. `scripts/check-next-static.mjs` delegates to
  this command (with `expectedChunks: 2` for the two-router example), so the
  repo's own gate and your own deploy both run the same audit.
