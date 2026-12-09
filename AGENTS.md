# Agent instructions

## Before any commit or push

Run every check the CI runs (`.github/workflows/ci.yml`), in order, and do not commit or push unless all of them pass. If one fails, fix or triage it first — do not push past a red check.

1. `npm run typecheck` — src and tests (`tsc --noEmit` + `tsc -p tsconfig.tests.json --noEmit`).
2. `npm run lint` — ESLint (typescript-eslint + eslint-plugin-react-hooks). Unused vars/imports are errors (the dead-code audit closed); everything else fails the gate.
3. `npm test` — full suite (build via `pretest`, includes the real-browser suite; needs Chromium — `npx playwright install chromium`).
4. `npm run test:coverage` — the same suite with v8 coverage and thresholds (see `vitest.config.ts`); a drop below any threshold fails the gate.
5. `npm run next-static:e2e` — Next.js static-export build, server-free audit and browser E2E.
6. `npm run next-static:e2e:basepath` — the same under a non-root `basePath`.
7. `npm audit` — dependency audit; a finding is triaged, never ignored.

The CI file is the source of truth: if it gains a check, the rule gains it too.

- Do not re-evaluate a hypothesis or approach that has already been tested.
- Never run the exact same shell command, search, or file edit twice with identical arguments.
- After 2 failed attempts to fix the same error, stop immediately, summarize the blocker in 3 short bullet points, and ask the user for guidance.
- Keep internal reasoning concise and action-oriented; avoid circular self-corrections and move directly to the next concrete step or final answer.


## Agent-facing documentation

The single source of truth for working in this repo lives in `docs/agents/gate-and-commit.md` (gate order, locks, staged-commit rules, draft-commit rule) and `docs/agents/roadmap.md` (roadmap workflow). `.vibe/skills/yang-repo/SKILL.md` is the thin discoverability pointer for Vibe; other tools read `docs/agents/` directly. Update those files when the rules change — never duplicate their content here.
