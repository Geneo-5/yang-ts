import reactHooks from "eslint-plugin-react-hooks";
import complexity from "eslint-plugin-complexity";
import tseslint from "typescript-eslint";
import noSingleLineControlFlow from "./eslint-rules/no-single-line-control-flow.mjs";

export default tseslint.config(
  {
    ignores: [
      "dist/",
      "coverage/",
      "node_modules/",
      // Next.js example app: its own conventions, linted by its own tooling.
      "examples/",
      // Build/E2E helper scripts (.mjs), not shipped source.
      "scripts/",
    ],
  },
  ...tseslint.configs.recommended,
  {
    files: ["src/**/*.ts", "tests/**/*.ts"],
    plugins: {
      "react-hooks": reactHooks,
      complexity,
      local: {
        rules: { "no-single-line-control-flow": noSingleLineControlFlow },
      },
    },
    rules: {
      // Error-level: these catch real bugs and are enforced in CI.
      "react-hooks/rules-of-hooks": "error",
      "prefer-const": "error",
      // Both are enforced, not advisory: a warning is a future error. The
      // exhaustive-deps sites were fixed (latest-run guard → abort-checked
      // branches; YangProvider destructures its props) and the dead-code audit
      // (ROADMAP.md) removed every reported unused site.
      "react-hooks/exhaustive-deps": "error",
      "@typescript-eslint/no-unused-vars": "error",
      // Strict equality everywhere; `null` comparisons stay allowed (the
      // codebase uses `x == null` to cover both null and undefined).
      eqeqeq: ["error", "always", { null: "ignore" }],
      // No `any` anywhere — tests included (ROADMAP Stage 11 backlog).
      "@typescript-eslint/no-explicit-any": "error",
      // House style (doc/STYLE.md): every control-flow construct carries a
      // block, and no control-flow body rides the header line. curly:all bans
      // bare bodies; the local rule names the actual house rule and fires even
      // on block-bodied one-liners.
      curly: ["error", "all"],
      "local/no-single-line-control-flow": "error",
      // Tests: ceiling kept at 20 by user decision 2026-12-10 (metadata-validation
      // and prepare-mounts were split to fit); tighten at the end of the roadmap.
      complexity: ["error", { max: 20 }],
    },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      // src has no `any` today; keep it that way.
      "@typescript-eslint/no-explicit-any": "error",
      // src ceiling kept at 35 by user decision 2026-12-10 (p95 ≈ 15, max ≈ 35):
      // known mega-functions exceed it and carry an inline, roadmap-tracked
      // exception (compileYangModules, makeNode, validateType, tokenize,
      // walkFields, canonicalFormOf, validateFormValue, visit). Tighten only at
      // the end of the roadmap.
      complexity: ["error", { max: 35 }],
    },
  },
);
