import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import type { YangDocument } from "../src/index.js";

function fixture(path: string): string {
  return readFileSync(
    fileURLToPath(new URL(`./fixtures/yang/${path}`, import.meta.url)),
    "utf8",
  );
}

describe("YANG module dependency resolution", () => {
  it("resolves the complete RFC 8343 interface import closure with pinned revisions", async () => {
    const source = fixture("standard/ietf/RFC/ietf-interfaces@2018-02-20.yang");
    const modules: Record<string, string> = {
      "ietf-yang-types": fixture(
        "standard/ietf/RFC/ietf-yang-types@2013-07-15.yang",
      ),
    };
    const result = await resolveModuleSet([parseYang(source)], {
      async loadModule(name, revision) {
        const candidate = modules[name];
        if (!candidate) {
          return undefined;
        }
        const module = parseYang(candidate);
        return !revision ||
          module.children.some(
            (child) =>
              child.keyword === "revision" && child.argument === revision,
          )
          ? candidate
          : undefined;
      },
    });
    expect(result.modules.map((module) => module.argument)).toEqual([
      "ietf-interfaces",
      "ietf-yang-types",
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it("resolves the full checked-in oven and interface augment fixture sets", async () => {
    const paths = [
      "sysrepo/oven.yang",
      "standard/ietf/RFC/ietf-interfaces@2018-02-20.yang",
      "standard/ietf/RFC/ietf-ip@2018-02-22.yang",
      "standard/ietf/RFC/ietf-inet-types@2013-07-15.yang",
      "standard/ietf/RFC/ietf-yang-types@2013-07-15.yang",
      "standard/ietf/draft/ietf-if-extensions@2025-08-07.yang",
      "standard/ietf/draft/ietf-if-ethernet-like@2025-08-07.yang",
      "standard/iana/iana-if-type@2023-01-26.yang",
    ];
    const sources = paths.map(fixture);
    const roots = sources.map((source) => parseYang(source));
    const byName = new Map(roots.map((module) => [module.argument, module]));
    const result = await resolveModuleSet(roots, {
      async loadModule(name) {
        return byName.get(name);
      },
    });
    expect(result.modules.map((module) => module.argument)).toEqual([
      "iana-if-type",
      "ietf-if-ethernet-like",
      "ietf-if-extensions",
      "ietf-inet-types",
      "ietf-interfaces",
      "ietf-ip",
      "ietf-yang-types",
      "oven",
    ]);
    expect(result.diagnostics).toEqual([]);
  });

  it("selects the newest unpinned revision and diagnoses duplicate source revisions", async () => {
    const root = parseYang(
      `module root { yang-version 1.1; namespace "urn:root"; prefix r; import dep { prefix d; } }`,
    );
    const dep = (revision: string) =>
      `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; revision ${revision}; }`;
    const chosen = await resolveModuleSet([root], {
      async loadModule() {
        return [dep("2024-01-01"), dep("2025-01-01")];
      },
    });
    expect(
      chosen.modules
        .find((module) => module.argument === "dep")
        ?.children.find((child) => child.keyword === "revision")?.argument,
    ).toBe("2025-01-01");
    const ambiguous = await resolveModuleSet([root], {
      async loadModule() {
        return [dep("2025-01-01"), dep("2025-01-01")];
      },
    });
    expect(ambiguous.diagnostics.map((item) => item.code)).toContain(
      "ambiguous-revision",
    );
  });

  it("reports missing dependencies, import cycles and include cycles with source locations", async () => {
    const missingRoot = parseYang(
      `module root { yang-version 1.1; namespace "urn:root"; prefix r; import absent { prefix a; } }`,
    );
    const missing = await resolveModuleSet([missingRoot], {
      async loadModule(): Promise<YangDocument | undefined> {
        return undefined;
      },
    });
    expect(missing.diagnostics[0]).toMatchObject({
      code: "missing-module",
      sourceModule: "root",
      sourceLocation: { line: 1 },
    });

    const a = parseYang(
      `module a { yang-version 1.1; namespace "urn:a"; prefix a; import b { prefix b; } }`,
    );
    const importCycle = await resolveModuleSet([a], {
      async loadModule(name) {
        if (name === "b") {
          return `module b { yang-version 1.1; namespace "urn:b"; prefix b; import a { prefix a; } }`;
        }
        return undefined;
      },
    });
    expect(importCycle.diagnostics.map((item) => item.code)).toContain(
      "import-cycle",
    );

    const includeRoot = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; include one; }`,
    );
    const includeCycle = await resolveModuleSet([includeRoot], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule(name) {
        return name === "one"
          ? `submodule one { yang-version 1.1; belongs-to owner { prefix o; } include two; }`
          : `submodule two { yang-version 1.1; belongs-to owner { prefix o; } include one; }`;
      },
    });
    expect(includeCycle.diagnostics.map((item) => item.code)).toContain(
      "include-cycle",
    );
  });

  it("resolves submodules and their imports and checks belongs-to", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; include parts; }`,
    );
    const resolved = await resolveModuleSet([root], {
      async loadModule(name) {
        return name === "dep"
          ? `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; }`
          : undefined;
      },
      async loadSubmodule() {
        return `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } import dep { prefix d; } }`;
      },
    });
    expect(resolved.submodules.map((module) => module.argument)).toEqual([
      "parts",
    ]);
    expect(resolved.modules.map((module) => module.argument)).toEqual([
      "dep",
      "owner",
    ]);
    expect(resolved.diagnostics).toEqual([]);

    const invalid = await resolveModuleSet([root], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule() {
        return `submodule parts { yang-version 1.1; belongs-to someone-else { prefix x; } }`;
      },
    });
    expect(invalid.diagnostics.map((item) => item.code)).toContain(
      "invalid-belongs-to",
    );
  });

  it("diagnoses two revisions of one module reached through differently pinned imports and compiles one", async () => {
    const dep = (revision: string) =>
      `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; revision ${revision}; container offered { leaf id { type string; } } }`;
    const b = `module b { yang-version 1.1; namespace "urn:b"; prefix b;
      import dep { prefix d; revision-date 2025-01-01; }
      import a { prefix x; }
      container consumer { leaf uses-dep { type string; } }
    }`;
    const a = `module a { yang-version 1.1; namespace "urn:a"; prefix a; import dep { prefix d; revision-date 2024-01-01; } }`;
    const resolved = await resolveModuleSet([parseYang(b)], {
      async loadModule(name, pinned) {
        if (name === "dep") {
          return dep(pinned ?? "2025-01-01");
        }
        if (name === "a") {
          return a;
        }
        return undefined;
      },
    });
    // RFC 7950 section 5.6.5: imported revisions may differ, but the resolver
    // reports the conflict instead of silently keeping both.
    expect(resolved.diagnostics.map((item) => item.code)).toContain(
      "duplicate-revision",
    );
    expect(
      resolved.modules.map(
        (module) =>
          `${module.argument}@${module.children.find((child) => child.keyword === "revision")?.argument}`,
      ),
    ).toEqual(expect.arrayContaining(["dep@2024-01-01", "dep@2025-01-01"]));
    // Compilation binds one revision per module name (the newest): dep's nodes
    // appear once and no misleading per-node duplicate-node is reported.
    const schema = compileYangModules(resolved);
    expect(schema.diagnostics).toEqual([]);
    expect(
      schema.roots.filter(
        (node) => node.module === "dep" && node.name === "offered",
      ),
    ).toHaveLength(1);
  });
});

describe("resolver gap arms", () => {
  const rootWithInclude = (includes: string) =>
    parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; ${includes} container c { leaf id { type string; } } }`,
    );

  it("reports invalid and unexpected documents from one loader answer, and counts array payloads", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep { prefix d; } container c { leaf id { type string; } } }`,
    );
    const result = await resolveModuleSet([root], {
      async loadModule() {
        return [
          "not yang at all {{{",
          `module other { yang-version 1.1; namespace "urn:other"; prefix o; }`,
        ];
      },
    });
    const codes = result.diagnostics.map((item) => item.code);
    expect(codes).toContain("invalid-document");
    expect(codes).toContain("unexpected-document");
  });

  it("refuses a second submodule once the submodule budget is reached", async () => {
    const root = rootWithInclude(`include parts-a; include parts-b;`);
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          return undefined;
        },
        async loadSubmodule(name) {
          return `submodule ${name} { yang-version 1.1; belongs-to owner { prefix o; } leaf h { type string; } }`;
        },
      },
      { budget: { maxSubmodules: 1 } },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "budget-exceeded",
    );
    expect(result.submodules.map((module) => module.argument)).toEqual([
      "parts-a",
    ]);
  });

  it("early-returns reportBudget when a violation is already reported", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep { prefix d; } container c { leaf id { type string; } } }`,
    );
    const dep = `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; import deep { prefix x; } container c { leaf id { type string; } } }`;
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule(name) {
          return name === "dep" ? dep : undefined;
        },
      },
      { budget: { maxSourceCharacters: 10, maxDepth: 1 } },
    );
    // trackSource overspends on dep (violation reported); dep's own import is then
    // refused by depth — reportBudget must early-return, not double-report.
    expect(
      result.diagnostics.filter((item) => item.code === "budget-exceeded"),
    ).toHaveLength(1);
  });

  it("caches a submodule included twice", async () => {
    const root = rootWithInclude(`include parts; include parts;`);
    let loads = 0;
    const result = await resolveModuleSet([root], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule() {
        loads += 1;
        return `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } leaf h { type string; } }`;
      },
    });
    expect(loads).toBe(1);
    expect(result.submodules.map((module) => module.argument)).toEqual([
      "parts",
    ]);
  });

  it("reports a missing submodule loader and a throwing one", async () => {
    const root = rootWithInclude(`include parts;`);
    const noLoader = await resolveModuleSet([root], {
      async loadModule() {
        return undefined;
      },
    });
    expect(noLoader.diagnostics.map((item) => item.code)).toContain(
      "missing-submodule",
    );

    const throwing = await resolveModuleSet([root], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule() {
        throw new Error("boom");
      },
    });
    expect(throwing.diagnostics.map((item) => item.code)).toContain(
      "invalid-document",
    );
  });

  it("refuses a submodule load past the wall-clock deadline", async () => {
    const root = rootWithInclude(`include parts;`);
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          return undefined;
        },
        async loadSubmodule() {
          await new Promise((resolve) => setTimeout(resolve, 5));
          return `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } leaf h { type string; } }`;
        },
      },
      { budget: { deadlineMs: 1 } },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "budget-exceeded",
    );
    expect(result.submodules).toEqual([]);
  });

  it("reports a cooperative cancellation mid-parse as cancelled, not invalid-document", async () => {
    const root = rootWithInclude(`include parts;`);
    const controller = new AbortController();
    controller.abort();
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          return undefined;
        },
        async loadSubmodule() {
          return `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } leaf h { type string; } }`;
        },
      },
      { signal: controller.signal },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain("cancelled");
  });

  it("reports a submodule the loader does not find", async () => {
    const root = rootWithInclude(`include parts;`);
    const result = await resolveModuleSet([root], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule() {
        return undefined;
      },
    });
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "missing-submodule",
    );
  });

  it("reports an import cycle through the loaded dependency key", async () => {
    const a = `module a { yang-version 1.1; namespace "urn:a"; prefix a; import b { prefix b; } container c { leaf id { type string; } } }`;
    const b = `module b { yang-version 1.1; namespace "urn:b"; prefix b; import a { prefix a; } container c { leaf id { type string; } } }`;
    const result = await resolveModuleSet([parseYang(a)], {
      async loadModule(name) {
        return name === "b" ? b : name === "a" ? a : undefined;
      },
    });
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "import-cycle",
    );
  });

  it("refuses a submodule used as an entry root", async () => {
    const submodule = parseYang(
      `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } leaf h { type string; } }`,
    );
    const result = await resolveModuleSet([submodule], {
      async loadModule() {
        return undefined;
      },
    });
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "unexpected-document",
    );
    expect(result.roots).toEqual([]);
  });

  it("reports two revisions of one submodule and sorts them", async () => {
    const root = rootWithInclude(
      `include parts { revision-date 2026-01-01; } include parts { revision-date 2026-02-01; }`,
    );
    const result = await resolveModuleSet([root], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule(_name, revision) {
        return `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } revision ${revision ?? "2026-01-01"}; leaf h { type string; } }`;
      },
    });
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "duplicate-revision",
    );
    expect(result.submodules.map((module) => revisionOfLocal(module))).toEqual([
      "2026-01-01",
      "2026-02-01",
    ]);
  });
});

function revisionOfLocal(module: {
  children: readonly { keyword: string; argument?: string }[];
}): string | undefined {
  return module.children.find((child) => child.keyword === "revision")
    ?.argument;
}

describe("resolver interrupt and refusal arms", () => {
  it("reports a cooperative cancellation inside selectDocument for a module", async () => {
    const controller = new AbortController();
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep { prefix d; } container c { leaf id { type string; } } }`,
    );
    const dep = `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; container c { leaf id { type string; } } }`;
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          controller.abort();
          return dep;
        },
      },
      { signal: controller.signal },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain("cancelled");
    expect(result.modules.map((module) => module.argument)).not.toContain(
      "dep",
    );
  });

  it("reports a cooperative cancellation inside selectDocument for a submodule", async () => {
    const controller = new AbortController();
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; include parts; container c { leaf id { type string; } } }`,
    );
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          return undefined;
        },
        async loadSubmodule() {
          controller.abort();
          return `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } leaf h { type string; } }`;
        },
      },
      { signal: controller.signal },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain("cancelled");
    expect(result.submodules).toEqual([]);
  });

  it("reports a pinned revision the loader does not carry", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep { prefix d; revision-date 2026-01-01; } container c { leaf id { type string; } } }`,
    );
    const dep = `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; revision 2026-02-01; container c { leaf id { type string; } } }`;
    const result = await resolveModuleSet([root], {
      async loadModule() {
        return dep;
      },
    });
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "missing-revision",
    );
  });

  it("refuses later loads once a violation is reported", async () => {
    const leaves = Array.from(
      { length: 50 },
      (_, index) => `leaf l${index} { type string; }`,
    ).join(" ");
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep-a { prefix a; } import dep-b { prefix b; } container c { leaf id { type string; } } }`,
    );
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule(name) {
          return `module ${name} { yang-version 1.1; namespace "urn:${name}"; prefix ${name[0]}; container c { ${leaves} } }`;
        },
      },
      { budget: { maxSourceCharacters: 10 } },
    );
    // trackSource overspends on dep-a and switches the resolver into refusing
    // mode; dep-b's guard then refuses it silently.
    expect(
      result.diagnostics.filter((item) => item.code === "budget-exceeded"),
    ).toHaveLength(1);
    expect(result.modules.map((module) => module.argument)).not.toContain(
      "dep-b",
    );
  });

  it("refuses a module once the module budget is reached", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep-a { prefix a; } import dep-b { prefix b; } container c { leaf id { type string; } } }`,
    );
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule(name) {
          return `module ${name} { yang-version 1.1; namespace "urn:${name}"; prefix ${name[0]}; container c { leaf id { type string; } } }`;
        },
      },
      { budget: { maxModules: 1 } },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "budget-exceeded",
    );
    expect(result.modules.map((module) => module.argument)).toEqual([
      "dep-a",
      "owner",
    ]);
  });

  it("reports a loader that throws for a module", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep { prefix d; } container c { leaf id { type string; } } }`,
    );
    const result = await resolveModuleSet([root], {
      async loadModule() {
        throw new Error("boom");
      },
    });
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "invalid-document",
    );
  });

  it("refuses a module load that overspends the wall-clock deadline", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep { prefix d; } container c { leaf id { type string; } } }`,
    );
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          await new Promise((resolve) => setTimeout(resolve, 5));
          return `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; container c { leaf id { type string; } } }`;
        },
      },
      { budget: { deadlineMs: 1 } },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "budget-exceeded",
    );
    expect(result.modules.map((module) => module.argument)).toEqual(["owner"]);
  });

  it("refuses a submodule include chain past the depth budget", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; include parts; container c { leaf id { type string; } } }`,
    );
    const parts = `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } include deep; leaf h { type string; } }`;
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          return undefined;
        },
        async loadSubmodule(name) {
          if (name === "parts") {
            return parts;
          }
          return `submodule deep { yang-version 1.1; belongs-to owner { prefix o; } leaf d { type string; } }`;
        },
      },
      { budget: { maxDepth: 1 } },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "budget-exceeded",
    );
    expect(result.submodules.map((module) => module.argument)).toEqual([
      "parts",
    ]);
  });

  it("reports a deadline interrupt inside selectDocument as budget-exceeded", async () => {
    // Wide margin over the 1 ms deadline (parse is ~20 ms locally): a parse
    // that finishes inside the deadline would legitimately report nothing,
    // making this test flaky on fast runners.
    const leaves = Array.from(
      { length: 2000 },
      (_, index) => `leaf l${index} { type string; }`,
    ).join(" ");
    const dep = `module dep { yang-version 1.1; namespace "urn:dep"; prefix d; container c { ${leaves} } }`;
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; import dep { prefix d; } container c { leaf id { type string; } } }`,
    );
    const result = await resolveModuleSet(
      [root],
      {
        async loadModule() {
          return dep;
        },
      },
      { budget: { deadlineMs: 1 } },
    );
    expect(result.diagnostics.map((item) => item.code)).toContain(
      "budget-exceeded",
    );
    expect(result.modules.map((module) => module.argument)).toEqual(["owner"]);
  });
});
