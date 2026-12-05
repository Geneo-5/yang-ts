import reactHooks from "eslint-plugin-react-hooks";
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
    plugins: { "react-hooks": reactHooks },
    rules: {
      // Error-level: these catch real bugs and are enforced in CI.
      "react-hooks/rules-of-hooks": "error",
      "prefer-const": "error",
      // Advisory by design (it is a heuristic, not a correctness rule).
      "react-hooks/exhaustive-deps": "warn",
      // Warning-level until the dead-code audit recorded in ROADMAP.md
      // ("Open tasks — dead-code audit") is done: the audit must decide on
      // every reported site, and the code stays in place until then.
      "@typescript-eslint/no-unused-vars": "warn",
      // Test doubles and structural helpers in tests keep their `any`
      // annotations pending the same audit (see ROADMAP.md); src stays clean.
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
  {
    files: ["src/**/*.ts"],
    rules: {
      // src has no `any` today; keep it that way.
      "@typescript-eslint/no-explicit-any": "error",
    },
  },
);
