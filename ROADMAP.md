# Roadmap

Open points only. The delivered record — Stages 0–9, the delivered Stage 10/11 items, the delivered audit-backlog items, Stage 12 matrices, the demo-server record, Stage 13 and the house-style grind — is archived under [`doc/roadmap/`](doc/roadmap/README.md), kept byte-for-byte with a short header per file and indexed there. It is evidence, not a work list: nothing in the archive is actionable.

Status (2026-12-11): Stages 0–9 closed; Stage 10 partial (monolith split open — coordinator cores remain, see below); Stage 11 delivered; house style CLOSED 2026-12-11 (grind + enforcement; the seven complexity exceptions — validateType 59, validateFormValue 36, tokenize 42, makeNode arrow 88, visit 38, walkFields 40, canonicalFormOf 40 — were all split and pushed 2026-12-11, gate green, no exception remains in `src/` or `tests/`); complexity review CLOSED 2026-12-12 (src ceiling tightened 35 → 10 — every src function ≤ 10, waves A–E pushed through `a9c2065`; tests stay at 20); end-state coverage target (branches → 90) CLOSED globally 2026-12-13 (floor raised 80 → 90; per-file remainder OPEN, see below); Stage 12 (limitations investigation) open — matrices archived, Rousette excluded, FreeCONF shared-model gap; demo images: Jetconf/Clixon/FreeCONF closed 2026-12-10/11 (Discovery tables + generated form fields + RPCs), Rousette OPEN (LAST); Stage 13 closed 2026-12-09. Labels: `[x]` closed with the covering test or evidence named; `[ ]` open; ambiguous points keep their questions and answers inline.

## Principles

- Syntax recognition is not semantic support; unsupported constructs must be explicit.
- Unknown is never "valid": an unevaluable or unsupported check yields `indeterminate`/`pending` with a reason, never a silent pass.
- Every semantic feature needs an RFC reference and focused regression tests, including a negative case.
- A roadmap stage is only "done" when its listed defects are closed by tests.
- Core accepts module text and configuration; transport and UI frameworks stay at the edges. Next.js, React and RESTCONF client code ship as optional entry points and never become dependencies of the compiler or validators.
- libyang can be a development-time differential oracle, never a runtime requirement in the browser.

## Stage 10 — RESTCONF, React and Next.js support, second pass (open — remainder)

Delivered items (10.1–10.3, 10.4.1–10.4.8, 10.5.1–10.5.7, 10.6) are archived in [`doc/roadmap/stage-10-delivered.md`](doc/roadmap/stage-10-delivered.md); the record there is byte-for-byte from the pre-split roadmap. What remains is below. Priorities: **P0** wrong request or wrong result, **P1** capability a real device needs, **P2** optional.

- [x] **Split the three monolithic closures** — `compileYangModules`, `validateDataTree`, `createFormModel`. One extraction per change, red-green kept: the full suite is the safety net. **Delivered 2026-12-13** (waves pushed `2a7c2cf` + `f55ec13`): `compileYangModules` 1244 → 903 lines (jails: mount-points, compiler-context, operation-compiler), `validateDataTree` 551 → 332 lines (jails: identifier-checks, graft, mount-walk, final-result), `createFormModel` 458 → 402 lines (jail: operation-fields). Bundle budget raised 267 → 268 KiB (marker chunk 267.8 KiB), recorded in `export-audit.ts`. The full extraction record is archived in [`doc/roadmap/stage-10-split-progress.md`](doc/roadmap/stage-10-split-progress.md).

Out of scope (by design, listed so they stay visible): XML encoding (the engine speaks `application/yang-data+json` only), a NETCONF transport, OAuth and other authentication flows (the host supplies headers or cookies through the client's header source), and a UI kit (the React layer stays headless — the single native-element `<YangField>` balise of 10.4.11 is the deliberate exception, user decision 2026-12-08).

## End-state coverage target (branches → 90 CLOSED 2026-12-13 globally; per-file remainder OPEN)

**Decision (2026-12-09, user).** Global floor, not per-file locks: `coverage.thresholds` in `vitest.config.ts` pins **statements / functions / lines at 90 globally, branches at 80 globally** — committed as `32ea6ef`, gate green (All files 94.72 / 87.96 / 97.74 / 97.69, 1167 tests). A per-file floor + category locks was drafted and then rejected as too restrictive for the dev phase; the global floor is the shape kept.

**Raised 2026-12-13.** After the identities grind + the child grinder (31 test files, +5146 lines, 1450 tests green, gate EXIT 0), global coverage is **96.9 stmts / 92.2 branches / 98.89 funcs / 96.89 lines** — branches ≥ 90 globally, so the floor moves branches 80 → **90** (vitest.config.ts, recorded in the comment). Raise, never lower, as coverage grows.

**Open remainder — per-file branches below 90** (re-measured 2026-12-13 after the Stage 10 jail splits; identities.ts sits at 84 by design of its partial arms; operation-compiler.ts and compiler-context.ts are the new jails): export-audit 89.65, location 87.50, notifications (restconf) 87.23, paths 86.94, schema-mounts 84.21, yang-patch 85.31, schema-mount 84.66, tree-walk 84.73, compiler 88.63, compiler-context 85.00, identities 84.00, node-builder 84.57, operation-compiler 80.00, type-resolution 86.17, shape-validation 89.36, mount-instances 88.70, mounted-schema 88.75, prepare-mounts 85.26, validate-instance 87.17. Closing this = another scoped grind pass, one file at a time, no parallel agents (server crashes with 2).

## House style & lint thresholds (grind CLOSED 2026-12-11; thresholds OPEN)

**Grind — CLOSED 2026-12-11.** Prettier + `curly: all` + `local/no-single-line-control-flow` + `format:check` before lint + `doc/STYLE.md` + mass reformat, enforced in the gate. The seven complexity exceptions were split file-by-file and pushed 2026-12-11 (tokenize, expandedNodes, visit, walkFields, canonicalFormOf, validateType/validateFormValue) — no exception remains in `src/` or `tests/`. Record archived in [`doc/roadmap/stage-13-and-house-style.md`](doc/roadmap/stage-13-and-house-style.md).

**Lint thresholds — src CLOSED 2026-12-12, tests OPEN.** User decision 2026-12-12: `complexity` tightened **src 35 → 10** in `eslint.config.js` — the complexity chantier (waves A–E, pushed through `a9c2065`) brought every `src/` function to ≤ 10 (probe-verified, repo lint green). Tests stay at **20** (user decision 2026-12-10; metadata-validation and prepare-mounts were split to fit) — tighten at the END of the roadmap only.

## Stage 12 — Interop tests (open)

Added at the user's request; opt-in, never the default gate. Purpose clarified 2026-12-10 (user): Stage 12 is NOT primarily a CI gate — the probes run only locally and exist to **DOCUMENT the limitations each RESTCONF server has**: list which functions do not work per server, investigate WHY (engine bug vs server limitation), fix ours when it is ours, document the server limitation when it is the server's. Nothing is faked: an answered-but-broken server is recorded as such, never counted as passing. **Investigation complete 2026-12-10 — zero engine bugs found; every gap is server-side or by-design** (Jetconf container-level reads crash — confirmed server-side `AttributeError` in `node_get_ii`; Jetconf `conf-start` — confirmed server-side 400 operation-not-supported; Clixon `depth` — confirmed server-side defect inverting RFC 8040 §4.8.2; FreeCONF — refined: root 500 demo-wiring, schema 200, hardwired demo device 200; XML — Jetconf serves JSON against an XML Accept, Clixon serves real XML; no ETag / bogus If-Match → 200 on both; bogus query → 200 on both; NMDA — Jetconf 404, Clixon 501, FreeCONF 500). Full matrices archived in [`doc/roadmap/stage-12-and-demos.md`](doc/roadmap/stage-12-and-demos.md).

- [ ] 12.1 Docker environments — **four servers NOT met**: Rousette EXCLUDED (heavy source build — Zuul CI deps recorded, capability gap); FreeCONF shared-model NOT loaded (car demo hardwired in `cmd/rc-test-server/main.go` — replacing it would fork the demo, recorded gap). Jetconf + Clixon + FreeCONF + reverse proxy proven up; test PKI + opt-in probes written and executed; teardown proven.
- [ ] 12.2 Automated test suite — discovery/capability/error/CRUD/fields-depth/browser-smoke matrices proven and archived; opt-in CI job written (`.github/workflows/interop.yml`, `workflow_dispatch` only) but **NOT executed in CI** (no `gh` CLI locally; opt-in by design, never the default gate).

Out of scope: performance/load testing, production deployments, and any server not listed above.

## Documentation & API reference (done 2026-12-12)

Added 2026-12-12 at the user's request. Goal: a documentation set a newcomer can enter from the README and trust.

- [x] **README slim-down** — done 2026-12-12: ~60 lines — one-paragraph pitch, install, taste snippet, entry-point table → `doc/api/{index,react,next}`, docs/examples links, honest pre-1.0 one-liner → CONFORMANCE authority, short Development block. Full manual stays in `doc/GUIDE.md`.
- [x] **API reference as Markdown in `doc/api/`** — done 2026-12-12: `typedoc` + `typedoc-plugin-markdown` (4.14.1, peers typedoc 0.28.x; typedoc 0.28.20 installed) targeting the three published surfaces only (`src/index.ts`, `src/react/index.ts`, `src/next/index.ts` — NOT internal.ts/tests/examples). Output committed under `doc/api/` (257 files, clean navigation, GitHub blob URLs pinned to the commit); `docs:api` script wired; markdown is already out of format:check (`*.md` in `.prettierignore`) — recorded, no fight. Known hygiene note: ~40 "referenced but not included" warnings — public signatures reference types not re-exported by the barrels (RestconfNotificationStream, CandidateResult, FormValues, …), rendered degraded as `` `X` = `{}` ``; re-exporting would change the pinned public surface — left for the user, not done unilaterally.
- [x] **`doc/CONFORMANCE.md` refresh** — done 2026-12-12: date bumped, differential-oracle bullet corrected (CI installs `libyang3-tools` on `ubuntu-latest` — the 26.10 pin was reverted 2026-12-09), and a "Partial points at a glance" table added up front listing all 10 partial rows with their gap in one line. ARCHITECTURE.md + stage-11-and-backlog.md records corrected to match ci.yml.
- [x] **CI publishing decision** — decided 2026-12-12: Markdown-in-repo route kept (renders on GitHub for free, no deploy pipeline); no Pages workflow. Revisit only if HTML output is ever wanted again.

## Demo servers — docker images + static sites (in progress)

Added at the user's request (2026-12-10). One docker image per RESTCONF server in `examples/<server>/` — the server plus a small static site (React + the engine from this repo) that talks to it and changes real properties with real YANG, not only the oven demo. Images are **not used in CI** — they are a demo of use, kept up to date with project evolution. Each server uses **its own demo** where it exists: Jetconf = jukebox (its backend), Clixon = library model (deb ships no demo — edit the embedded `clixon-config`), FreeCONF = car demo (embedded in the Go binary but SERVED live at `/schema/car.yang` — compiled in the browser), Rousette = `oven.yang` (ours, sysrepo oven — reintegrate LAST, heavy source build). Transport divergence (recorded): Stage 12 uses mTLS; a browser cannot do mTLS, so demos use **plain HTTP** — Caddy serves the static site and proxies `/restconf` to the in-container server, injecting a TLS-terminating identity header as a production proxy would. Full record archived in [`doc/roadmap/stage-12-and-demos.md`](doc/roadmap/stage-12-and-demos.md).

- [x] **Jetconf** (`examples/jetconf/`, host port 18081) — VERIFIED live 2026-12-10 + expanded 2026-12-11 (Discovery table with features, YangField multi-leaf edits, model-rendered RPCs, gaps recorded in page + README).
- [x] **Clixon** (`examples/clixon/`, host port 18082) — VERIFIED live 2026-12-10 + expanded 2026-12-11 (same shape).
- [x] **FreeCONF** (`examples/freeconf/`, host port 18083) — VERIFIED live 2026-12-11 + expanded (live schema fetch compiled in the browser, generated form fields, entry-level edits, root RPCs, tire replace action, live notification stream).
- [ ] **Rousette** (`examples/rousette/`, host port 18084) — LAST: oven.yang embed; heavy source build (spdlog/date/nghttp2-asio/Boost/sysrepo/libyang-cpp/libsystemd/pam/docopt-cpp/pcre2/xxhash/libcurl — Zuul CI deps recorded); do only after the others are done and the roadmap is otherwise finished.
