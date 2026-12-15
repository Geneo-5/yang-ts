import reactHooks from "eslint-plugin-react-hooks";
import jsdoc from "eslint-plugin-jsdoc";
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
      jsdoc,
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
      // Documentation gate (eslint-plugin-jsdoc, ESLint-10-compatible):
      // malformed docs and thin/empty ones are bugs, not style nits. TSDoc-only
      // tags (@remarks, @privateRemarks, @packageDocumentation, @defaultValue)
      // are allow-listed alongside the standard ones.
      "jsdoc/check-syntax": "error",
      "jsdoc/no-multi-asterisks": "error",
      "jsdoc/no-bad-blocks": "error",
      "jsdoc/no-blank-blocks": "error",
      "jsdoc/require-description": "error",
      "jsdoc/check-tag-names": [
        "error",
        {
          definedTags: [
            "public",
            "link",
            "remarks",
            "privateRemarks",
            "packageDocumentation",
            "defaultValue",
            "typeParam",
          ],
        },
      ],
      "jsdoc/informative-docs": "error",
      "jsdoc/require-hyphen-before-param-description": "error",
      // Canonical api-extractor order (user guide, 2026-12-15): résumé →
      // @remarks → @privateRemarks → block tags → release tag LAST. Separate
      // groups so exactly one blank line sits between sections and none inside.
      "jsdoc/sort-tags": [
        "error",
        {
          tagSequence: [
            { tags: ["summary", "remarks", "privateRemarks"] },
            {
              tags: [
                "typeParam",
                "param",
                "returns",
                "defaultValue",
                "deprecated",
                "see",
              ],
            },
            { tags: ["example"] },
            {
              tags: [
                "public",
                "beta",
                "alpha",
                "internal",
                "virtual",
                "override",
                "sealed",
              ],
            },
          ],
        },
      ],
      "jsdoc/require-param-description": "error",
      "jsdoc/require-returns-description": "error",
      "jsdoc/check-alignment": "error",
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
      // src ceiling tightened to 10 (user decision 2026-12-12): the complexity
      // chantier (waves A–E, pushed through a9c2065) brought every src function
      // to ≤ 10; the probe (.complexity-probe.tmp.mjs) enforces the same bound.
      complexity: ["error", { max: 10 }],
    },
  },
);
