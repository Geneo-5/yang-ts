# Roadmap archive

This directory holds the **delivered record** of the roadmap: every stage that is closed, kept byte-for-byte from the root [`../../ROADMAP.md`](../../ROADMAP.md) when it was split out on 2026-12-08, with a short header added per file. It is evidence, not a work list — nothing here is actionable.

The **open points** — Stage 10 remainder (10.4.9–10.4.11, 10.5.8), the audit backlog remainder (split closures, performance regression tests, RESTCONF URL shapes), the end-state coverage target, Stage 12 (interop) and Stage 13 (documentation) — live in the root [`../../ROADMAP.md`](../../ROADMAP.md) and nowhere else.

## Status snapshot (2026-12-08)

- Stages 0–6: delivered/partial — parser, module set, compiler, type system, XPath, validation, browser release. See [stages-0-6.md](stages-0-6.md).
- Stage 7 + 7b: closed 2026-11-26 — correctness and hardening debt plus the post-fix re-review. See [stage-7-7b.md](stage-7-7b.md).
- Stage 8 + 8b: delivered — Next.js static-export integration and usage documentation. See [stage-8-8b.md](stage-8-8b.md).
- Stage 9: closed — known gaps; by-design boundaries kept in the file. See [stage-9.md](stage-9.md).
- Stage 10: **partial** — 10.1–10.3 and 10.4.1–10.4.8, 10.5.1–10.5.7 and 10.6 delivered; 10.4.9, 10.4.10, 10.4.11 and 10.5.8 remain open in the root roadmap. See [stage-10-delivered.md](stage-10-delivered.md).
- Stage 11: delivered 2026-12-05 — tooling hardening; plus the five delivered audit-backlog items (dead-code src/tests, `no-explicit-any`, `exhaustive-deps`, yanglint CI). See [stage-11-and-backlog.md](stage-11-and-backlog.md).
- Principles: standing frame, kept in the root roadmap.
- Coverage target, Stage 12 and Stage 13: open, kept in the root roadmap.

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
