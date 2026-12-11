import { readFileSync, existsSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import * as publicApi from "../src/index.js";
import * as reactApi from "../src/react/index.js";

const root = fileURLToPath(new URL("..", import.meta.url));
const GUIDE = `${root}/doc/GUIDE.md`;

/** The engine APIs the guide must document (the complete public surface). */
const DOCUMENTED_APIS = [
  "parseYang",
  "YangSyntaxError",
  "resolveModuleSet",
  "compileYangModules",
  "serializeCompiledSchema",
  "deserializeCompiledSchema",
  "CompiledSchemaFormatError",
  "buildAccessibleTree",
  "createConstraintEvaluator",
  "validateDataTree",
  "evaluateCandidates",
  "createFormModel",
  "validateFormValue",
  "canonicalFormOf",
  "activeCaseFields",
  "activeRequiredValues",
  "listEntryFields",
  "listEntryValues",
  "withListEntry",
  "yangJsonToDocument",
  "documentToYangJson",
  "YangJsonError",
  "restconfErrorToFieldPath",
  "conditionalHeaders",
  "discoverRestconfRoot",
  "discoverSubscribedNotificationStreams",
  "establishRestconfSubscription",
  "modifyRestconfSubscription",
  "deleteRestconfSubscription",
  "createRestconfSubscription",
  "SubscriptionUriInUseError",
  "readYangLibraryId",
  "watchYangLibrary",
  "createRestconfYangPatchRequest",
  "readYangPatchStatus",
  "parseRestconfNotification",
  "RestconfNotificationError",
  "createFetchEventSource",
  "RestconfListingUnsupportedError",
  "createRestconfModuleLoader",
  "findSchemaLibraryMismatches",
  "yangLibraryInventory",
  "compileInputsFromInventory",
  "nodeToRestconfDataPath",
  "nodeToRestconfDatastorePath",
  "nodeToXPath",
  "createRestconfNotificationStream",
  "yangFieldSpec",
  "createRestconfGetRequest",
  "createRestconfListingRequest",
  "createRestconfDatastoreRequest",
  "createRestconfNmdaProbeRequest",
  "createRestconfSetRequest",
  "createRestconfAddRequest",
  "createRestconfUpdateRequest",
  "createRestconfDeleteRequest",
  "createRestconfRpcRequest",
  "createRestconfActionRequest",
  "readRestconfData",
  "readRestconfListEntries",
  "readRestconfRpcOutput",
  "buildRestconfFields",
  "parseRestconfDataPath",
  "parseLocationHeader",
];

/** Calls the guide makes that are not engine APIs (globals and JS built-ins). */
const NON_ENGINE_CALLS = new Set([
  "DOMParser",
  "XMLSerializer",
  "JSON",
  "Math",
  "Number",
  "String",
  "Boolean",
  "fetch",
  "console",
  "Error",
  "Promise",
  "URL",
  "Set",
  "Map",
  "Response",
  "FormData",
  "RegExp",
  "Date",
  "encodeURIComponent",
  "decodeURIComponent",
  "AbortController",
  "Interaction",
  "await",
  "new",
  "return",
  "if",
  "for",
  "while",
  "throw",
  "typeof",
  "import",
  "export",
  "try",
  "catch",
  "finally",
  "else",
  "switch",
  "case",
  "function",
  "async",
  "then",
  // chargers and helpers the guide defines itself in its snippets
  "loadModule",
  "loadSubmodule",
  "send",
  "recompile",
  // React — a peer dependency's API, not the engine's (§208)
  "createElement",
  "useEffect",
  "useState",
  "useMemo",
  "useRef",
  "useCallback",
]);

const extractCodeBlocks = (markdown: string): string[] =>
  [
    ...markdown.matchAll(/```(?:ts|typescript|sh|bash|shell)\n([\s\S]*?)```/g),
  ].map((match) => match[1]!);

describe("usage guide", () => {
  const markdown = existsSync(GUIDE) ? readFileSync(GUIDE, "utf8") : undefined;

  it("exists and covers the pipeline end to end", () => {
    expect(
      markdown,
      "GUIDE.md is the usage guide — see doc/roadmap/stage-8-8b.md",
    ).toBeDefined();
  });

  it("documents every public engine API", () => {
    expect(markdown).toBeDefined();
    if (!markdown) {
      return;
    }
    for (const api of DOCUMENTED_APIS) {
      expect(
        new RegExp(`\\b${api}\\b`).test(markdown),
        `GUIDE.md must mention '${api}'`,
      ).toBe(true);
      expect(api in publicApi, `'${api}' must exist in the public barrel`).toBe(
        true,
      );
    }
  });

  it("documents the React hooks of yang-browser-engine/react (§208)", () => {
    expect(markdown).toBeDefined();
    if (!markdown) {
      return;
    }
    for (const hook of [
      "YangProvider",
      "useYangSchema",
      "useFormModel",
      "useFieldValidation",
      "useDataValidation",
      "useCandidates",
      "useRestconfResource",
      "useRestconfOperation",
      "useRestconfNotifications",
      "useYangRestconfSchema",
      "useRestconfSubscription",
      "useValidatedGetBody",
      "createYangRunner",
      "spawnYangWorker",
      "YangTaskCancelledError",
      "useYangLocation",
      "useYangField",
      "YangField",
      "useRestconfTree",
    ]) {
      expect(
        new RegExp(`\\b${hook}\\b`).test(markdown),
        `GUIDE.md must mention '${hook}'`,
      ).toBe(true);
      // The sub-path barrel decides existence; the core barrel stays React-free.
      expect(
        hook in reactApi,
        `'${hook}' must exist in yang-browser-engine/react`,
      ).toBe(true);
      expect(
        hook in publicApi,
        `'${hook}' must NOT be in the core barrel (sub-path only)`,
      ).toBe(false);
    }
  });

  it("calls nothing that is not exported (broken-reference audit)", () => {
    expect(markdown).toBeDefined();
    if (!markdown) {
      return;
    }
    const calls = new Set<string>();
    for (const block of extractCodeBlocks(markdown)) {
      for (const match of block.matchAll(
        /(?:^|[^.\w])([A-Za-z_][A-Za-z0-9$_]*)\s*\(/gm,
      )) {
        calls.add(match[1]!);
      }
    }
    const engine = { ...publicApi, ...reactApi };
    for (const call of calls) {
      if (NON_ENGINE_CALLS.has(call)) {
        continue;
      }
      expect(
        call in engine,
        `GUIDE.md snippet calls '${call}()' which is not a public engine API`,
      ).toBe(true);
    }
  });

  it("is linked from the README", () => {
    const readme = readFileSync(`${root}/README.md`, "utf8");
    expect(readme).toContain("GUIDE.md");
  });
});

describe("agent documentation and point-in-time numbers (Stage 13.3)", () => {
  const pkg = JSON.parse(readFileSync(`${root}/package.json`, "utf8")) as {
    scripts?: Record<string, string>;
  };
  const scripts = pkg.scripts ?? {};
  // npm builtins, not package.json scripts — checked against the CLI, not the manifest.
  const NPM_BUILTINS = new Set([
    "install",
    "ci",
    "audit",
    "pack",
    "test",
    "run",
    "exec",
    "init",
    "publish",
    "link",
    "unlink",
    "update",
    "ls",
    "outdated",
    "why",
    "view",
    "search",
    "info",
    "help",
    "version",
    "whoami",
    "login",
    "logout",
    "deprecate",
    "star",
    "bugs",
    "docs",
    "doctor",
    "explore",
    "fund",
    "get",
    "hook",
    "owner",
    "ping",
    "profile",
    "prune",
    "rebuild",
    "repo",
    "root",
    "set",
    "shrinkwrap",
    "stage",
    "team",
    "token",
    "unpublish",
    "watch",
  ]);

  it("ships a discoverable pointer skill whose body names the agent docs", () => {
    const skill = `${root}/.vibe/skills/yang-repo/SKILL.md`;
    expect(
      existsSync(skill),
      ".vibe/skills/yang-repo/SKILL.md must exist",
    ).toBe(true);
    const body = readFileSync(skill, "utf8");
    const frontmatter = body.match(/^---\n([\s\S]*?)\n---/);
    expect(frontmatter, "skill must carry YAML frontmatter").toBeTruthy();
    const fm = frontmatter![1]!;
    expect(
      /^name:\s*yang-repo\s*$/m.test(fm),
      "frontmatter must name the skill yang-repo",
    ).toBe(true);
    expect(
      /^description:\s*\S/m.test(fm),
      "frontmatter must carry a description",
    ).toBe(true);
    expect(body).toContain("doc/agents/gate-and-commit.md");
    expect(body).toContain("doc/agents/roadmap.md");
  });

  it("keeps AGENTS.md pointing at the agent docs, which exist", () => {
    const agents = readFileSync(`${root}/AGENTS.md`, "utf8");
    expect(agents).toContain("doc/agents/gate-and-commit.md");
    expect(agents).toContain("doc/agents/roadmap.md");
    for (const file of ["gate-and-commit.md", "roadmap.md"]) {
      expect(
        existsSync(`${root}/doc/agents/${file}`),
        `doc/agents/${file} must exist`,
      ).toBe(true);
    }
  });

  it("names only real gate commands in the agent docs and AGENTS.md", () => {
    for (const file of [
      "doc/agents/gate-and-commit.md",
      "doc/agents/roadmap.md",
      "AGENTS.md",
    ]) {
      const body = readFileSync(`${root}/${file}`, "utf8");
      for (const match of body.matchAll(
        /(?:^|[^\w-])npm\s+(?:run\s+)?([a-z][a-z0-9:_-]*)/gi,
      )) {
        const command = match[1]!;
        if (NPM_BUILTINS.has(command)) {
          continue;
        }
        expect(
          scripts[command],
          `'${command}' in ${file} must be a real package.json script`,
        ).toBeTruthy();
      }
    }
  });

  it("marks coverage numbers point-in-time (a date rides the figure's line)", () => {
    const files = [
      "README.md",
      ...readdirSync(`${root}/doc`)
        .filter((f) => f.endsWith(".md"))
        .map((f) => `doc/${f}`),
    ];
    for (const file of files) {
      const body = readFileSync(`${root}/${file}`, "utf8");
      for (const [index, line] of body.split("\n").entries()) {
        if (
          /\b\d{2,3}(\.\d+)?\s*(statements|branches|functions|lines)\b/.test(
            line,
          )
        ) {
          expect(
            /\d{4}-\d{2}-\d{2}/.test(line),
            `${file}:${index + 1} carries a coverage figure without a date marker`,
          ).toBe(true);
        }
      }
    }
  });
});
