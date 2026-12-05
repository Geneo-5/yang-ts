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
      // Pin the measured level (2026-12-05): statements 87.37, branches 79.16,
      // functions 93.31, lines 92.61. A drop below any of these fails the gate;
      // raise them as coverage grows, never lower them to make a change pass.
      thresholds: {
        statements: 87,
        branches: 79,
        functions: 93,
        lines: 92,
      },
    },
  },
});
