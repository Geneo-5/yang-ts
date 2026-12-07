import reactHooks from "eslint-plugin-react-hooks";
import complexity from "eslint-plugin-complexity";
import tseslint from "typescript-eslint";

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
    plugins: { "react-hooks": reactHooks, complexity },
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
      "eqeqeq": ["error", "always", { null: "ignore" }],
      // Test doubles and structural helpers keep their `any` annotations; src stays clean.
      "@typescript-eslint/no-explicit-any": "off",
      // Tests: ceiling locked just above today's max (20 — metadata-validation
      // and prepare-mounts were split to fit).
      "complexity": ["error", { max: 20 }],
    },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      // src has no `any` today; keep it that way.
      "@typescript-eslint/no-explicit-any": "error",
      // src ceiling locked just above the second-tier distribution (p95 ≈ 15,
      // max ≈ 35): eight known mega-functions exceed it and carry an inline,
      // roadmap-tracked exception (compileYangModules, makeNode, validateType,
      // tokenize, walkFields, canonicalFormOf, validateFormValue, visit).
      // Tighten toward 30 as those are split.
      "complexity": ["error", { max: 35 }],
    },
  },
);
