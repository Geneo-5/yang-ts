# Roadmap workflow

Audience: any agent working in this repository. The record lives in `ROADMAP.md` (open points) and `doc/roadmap/` (delivered record).

## Reading the roadmap

- `[x]` — closed, with the covering test or evidence named inline.
- `[ ]` — open.
- Ambiguous points keep their questions **inline** under the item, each followed by its answer once one lands — never resolved silently, never asked via a question tool. If a point is genuinely ambiguous and no answer exists, mark it `[?]` and write the questions inline; the user answers there.
- Stage status lives in the `Status (...)` line at the top; update it when a stage closes.

## Implementing a point

1. Read the item end to end — questions, answers and steps alike. The steps name the red-first evidence ("run the guard with a wrong major (it must fail)", "record the result here").
2. Do the work red-first where the step says so: prove the check fails before the fix, then make it pass.
3. Run the full gate (see `gate-and-commit.md`). A point is **implemented and tested** only when the gate is green.
4. Record the evidence **inline in the step** — local results, guard outcomes, versions — and flip `[ ]` → `[x]`.
5. Commit and push **that point**: stage only its files (see `gate-and-commit.md`), subject naming the point (e.g. `feat: bound React peer range and add the React 18 CI leg`), body naming what changed and why. One point, one commit — do not batch unrelated points into one push.
6. If the point is tied to infrastructure that does not exist yet (e.g. a capability matrix that needs a real server), say so in the step and leave it open — do not mark it `[x]` on partial evidence.

## What never happens

- Marking a step `[x]` without the evidence the step asks for.
- Widening a peer range, a budget or a threshold to make a change pass — raise it as the work grows, never lower it.
- Resolving an ambiguous point by guessing: the inline-question record exists so the user can answer where the work happens.
