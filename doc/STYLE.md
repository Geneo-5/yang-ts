# House style

Audience: any agent working in this repository, and any human reading the code.
Enforced in CI by `npm run format:check` (Prettier) and `npm run lint` (ESLint) —
both ride the gate before `npm test`. If this document and the config ever disagree,
the config wins and this document is stale: fix it in the same change.

## The rules

1. **Line width — 80 columns.** Prettier owns layout (`printWidth: 80`, see
   `.prettierrc`). Do not hand-wrap to a different width; run Prettier and let it
   decide.
2. **Break after the control-flow keyword.** No single-line control-flow bodies:

   ```ts
   // banned
   if (x) return y;
   for (const item of items) process(item);
   while (ready) poll();
   try { a(); } catch (e) { b(); }

   // allowed — block body, or bare body on its own line after the keyword
   if (x) {
     return y;
   }
   if (x)
     return y;
   ```

   Enforced twice: `curly: all` (every control-flow construct carries a block) and
   the local `local/no-single-line-control-flow` rule (names the actual house rule
   and fires even on block-bodied one-liners). See
   `eslint-rules/no-single-line-control-flow.mjs`.
3. **Markdown is out of `format:check` on purpose.** `*.md` is in `.prettierignore`:
   prose records are byte-sensitive (`doc/roadmap/*.md` carries a byte-for-byte
   archive claim) and emphasis/indent churn would break them. House style targets
   code. If you edit a `.md`, keep its existing shape by hand.
4. **Complexity ceilings** (ESLint `complexity`, unchanged by this document):
   `src/**/*.ts` — max 35; `tests/**/*.ts` — max 20. Known mega-functions carry an
   inline, roadmap-tracked exception. Tighten only at the end of the roadmap.

## What an agent does

Before committing, in order:

```sh
npx prettier --write <file>   # or: npm run format:check to see what is dirty
npm run format:check          # must be clean
npm run lint                  # must be clean
```

**Complexity check before every commit.** A file that just went through Prettier
or an ESLint fixer gets `npm run lint` scoped to it first — reformatting can
move an inline exception out of place and surface a complexity error that was
invisible before (verified 2026-12-11: seven `eslint-disable-next-line
complexity` comments were silently deleted by a fixer pass).

Stage only the files the change touches (see `doc/agents/gate-and-commit.md`).
Never reformat a file you are not otherwise changing — the diff is the review.

**Inline complexity exceptions.** A file carrying an `// eslint-disable-next-line
complexity` exception must not go through an ESLint `--fix` pass: the fixer run
silently deletes the comment (verified 2026-12-11). Restore it by hand after any
fixer run, or skip the fixer on that file and run Prettier only.

## What a human reads

Prettier + one named local rule, nothing else: the layout is mechanical (run the
tool), the one real opinion is "break after the keyword", and it is written down
here and enforced in `eslint.config.js`. No hand-rolled wrappers, no custom
formatters, no per-file exceptions.
