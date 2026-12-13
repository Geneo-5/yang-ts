import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"],
    coverage: {
      provider: "v8",
      reporter: ["text", "html"],
      all: true,
      include: ["src/**/*.ts"],
      exclude: [
        // Re-export barrels: no statements of their own (the v8 provider
        // cannot attribute re-exports to the barrel file).
        "src/internal.ts",
        "src/next/index.ts",
        "src/react/index.ts",
        // Precompile CLI: exercised end-to-end as a subprocess of the built
        // `dist/bin/cli.js` in `tests/precompile-cli.test.ts`; a subprocess is
        // outside the instrumented process.
        "src/bin/cli.ts",
        // §210 browser/worker bootstrap: `new Worker(new URL(...))` glue that
        // needs a Worker scope (or a bundler). The worker logic it bridges is
        // `src/react/worker-core.ts`, covered by `tests/yang-worker.test.ts`.
        "src/react/spawn.ts",
        "src/react/worker-glue.ts",
      ],
      // Global floor (2026-12-13): statements/functions/lines at 90,
      // branches at 90. Branches reached 92.2 globally after the coverage
      // grind ( identities + child grinder, 1450 tests green); raise, never
      // lower, as coverage grows. Per-file shortfalls below 90 remain in ~20
      // files (schema-mounts 84.2, tree-walk 84.7, node-builder 84.6, …) —
      // recorded in ROADMAP as the open remainder of the coverage point.
      thresholds: {
        statements: 90,
        branches: 90,
        functions: 90,
        lines: 90,
      },
    },
  },
});
