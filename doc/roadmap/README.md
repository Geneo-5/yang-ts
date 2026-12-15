# Roadmap archive

This directory holds the **delivered record** of the roadmap: every stage that is closed, kept byte-for-byte from the root [`../../ROADMAP.md`](../../ROADMAP.md) when it was split out (2026-12-08 and 2026-12-11), with a short header added per file. It is evidence, not a work list — nothing here is actionable.

The **open points** — the Stage 10 monolith-split remainder, the end-state coverage target (branches → 90), the lint-threshold review (src 35 / tests 20 today, tighten at the END), Stage 12 (interop limitations record) and the Rousette demo — live in the root [`../../ROADMAP.md`](../../ROADMAP.md) and nowhere else. Stage 13 (documentation) closed 2026-12-09 and is archived here.

## Status snapshot (2026-12-11)

- Stages 0–6: delivered/partial — parser, module set, compiler, type system, XPath, validation, browser release. See [stages-0-6.md](stages-0-6.md).
- Stage 7 + 7b: closed 2026-11-26 — correctness and hardening debt plus the post-fix re-review. See [stage-7-7b.md](stage-7-7b.md).
- Stage 8 + 8b: delivered — Next.js static-export integration and usage documentation. See [stage-8-8b.md](stage-8-8b.md).
- Stage 9: closed — known gaps; by-design boundaries kept in the file. See [stage-9.md](stage-9.md).
- Stage 10: **partial** — 10.1–10.3 and 10.4.1–10.4.11, 10.5.1–10.5.7 and 10.6 delivered (10.4.9, 10.4.10 and 10.5.8 closed 2026-12-09/10); the monolith-split remainder lives in the root roadmap. See [stage-10-delivered.md](stage-10-delivered.md) and [stage-10-split-progress.md](stage-10-split-progress.md).
- Stage 11: delivered 2026-12-05 — tooling hardening; plus the five delivered audit-backlog items (dead-code src/tests, `no-explicit-any`, `exhaustive-deps`, yanglint CI). See [stage-11-and-backlog.md](stage-11-and-backlog.md).
- Principles: standing frame, kept in the root roadmap.
- Coverage target, lint thresholds, Stage 12 and the Rousette demo: open, kept in the root roadmap.
- Stage 10 split progress, Stage 12 matrices, demo-server record, Stage 13 and the house-style grind: archived here 2026-12-11.
- House style: grind CLOSED 2026-12-11 (mass reformat + enforcement; the seven complexity exceptions split and pushed — no exception remains in `src/` or `tests/`).

## Labels

- `[x]` — closed, with the covering test or evidence named inline.
- `[ ]` — open; ambiguous points are marked `[?]` with their questions and answers kept inline.
- Evidence tags: *(probed)* = reproduced by running the sources; *(read)* = from code reading, still to be confirmed by a test.

## File map

| file | covers |
|---|---|
| [stages-0-6.md](stages-0-6.md) | Stages 0–6 (parser → browser release readiness) |
| [stage-7-7b.md](stage-7-7b.md) | Stage 7 (correctness debt) + Stage 7b (post-fix re-review) |
| [stage-8-8b.md](stage-8-8b.md) | Stage 8 (Next.js static export) + Stage 8b (usage documentation) |
| [stage-9.md](stage-9.md) | Stage 9 (known gaps, closed; by-design boundaries kept) |
| [stage-10-delivered.md](stage-10-delivered.md) | Stage 10 delivered record: intro, 10.1–10.3, 10.4.1–10.4.8, 10.5.1–10.5.7, 10.6 |
| [stage-11-and-backlog.md](stage-11-and-backlog.md) | Stage 11 (tooling hardening) + delivered audit-backlog items |
| [stage-10-split-progress.md](stage-10-split-progress.md) | Stage 10 monolith-split extraction record (supporting evidence for the open split item) |
| [stage-12-and-demos.md](stage-12-and-demos.md) | Stage 12 capability/error/CRUD/fields-depth/browser-smoke matrices + demo-server record (transport divergence, pins & proven, transport adaptation) |
| [stage-13-and-house-style.md](stage-13-and-house-style.md) | Stage 13 (documentation, closed 2026-12-09) + house-style grind record (closed 2026-12-11) |
| [audit-backlog-delivered.md](audit-backlog-delivered.md) | Audit-backlog delivered record (RESTCONF URL shapes, closed 2026-12-10) |
