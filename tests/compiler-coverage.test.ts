import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { documentNamespace, isIdentityDerivedFrom } from "../src/internal.js";
import { findNode } from "./dom.js";

async function compile(
  source: string,
  options?: Parameters<typeof compileYangModules>[1],
) {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet, options);
}

describe("compiler coverage: document and revision arms", () => {
  it("falls back to the parent module namespace for a submodule without one", async () => {
    const parent = parseYang(
      `module parent { yang-version 1.1; namespace "urn:parent"; prefix p; include extra; container c { leaf l { type string; } } }`,
    );
    const moduleSet = await resolveModuleSet([parent], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule(name) {
        return name === "extra"
          ? `submodule extra { yang-version 1.1; belongs-to parent { prefix p; } container sub { leaf s { type string; } } }`
          : undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(documentNamespace(schema, "extra")).toBe("urn:parent");
  });

  it("selects the pinned revision through a qualified typedef reference", async () => {
    const library = (revision: string) =>
      `module library { yang-version 1.1; namespace "urn:library"; prefix l; revision ${revision}; typedef port-number { type uint16; } }`;
    const application = parseYang(
      `module application { yang-version 1.1; namespace "urn:application"; prefix a; import library { prefix l; revision-date 2024-01-01; } container service { leaf port { type l:port-number { range "1..10"; } } } }`,
    );
    const moduleSet = await resolveModuleSet([application], {
      async loadModule(name, revision) {
        if (name !== "library") {
          return undefined;
        }
        if (revision === "2024-01-01") {
          return parseYang(library("2024-01-01"));
        }
        if (revision === "2025-01-01") {
          return parseYang(library("2025-01-01"));
        }
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    // The pinned 2024 revision is selected; the restriction is legal for uint16.
    expect(
      schema.diagnostics.filter(
        (item) => item.code === "invalid-type-restriction",
      ),
    ).toEqual([]);
    expect(findNode(schema.roots, "service")?.children[0]).toMatchObject({
      resolvedType: "uint16",
    });
  });

  it("diagnoses an augment path whose prefix has too many segments", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; container system { leaf name { type string; } } }`,
    );
    const extension = parseYang(
      `module extension { yang-version 1.1; namespace "urn:extension"; prefix e; import base { prefix b; } augment /b:system/b:name/b:extra:detail { leaf detail { type string; } } }`,
    );
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(schema.diagnostics.map((item) => item.code)).toContain(
      "unresolved-prefix",
    );
  });
});

describe("compiler coverage: mount-point index arms", () => {
  it("skips mount-point entries with an empty or whitespace label", async () => {
    const schema = await compile(
      `module mounted { yang-version 1.1; namespace "urn:mounted"; prefix m; container root { mount-point "   "; leaf name { type string; } } }`,
    );
    expect(Object.keys(schema.mountPoints)).toEqual([]);
  });

  it("indexes mount-point nodes by module:label", async () => {
    const schema = await compile(
      `module mounted { yang-version 1.1; namespace "urn:mounted"; prefix m; container root { mount-point "root"; leaf name { type string; } } }`,
    );
    expect(
      schema.mountPoints["mounted:root"]?.map((node) => node.name),
    ).toEqual(["root"]);
  });
});

describe("compiler coverage: duplicates, scoped symbols and typedef cycles", () => {
  it("reports duplicate top-level nodes in one module", async () => {
    const schema = await compile(
      `module dup { yang-version 1.1; namespace "urn:dup"; prefix d; container system { leaf a { type string; } } container system { leaf b { type string; } } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "duplicate-node"),
    ).toHaveLength(1);
  });

  it("resolves a typedef declared inside a grouping through the uses scope", async () => {
    const schema = await compile(
      `module scoped { yang-version 1.1; namespace "urn:scoped"; prefix s; grouping g { typedef t { type string; } leaf l { type t; } } container c { uses g; } }`,
    );
    const leaf = findNode(schema.roots, "c")?.children[0];
    expect(leaf).toMatchObject({
      kind: "leaf",
      name: "l",
      resolvedType: "string",
    });
    expect(schema.diagnostics).toEqual([]);
  });

  it("reports a typedef cycle", async () => {
    const schema = await compile(
      `module cycle { yang-version 1.1; namespace "urn:cycle"; prefix c; typedef a { type b; } typedef b { type a; } container c { leaf l { type a; } } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "typedef-cycle"),
    ).toHaveLength(1);
  });
});

describe("compiler coverage: feature-disabled enum values through typedef chains", () => {
  it("reports enum values gated in a typedef layer of the chain", async () => {
    const schema = await compile(
      `module gated { yang-version 1.1; namespace "urn:gated"; prefix g; feature advanced; typedef base-enum { type enumeration { enum manual; enum turbo { if-feature advanced; } } } typedef gated-enum { type base-enum; } container c { leaf mode { type gated-enum; } } }`,
      { enabledFeatures: new Set() },
    );
    const leaf = findNode(schema.roots, "c")?.children[0];
    expect(leaf?.featureDisabledValues).toEqual(["turbo"]);
  });
});

describe("compiler coverage: refine arms inside uses", () => {
  it("reports an unresolved refine target", async () => {
    const schema = await compile(
      `module refine-miss { yang-version 1.1; namespace "urn:refine-miss"; prefix r; grouping g { leaf port { type uint16; } } container c { uses g { refine nonexistent { default 1; } } } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "unresolved-refine"),
    ).toHaveLength(1);
  });

  it("reports a refine property that is not allowed on the target kind", async () => {
    const schema = await compile(
      `module refine-bad { yang-version 1.1; namespace "urn:refine-bad"; prefix r; grouping g { leaf port { type uint16; } } container c { uses g { refine port { presence true; } } } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "invalid-refine"),
    ).toHaveLength(1);
  });

  it("appends must and if-feature through a refine instead of replacing them", async () => {
    const schema = await compile(
      `module refine-append { yang-version 1.1; namespace "urn:refine-append"; prefix r; feature adv; grouping g { leaf port { type uint16; must ". > 0"; if-feature adv; } } container c { uses g { refine port { must ". < 100"; if-feature adv; } } } }`,
      { enabledFeatures: new Set(["refine-append:adv"]) },
    );
    const leaf = findNode(schema.roots, "c")?.children[0];
    expect(
      leaf?.properties.must?.map((statement) => statement.argument),
    ).toEqual([". > 0", ". < 100"]);
    expect(
      leaf?.properties["if-feature"]?.map((statement) => statement.argument),
    ).toEqual(["adv", "adv"]);
  });

  it("replaces the default of a refined leaf-list", async () => {
    const schema = await compile(
      `module refine-list { yang-version 1.1; namespace "urn:refine-list"; prefix r; grouping g { leaf-list tags { type string; default "original"; } } container c { uses g { refine tags { default "refined"; } } } }`,
    );
    const leafList = findNode(schema.roots, "c")?.children[0];
    expect(
      leafList?.properties.default?.map((statement) => statement.argument),
    ).toEqual(["refined"]);
  });
});

describe("compiler coverage: augment inside uses", () => {
  it("reports an augment target that is not found inside the grouping", async () => {
    const schema = await compile(
      `module augment-miss { yang-version 1.1; namespace "urn:augment-miss"; prefix a; grouping g { container inner { leaf x { type string; } } } container c { uses g { augment nonexistent { leaf y { type string; } } } } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "unresolved-augment"),
    ).toHaveLength(1);
  });

  it("reports an augment target that cannot be augmented", async () => {
    const schema = await compile(
      `module augment-bad { yang-version 1.1; namespace "urn:augment-bad"; prefix a; grouping g { leaf leaf-target { type string; } } container c { uses g { augment leaf-target { leaf y { type string; } } } } }`,
    );
    expect(
      schema.diagnostics.filter(
        (item) => item.code === "invalid-augment-target",
      ),
    ).toHaveLength(1);
  });

  it("reports an augment that adds a duplicate node inside the grouping", async () => {
    const schema = await compile(
      `module augment-conflict { yang-version 1.1; namespace "urn:augment-conflict"; prefix a; grouping g { container inner { leaf x { type string; } } } container c { uses g { augment inner { leaf x { type uint8; } } } } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "augment-conflict"),
    ).toHaveLength(1);
  });
});

describe("compiler coverage: feature filtering inside uses", () => {
  it("drops feature-gated nodes from a grouping expansion when the feature is disabled", async () => {
    const source = `module gated-uses { yang-version 1.1; namespace "urn:gated-uses"; prefix g; feature advanced; grouping g { container gated { if-feature advanced; leaf x { type string; } } leaf always { type string; } } container c { uses g; } }`;
    const disabled = await compile(source, { enabledFeatures: new Set() });
    const enabled = await compile(source, {
      enabledFeatures: new Set(["gated-uses:advanced"]),
    });
    expect(
      findNode(disabled.roots, "c")?.children.map((node) => node.name),
    ).toEqual(["always"]);
    expect(
      findNode(enabled.roots, "c")?.children.map((node) => node.name),
    ).toEqual(["gated", "always"]);
  });
});

describe("compiler coverage: choice member duplicates and list keys", () => {
  it("reports a node declared in more than one case of a choice", async () => {
    const schema = await compile(
      `module choice-dup { yang-version 1.1; namespace "urn:choice-dup"; prefix c; choice mode { case a { leaf x { type string; } } case b { leaf x { type uint8; } } } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "duplicate-node"),
    ).toHaveLength(1);
  });
});

describe("compiler coverage: YANG 1 mount-point guard and uses cycle", () => {
  it("refuses a grouping carrying a mount-point from a YANG version 1 module", async () => {
    const library = parseYang(
      `module library { yang-version 1.1; namespace "urn:library"; prefix l; grouping g { container mounted { mount-point "root"; leaf x { type string; } } } }`,
    );
    const application = parseYang(
      `module application { yang-version 1; namespace "urn:application"; prefix a; import library { prefix l; } container c { uses l:g; } }`,
    );
    const moduleSet = await resolveModuleSet([application], {
      async loadModule(name) {
        return name === "library" ? library : undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter((item) => item.code === "invalid-schema-mount"),
    ).toHaveLength(1);
  });

  it("reports a grouping uses cycle", async () => {
    const schema = await compile(
      `module cycle { yang-version 1.1; namespace "urn:cycle"; prefix c; grouping g { uses g; } container c { uses g; } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "uses-cycle"),
    ).toHaveLength(1);
  });

  it("reports an unresolved grouping reference", async () => {
    const schema = await compile(
      `module missing { yang-version 1.1; namespace "urn:missing"; prefix m; container c { uses nonexistent; } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "unresolved-grouping"),
    ).toHaveLength(1);
  });
});

describe("compiler coverage: refreshConfig arms", () => {
  it("inherits config from the parent and honors own config statements", async () => {
    const schema = await compile(
      `module config { yang-version 1.1; namespace "urn:config"; prefix c; container parent { config false; leaf inherited { type string; } leaf own { config true; type string; } } }`,
    );
    const parent = findNode(schema.roots, "parent");
    expect(findNode(parent?.children ?? [], "inherited")?.config).toBe(false);
    expect(findNode(parent?.children ?? [], "own")?.config).toBe(true);
  });
});

describe("compiler coverage: operation metadata and nested actions", () => {
  it("carries metadata on an RPC operation", async () => {
    const schema = await compile(
      `module meta-rpc { yang-version 1.1; namespace "urn:meta-rpc"; prefix m; rpc reset { metadata { revision "2026-01-01"; } input { leaf force { type boolean; } } } }`,
    );
    const rpc = schema.operations.find(
      (operation) => operation.name === "reset",
    );
    expect(
      rpc?.metadata?.revision?.map((statement) => statement.argument),
    ).toEqual(["2026-01-01"]);
  });
});

describe("compiler coverage: operation augment arms", () => {
  it("reports an operation augment whose target does not exist", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; rpc status { output { leaf state { type string; } } } }`,
    );
    const extension = parseYang(
      `module extension { yang-version 1.1; namespace "urn:extension"; prefix e; import base { prefix b; } augment /b:missing/b:input { leaf detail { type string; } } }`,
    );
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter((item) => item.code === "unresolved-augment"),
    ).toHaveLength(1);
  });

  it("reports an operation augment that adds a duplicate parameter node", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; rpc status { output { leaf state { type string; } } } augment /b:status/b:output { leaf state { type uint8; } } }`,
    );
    const moduleSet = await resolveModuleSet([base], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter((item) => item.code === "augment-conflict"),
    ).toHaveLength(1);
  });

  it("reports an operation augment child kind that is not allowed", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; rpc status { output { leaf state { type string; } } } }`,
    );
    const extension = parseYang(
      `module extension { yang-version 1.1; namespace "urn:extension"; prefix e; import base { prefix b; } augment /b:status/b:output { anydata extra { config false; } } }`,
    );
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter(
        (item) => item.code === "invalid-augment-child",
      ),
    ).toHaveLength(1);
  });
});

describe("compiler coverage: deviation targeting operation parameters", () => {
  it("applies a deviation to an RPC input parameter node", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; rpc reset { input { leaf force { type string; } } } }`,
    );
    const deviations = parseYang(
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:reset/b:input/b:force { deviate replace { type uint8; } } }`,
    );
    const moduleSet = await resolveModuleSet([base, deviations], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const force = schema.operations.find(
      (operation) => operation.name === "reset",
    )?.input[0];
    expect(force).toMatchObject({ resolvedType: "uint8" });
    expect(schema.diagnostics).toEqual([]);
  });
});

describe("compiler coverage: identity arms", () => {
  it("reports an identity base that does not resolve", async () => {
    const schema = await compile(
      `module bad-base { yang-version 1.1; namespace "urn:bad-base"; prefix b; identity i { base nonexistent; } }`,
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "unresolved-identity"),
    ).toHaveLength(1);
  });

  it("skips an identity gated by a disabled feature", async () => {
    const schema = await compile(
      `module gated-id { yang-version 1.1; namespace "urn:gated-id"; prefix g; feature advanced; identity i { if-feature advanced; } }`,
      { enabledFeatures: new Set() },
    );
    expect(schema.identities).toEqual([]);
  });

  it("returns false for malformed identity references", async () => {
    const schema = await compile(
      `module refs { yang-version 1.1; namespace "urn:refs"; prefix r; identity root; identity child { base r:root; } }`,
    );
    expect(isIdentityDerivedFrom(schema, "no-colon", "refs:root")).toBe(false);
    expect(isIdentityDerivedFrom(schema, "missing:child", "refs:root")).toBe(
      false,
    );
  });
});

describe("compiler coverage: enabled-feature skip and action/notification augments", () => {
  it("skips a data-node augment gated by a disabled feature", async () => {
    const schema = await compile(
      `module gated-augment { yang-version 1.1; namespace "urn:gated-augment"; prefix g; feature advanced; container system { leaf name { type string; } } augment /g:system { if-feature advanced; leaf gated { type string; } } }`,
      { enabledFeatures: new Set() },
    );
    expect(
      findNode(schema.roots, "system")?.children.map((node) => node.name),
    ).toEqual(["name"]);
  });

  it("compiles an action added by a data-node augment", async () => {
    const schema = await compile(
      `module action-augment { yang-version 1.1; namespace "urn:action-augment"; prefix a; container system { leaf name { type string; } } augment /a:system { action reset { output { leaf done { type boolean; } } } } }`,
    );
    const action = schema.operations.find(
      (operation) => operation.name === "reset",
    );
    expect(action).toMatchObject({ kind: "action", path: "/system/reset" });
  });

  it("compiles a notification added by a data-node augment", async () => {
    const schema = await compile(
      `module notification-augment { yang-version 1.1; namespace "urn:notification-augment"; prefix n; container system { leaf name { type string; } } augment /n:system { notification changed { leaf id { type string; } } } }`,
    );
    const notification = schema.operations.find(
      (operation) => operation.name === "changed",
    );
    expect(notification).toMatchObject({
      kind: "notification",
      path: "/system/changed",
    });
  });
});

describe("compiler coverage: deviation and identity arms", () => {
  it("applies a deviation to a notification data node", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; notification alarm { leaf severity { type string; } } }`,
    );
    const deviations = parseYang(
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:alarm/b:severity { deviate replace { type uint8; } } }`,
    );
    const moduleSet = await resolveModuleSet([base, deviations], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const severity = schema.operations.find(
      (operation) => operation.kind === "notification",
    )?.data[0];
    expect(severity).toMatchObject({ resolvedType: "uint8" });
    expect(schema.diagnostics).toEqual([]);
  });

  it("reports a deviation whose replacement type cannot be resolved", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf value { type string; } }`,
    );
    const deviations = parseYang(
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:value { deviate replace { type nonexistent; } } }`,
    );
    const moduleSet = await resolveModuleSet([base, deviations], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter((item) => item.code === "invalid-deviation"),
    ).toHaveLength(1);
  });

  it("reports an identity base that resolves but is not defined in the closure", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; }`,
    );
    const consumer = parseYang(
      `module consumer { yang-version 1.1; namespace "urn:consumer"; prefix c; import base { prefix b; } identity i { base b:missing; } }`,
    );
    const moduleSet = await resolveModuleSet([consumer], {
      async loadModule(name) {
        return name === "base" ? base : undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter((item) => item.code === "unresolved-identity"),
    ).toHaveLength(1);
  });

  it("compiles an identity without a namespace into an empty namespace", async () => {
    const schema = await compile(
      `module no-ns { yang-version 1.1; prefix n; identity i; }`,
    );
    expect(schema.identities[0]?.namespace).toBe("");
  });

  it("skips already-visited bases in transitive derivation", async () => {
    const source = `module diamond { yang-version 1.1; namespace "urn:diamond"; prefix d; identity root; identity a { base d:root; } identity b { base d:root; } identity c { base d:a; base d:b; } identity target { base d:c; } }`;
    const schema = await compile(source);
    // target -> c -> {a, b} -> root; the root is reached twice and must be skipped.
    expect(
      isIdentityDerivedFrom(schema, "diamond:target", "diamond:root"),
    ).toBe(true);
  });
});

describe("compiler coverage: operation augment when/if-feature arms", () => {
  it("carries when and if-feature from an operation augment onto the additions", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; rpc status { output { leaf state { type string; } } } }`,
    );
    const extension = parseYang(
      `module extension { yang-version 1.1; namespace "urn:extension"; prefix e; feature adv; import base { prefix b; } augment /b:status/b:output { when "../state = 'ready'"; if-feature adv; leaf detail { type string; } } }`,
    );
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet, {
      enabledFeatures: new Set(["extension:adv"]),
    });
    const detail = schema.operations
      .find((operation) => operation.name === "status")
      ?.output.find((node) => node.name === "detail");
    expect(detail?.whenConstraints).toHaveLength(1);
    expect(detail?.ifFeatures).toEqual(["adv"]);
  });
});
