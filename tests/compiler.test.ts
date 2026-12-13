import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { isIdentityDerivedFrom } from "../src/internal.js";
import { findNode } from "./dom.js";
import type { YangModule } from "../src/index.js";

function fixture(path: string): YangModule {
  return parseYang(
    readFileSync(
      fileURLToPath(new URL(`./fixtures/yang/${path}`, import.meta.url)),
      "utf8",
    ),
  );
}

describe("semantic compilation foundation", () => {
  it("materializes implicit cases in choices and choice augments", async () => {
    const base = parseYang(`module base {
      yang-version 1.1;
      namespace "urn:base"; prefix b;
      container settings {
        choice transport {
          leaf tcp { type uint16; }
          container udp { leaf port { type uint16; } }
          case local { leaf unix { type string; } }
        }
      }
    }`);
    const extension = parseYang(`module extension {
      yang-version 1.1;
      namespace "urn:extension"; prefix e; import base { prefix b; }
      augment /b:settings/b:transport { leaf quic { type boolean; } }
    }`);
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const choice = findNode(schema.roots, "transport");
    expect(choice?.children.map((node) => [node.kind, node.name])).toEqual([
      ["case", "tcp"],
      ["case", "udp"],
      ["case", "local"],
      ["case", "quic"],
    ]);
    expect(choice?.children[0]).toMatchObject({
      path: "/settings/transport/tcp",
      children: [
        { kind: "leaf", name: "tcp", path: "/settings/transport/tcp/tcp" },
      ],
    });
    expect(choice?.children[1]?.children[0]).toMatchObject({
      kind: "container",
      name: "udp",
      children: [{ name: "port" }],
    });
    expect(schema.diagnostics).toEqual([]);
  });

  it("compiles RPC and notification declarations from included submodules", async () => {
    const module = parseYang(
      `module operations { yang-version 1.1; namespace "urn:operations"; prefix o; include operations-extra; }`,
    );
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule(name) {
        return name === "operations-extra"
          ? `submodule operations-extra {
          yang-version 1.1;
          belongs-to operations { prefix o; }
          rpc reset { input { leaf mode { type string; } } output { leaf done { type boolean; } } }
          notification changed { leaf id { type string; } }
        }`
          : undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.operations.map((operation) => [operation.kind, operation.name]),
    ).toEqual([
      ["rpc", "reset"],
      ["notification", "changed"],
    ]);
    expect(schema.operations[0]?.input[0]).toMatchObject({
      path: "/reset/input/mode",
      module: "operations",
    });
    expect(schema.diagnostics).toEqual([]);
  });

  it("applies top-level augments declared in included submodules", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; container system; }`,
    );
    const extension = parseYang(`module extension {
      yang-version 1.1;
      namespace "urn:extension"; prefix e; include extension-extra; container local;
    }`);
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule(name) {
        return name === "extension-extra"
          ? `submodule extension-extra {
          yang-version 1.1;
          belongs-to extension { prefix e; }
          import base { prefix b; }
          augment /b:system { leaf enabled { type boolean; } }
          augment /e:local { leaf local-value { type string; } }
        }`
          : undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(findNode(schema.roots, "system")?.children).toMatchObject([
      { kind: "leaf", name: "enabled", module: "extension" },
    ]);
    expect(findNode(schema.roots, "local")?.children).toMatchObject([
      { kind: "leaf", name: "local-value" },
    ]);
    expect(schema.diagnostics).toEqual([]);
  });

  it("resolves typedefs, groupings and features declared in included submodules", async () => {
    const module = parseYang(`module shared {
      yang-version 1.1;
      namespace "urn:shared"; prefix s; include shared-extra;
      container settings { uses record; }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule(name) {
        return name === "shared-extra"
          ? `submodule shared-extra {
          yang-version 1.1;
          belongs-to shared { prefix s; }
          feature advanced;
          typedef record-id { type uint16; }
          grouping record { leaf id { type record-id; if-feature advanced; } }
        }`
          : undefined;
      },
    });
    const withoutFeature = compileYangModules(moduleSet, {
      enabledFeatures: new Set(),
    });
    const withFeature = compileYangModules(moduleSet, {
      enabledFeatures: new Set(["shared:advanced"]),
    });
    expect(findNode(withoutFeature.roots, "settings")?.children).toEqual([]);
    expect(findNode(withFeature.roots, "id")).toMatchObject({
      kind: "leaf",
      resolvedType: "uint16",
      module: "shared",
    });
    expect(withFeature.diagnostics).toEqual([]);
  });

  it("keeps if-feature enum values available when no feature set is provided", async () => {
    const module = parseYang(`module gated {
      yang-version 1.1;
      namespace "urn:gated"; prefix g;
      feature advanced;
      container conf {
        leaf mode {
          type enumeration {
            enum manual;
            enum turbo { if-feature advanced; }
          }
        }
      }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const unrestricted = compileYangModules(moduleSet);
    expect(
      unrestricted.roots[0]?.children[0]?.featureDisabledValues,
      "no option means every feature available; turbo must not be disabled",
    ).toBeUndefined();
    const withheld = compileYangModules(moduleSet, {
      enabledFeatures: new Set(),
    });
    expect(withheld.roots[0]?.children[0]?.featureDisabledValues).toEqual([
      "turbo",
    ]);
    const granted = compileYangModules(moduleSet, {
      enabledFeatures: new Set(["gated:advanced"]),
    });
    expect(
      granted.roots[0]?.children[0]?.featureDisabledValues,
    ).toBeUndefined();
  });

  it("compiles nested actions from data nodes, groupings and augments with schema paths", async () => {
    const base = parseYang(`module base {
      yang-version 1.1;
      namespace "urn:base"; prefix b;
      grouping port-operations { container diagnostics { action reset { input { leaf force { type boolean; } } } } }
      container system {
        list port { key "name"; leaf name { type string; } uses port-operations; }
      }
      rpc status { output { leaf state { type string; } } }
    }`);
    const extension = parseYang(`module extension {
      yang-version 1.1;
      namespace "urn:extension"; prefix e; import base { prefix b; }
      augment /b:system/b:port { action synchronize { output { leaf result { type string; } } } }
      augment /b:system/b:port/b:diagnostics/b:reset/input { leaf timeout { type uint16; } }
      augment /b:status/input { leaf detail { type string; } }
    }`);
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.operations.filter((operation) => operation.kind === "action"),
    ).toMatchObject([
      {
        name: "reset",
        module: "base",
        path: "/system/port/diagnostics/reset",
        input: [
          { path: "/system/port/diagnostics/reset/input/force" },
          { path: "/system/port/diagnostics/reset/input/timeout" },
        ],
      },
      {
        name: "synchronize",
        module: "extension",
        path: "/system/port/synchronize",
        output: [{ path: "/system/port/synchronize/output/result" }],
      },
    ]);
    expect(
      schema.operations.find((operation) => operation.name === "status")?.input,
    ).toMatchObject([
      {
        kind: "leaf",
        name: "detail",
        path: "/status/input/detail",
        module: "extension",
      },
    ]);
    expect(schema.diagnostics).toEqual([]);
  });

  it("compiles notification payloads and applies notification augments", async () => {
    const base =
      parseYang(`module base { yang-version 1.1; namespace "urn:base"; prefix b;
      notification alarm { leaf severity { type string; } }
    }`);
    const extension =
      parseYang(`module extension { yang-version 1.1; namespace "urn:extension"; prefix e;
      import base { prefix b; }
      augment /b:alarm { leaf source { type string; } }
    }`);
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const alarm = schema.operations.find(
      (operation) => operation.kind === "notification",
    );
    expect(alarm?.data).toMatchObject([
      {
        kind: "leaf",
        name: "severity",
        path: "/alarm/severity",
        config: false,
        module: "base",
      },
      {
        kind: "leaf",
        name: "source",
        path: "/alarm/source",
        config: false,
        module: "extension",
      },
    ]);
    expect(schema.diagnostics).toEqual([]);
  });

  it("diagnoses illegal augment targets and child statement kinds", async () => {
    const base =
      parseYang(`module base { yang-version 1.1; namespace "urn:base"; prefix b;
      container system { leaf name { type string; } choice mode { leaf auto { type empty; } } }
    }`);
    const extension =
      parseYang(`module extension { yang-version 1.1; namespace "urn:extension"; prefix e; import base { prefix b; }
      augment /b:system/b:name { leaf detail { type string; } }
      augment /b:system/b:mode { action invalid { input { leaf value { type string; } } } }
    }`);
    const moduleSet = await resolveModuleSet([base, extension], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(schema.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "invalid-augment-target",
    );
    expect(schema.diagnostics.map((diagnostic) => diagnostic.code)).toContain(
      "invalid-augment-child",
    );
    expect(
      schema.operations.some((operation) => operation.name === "invalid"),
    ).toBe(false);
  });

  it("reports missing required and repeated singleton YANG type statements", async () => {
    const module =
      parseYang(`module malformed { yang-version 1.1; namespace "urn:malformed"; prefix m;
      leaf missing-type;
      leaf duplicate-type { type string; type uint8; }
      leaf decimal { type decimal64; }
      leaf reference { type leafref; }
      leaf choices { type enumeration; }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const cardinality = schema.diagnostics.filter(
      (diagnostic) => diagnostic.code === "invalid-statement-cardinality",
    );
    expect(cardinality).toHaveLength(5);
    expect(cardinality.map((diagnostic) => diagnostic.message)).toEqual(
      expect.arrayContaining([
        "Statement 'type' is required under 'leaf'",
        "Statement 'type' may appear at most once under 'leaf'",
        "Statement 'fraction-digits' is required for type 'decimal64'",
        "Statement 'path' is required for type 'leafref'",
        "Statement 'enum' is required for type 'enumeration'",
      ]),
    );
  });

  it("requires yang-version in modules and submodules and singletons augment status", async () => {
    const module = parseYang(
      `module no-version { namespace "urn:no-version"; prefix n; container c { leaf l { type string; } } }`,
    );
    const submodule = parseYang(
      `submodule no-version { belongs-to parent { prefix p; } container c { leaf l { type string; } } }`,
    );
    const parent = parseYang(
      `module parent { yang-version 1.1; namespace "urn:parent"; prefix p; include no-version; container c { leaf l { type string; } } }`,
    );
    const augment =
      parseYang(`module augment-status { yang-version 1.1; namespace "urn:augment-status"; prefix a; import base { prefix b; }
      augment /b:system { status current; status obsolete; leaf extra { type string; } }
    }`);
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; container system { leaf name { type string; } } }`,
    );
    const moduleSet = await resolveModuleSet([module, augment, base, parent], {
      async loadModule(name) {
        if (name === "parent") {
          return parent;
        }
        if (name === "base") {
          return base;
        }
        return undefined;
      },
      async loadSubmodule(name) {
        if (name === "no-version") {
          return submodule;
        }
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const cardinality = schema.diagnostics.filter(
      (diagnostic) => diagnostic.code === "invalid-statement-cardinality",
    );
    expect(cardinality.map((diagnostic) => diagnostic.message)).toEqual(
      expect.arrayContaining([
        "Statement 'yang-version' is required under 'module'",
        "Statement 'yang-version' is required under 'submodule'",
        "Statement 'status' may appear at most once under 'augment'",
      ]),
    );
  });

  it("singletons anydata and anyxml status/config/mandatory/description/reference", async () => {
    const module = parseYang(`module anydata-singletons {
      yang-version 1.1;
      namespace "urn:anydata-singletons"; prefix a;
      container c {
        anydata a1 {
          config true; config false;
          mandatory true; mandatory false;
          status current; status obsolete;
          description "one"; description "two";
          reference "one"; reference "two";
        }
        anyxml a2 {
          config true; config false;
          mandatory true; mandatory false;
          status current; status obsolete;
          description "one"; description "two";
          reference "one"; reference "two";
        }
      }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const cardinality = schema.diagnostics.filter(
      (diagnostic) => diagnostic.code === "invalid-statement-cardinality",
    );
    const messages = cardinality.map((diagnostic) => diagnostic.message);
    for (const keyword of [
      "config",
      "mandatory",
      "status",
      "description",
      "reference",
    ]) {
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'anydata'`,
      );
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'anyxml'`,
      );
    }
  });

  it("singletons grouping/feature/identity/extension/deviation/uses/refine/when", async () => {
    const module = parseYang(`module singletons {
      yang-version 1.1;
      namespace "urn:singletons"; prefix s;
      grouping g {
        status current; status obsolete;
        description "one"; description "two";
        reference "one"; reference "two";
        leaf l { type string; }
      }
      feature f {
        status current; status obsolete;
        description "one"; description "two";
        reference "one"; reference "two";
      }
      identity i {
        status current; status obsolete;
        description "one"; description "two";
        reference "one"; reference "two";
      }
      extension e {
        argument a; argument b;
        status current; status obsolete;
        description "one"; description "two";
        reference "one"; reference "two";
      }
      deviation /s:g {
        description "one"; description "two";
        reference "one"; reference "two";
        deviate not-supported;
      }
      container c {
        leaf w {
          type string;
          when ". != ''" {
            description "one"; description "two";
            reference "one"; reference "two";
          }
        }
        uses g {
          when ". != ''"; when ". != 'x'";
          status current; status obsolete;
          description "one"; description "two";
          reference "one"; reference "two";
          refine /s:g/s:l {
            presence true; presence false;
            config true; config false;
            mandatory true; mandatory false;
            min-elements 1; min-elements 2;
            max-elements 5; max-elements 6;
            description "one"; description "two";
            reference "one"; reference "two";
          }
        }
      }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const cardinality = schema.diagnostics.filter(
      (diagnostic) => diagnostic.code === "invalid-statement-cardinality",
    );
    const messages = cardinality.map((diagnostic) => diagnostic.message);
    for (const keyword of ["status", "description", "reference"]) {
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'grouping'`,
      );
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'feature'`,
      );
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'identity'`,
      );
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'extension'`,
      );
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'uses'`,
      );
    }
    // deviation allows only description/reference (no status).
    for (const keyword of ["description", "reference"]) {
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'deviation'`,
      );
    }
    expect(messages).toContain(
      "Statement 'argument' may appear at most once under 'extension'",
    );
    expect(messages).toContain(
      "Statement 'when' may appear at most once under 'uses'",
    );
    expect(messages).toContain(
      "Statement 'description' may appear at most once under 'when'",
    );
    expect(messages).toContain(
      "Statement 'reference' may appear at most once under 'when'",
    );
    for (const keyword of [
      "presence",
      "config",
      "mandatory",
      "min-elements",
      "max-elements",
      "description",
      "reference",
    ]) {
      expect(messages).toContain(
        `Statement '${keyword}' may appear at most once under 'refine'`,
      );
    }
  });

  it("validates list keys against effective children introduced by uses", async () => {
    const module = parseYang(`module keyed {
      yang-version 1.1;
      namespace "urn:keyed"; prefix k;
      grouping record-key { leaf id { type string; } }
      container root {
        list records { key "id"; uses record-key; leaf value { type string; } }
        list invalid { key "id"; leaf id { type string; config false; } }
      }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter(
        (diagnostic) => diagnostic.code === "invalid-key",
      ),
    ).toHaveLength(1);
    expect(
      schema.diagnostics.find((diagnostic) => diagnostic.code === "invalid-key")
        ?.message,
    ).toContain("same config value");
  });

  it("compiles oven data and RPC schema nodes with source-linked type statements", () => {
    const module = fixture("sysrepo/oven.yang");
    return resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    }).then((moduleSet) => {
      const schema = compileYangModules(moduleSet);
      const temp = findNode(schema.roots, "temperature");
      expect(temp).toMatchObject({
        kind: "leaf",
        module: "oven",
        config: true,
        type: { argument: "oven-temperature" },
        resolvedType: "uint8",
        typedefChain: [{ argument: "oven-temperature" }],
      });
      expect(schema.operations.map((item) => item.name)).toEqual([
        "insert-food",
        "remove-food",
        "oven-ready",
      ]);
      expect(schema.operations[2]?.kind).toBe("notification");
      expect(schema.operations[0]?.input[0]).toMatchObject({
        name: "time",
        kind: "leaf",
        module: "oven",
      });
      expect(schema.diagnostics).toEqual([]);
    });
  });

  it("resolves groupings and applies RFC 8344 and interface extension augments", async () => {
    const names = [
      "standard/ietf/RFC/ietf-interfaces@2018-02-20.yang",
      "standard/ietf/RFC/ietf-ip@2018-02-22.yang",
      "standard/ietf/RFC/ietf-inet-types@2013-07-15.yang",
      "standard/ietf/RFC/ietf-yang-types@2013-07-15.yang",
      "standard/ietf/draft/ietf-if-extensions@2025-08-07.yang",
      "standard/ietf/draft/ietf-if-ethernet-like@2025-08-07.yang",
      "standard/iana/iana-if-type@2023-01-26.yang",
    ];
    const roots = names.map(fixture);
    const byName = new Map(roots.map((module) => [module.argument, module]));
    const moduleSet = await resolveModuleSet(roots, {
      async loadModule(name) {
        return byName.get(name);
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(schema.diagnostics).toEqual([]);
    const interfaceList = findNode(schema.roots, "interface");
    expect(interfaceList?.kind).toBe("list");
    expect(interfaceList?.children.map((node) => node.name)).toContain("ipv4");
    expect(interfaceList?.children.map((node) => node.name)).toContain(
      "ethernet-like",
    );
    const statistics = findNode(interfaceList?.children ?? [], "statistics");
    expect(
      statistics?.children.some((node) => node.name === "in-pkts-64-octets"),
    ).toBe(true);
  });

  it("filters if-feature expressions when the caller supplies enabled features", async () => {
    const interfaces = fixture(
      "standard/ietf/RFC/ietf-interfaces@2018-02-20.yang",
    );
    const types = fixture("standard/ietf/RFC/ietf-yang-types@2013-07-15.yang");
    const moduleSet = await resolveModuleSet([interfaces, types], {
      async loadModule(name) {
        return name === "ietf-yang-types" ? types : undefined;
      },
    });
    const disabled = compileYangModules(moduleSet, {
      enabledFeatures: new Set(),
    });
    const enabled = compileYangModules(moduleSet, {
      enabledFeatures: new Set(["ietf-interfaces:if-mib"]),
    });
    expect(findNode(disabled.roots, "admin-status")).toBeUndefined();
    expect(findNode(enabled.roots, "admin-status")).toMatchObject({
      featureRequirements: [
        { module: "ietf-interfaces", expression: "if-mib" },
      ],
    });
    expect(disabled.diagnostics).toEqual([]);
    expect(enabled.diagnostics).toEqual([]);
  });

  it("applies RFC 7950 deviations to nodes and properties", async () => {
    const base = parseYang(`module base {
      yang-version 1.1;
      namespace "urn:base"; prefix b;
      container system {
        leaf daylight { type string; }
        leaf count { type uint8; default "1"; }
        leaf note { type string; must ". != ''"; }
        list users { key "name"; leaf name { type string; } }
      }
    }`);
    const deviations = parseYang(`module device-deviations {
      yang-version 1.1;
      namespace "urn:device"; prefix d;
      import base { prefix b; }
      deviation /b:system/b:daylight { deviate not-supported; }
      deviation /b:system/b:count { deviate replace { type uint16; default "2"; } }
      deviation /b:system/b:note { deviate delete { must ". != ''"; } }
      deviation /b:system/b:users { deviate add { max-elements 10; must "count(.) <= 10"; } }
    }`);
    const moduleSet = await resolveModuleSet([base, deviations], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const system = findNode(schema.roots, "system");
    expect(findNode(system?.children ?? [], "daylight")).toBeUndefined();
    expect(findNode(system?.children ?? [], "count")).toMatchObject({
      resolvedType: "uint16",
      properties: { default: [{ argument: "2" }] },
      deviations: [{ keyword: "deviation", argument: "/b:system/b:count" }],
    });
    expect(findNode(system?.children ?? [], "note")?.must).toEqual([]);
    expect(findNode(system?.children ?? [], "users")?.properties).toMatchObject(
      {
        "max-elements": [{ argument: "10" }],
        must: [{ argument: "count(.) <= 10" }],
      },
    );
    expect(schema.diagnostics).toEqual([]);
  });

  it("diagnoses unresolved deviation targets and invalid property operations", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf value { type string; } }`,
    );
    const deviations = parseYang(`module bad-deviations {
      yang-version 1.1;
      namespace "urn:bad"; prefix d; import base { prefix b; }
      deviation /b:missing { deviate not-supported; }
      deviation /b:value { deviate replace { units "widgets"; } deviate delete { default "x"; } }
    }`);
    const moduleSet = await resolveModuleSet([base, deviations], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(schema.diagnostics.map((item) => item.code)).toContain(
      "unresolved-deviation",
    );
    expect(
      schema.diagnostics.filter((item) => item.code === "invalid-deviation"),
    ).toHaveLength(2);
  });

  it("applies uses refinements and binds imported grouping nodes to the use-site module", async () => {
    const library = parseYang(`module library {
      yang-version 1.1;
      namespace "urn:library"; prefix l;
      typedef port-number { type uint16; }
      grouping endpoint {
        leaf port { type port-number; }
        container metadata { leaf tag { type string; } }
      }
    }`);
    const application = parseYang(`module application {
      yang-version 1.1;
      namespace "urn:application"; prefix a;
      import library { prefix l; }
      container service {
        uses l:endpoint {
          refine port { default 443; description "TLS listener port"; }
          refine metadata { presence "metadata is explicitly configured"; }
        }
      }
    }`);
    const moduleSet = await resolveModuleSet([application], {
      async loadModule() {
        return library;
      },
    });
    const schema = compileYangModules(moduleSet);
    const service = findNode(schema.roots, "service");
    expect(findNode(service?.children ?? [], "port")).toMatchObject({
      module: "application",
      namespace: "urn:application",
      resolvedType: "uint16",
      typedefChain: [{ argument: "port-number" }],
      properties: {
        default: [{ argument: "443" }],
        description: [{ argument: "TLS listener port" }],
      },
    });
    expect(
      findNode(service?.children ?? [], "metadata")?.properties.presence?.[0]
        ?.argument,
    ).toBe("metadata is explicitly configured");
    expect(schema.diagnostics).toEqual([]);
  });

  it("resolves transitive identity inheritance and detects identity cycles", async () => {
    const base = parseYang(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; identity root; }`,
    );
    const middle = parseYang(
      `module middle { yang-version 1.1; namespace "urn:middle"; prefix m; import base { prefix b; } identity child { base b:root; } }`,
    );
    const leaf = parseYang(
      `module leaf { yang-version 1.1; namespace "urn:leaf"; prefix l; import middle { prefix m; } identity ethernet { base m:child; } }`,
    );
    const moduleByName = new Map(
      [base, middle].map((module) => [module.argument, module]),
    );
    const moduleSet = await resolveModuleSet([leaf], {
      async loadModule(name) {
        return moduleByName.get(name);
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(isIdentityDerivedFrom(schema, "leaf:ethernet", "base:root")).toBe(
      true,
    );
    expect(isIdentityDerivedFrom(schema, "middle:child", "base:root")).toBe(
      true,
    );
    expect(isIdentityDerivedFrom(schema, "base:root", "base:root")).toBe(false);
    expect(schema.diagnostics).toEqual([]);

    const cycleA = parseYang(
      `module a { yang-version 1.1; namespace "urn:a"; prefix a; import b { prefix b; } identity one { base b:two; } }`,
    );
    const cycleB = parseYang(
      `module b { yang-version 1.1; namespace "urn:b"; prefix b; import a { prefix a; } identity two { base a:one; } }`,
    );
    const cycleSet = await resolveModuleSet([cycleA], {
      async loadModule(name) {
        return name === "b" ? cycleB : undefined;
      },
    });
    expect(
      compileYangModules(cycleSet).diagnostics.map((item) => item.code),
    ).toContain("identity-cycle");
  });

  it("resolves interface and IANA identities from the requested fixture modules", async () => {
    const roots = [
      fixture("standard/ietf/RFC/ietf-interfaces@2018-02-20.yang"),
      fixture("standard/ietf/RFC/ietf-yang-types@2013-07-15.yang"),
      fixture("standard/iana/iana-if-type@2023-01-26.yang"),
    ];
    const byName = new Map(roots.map((module) => [module.argument, module]));
    const moduleSet = await resolveModuleSet(roots, {
      async loadModule(name) {
        return byName.get(name);
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      isIdentityDerivedFrom(
        schema,
        "iana-if-type:ethernetCsmacd",
        "ietf-interfaces:interface-type",
      ),
    ).toBe(true);
    expect(schema.diagnostics).toEqual([]);
  });

  it("rejects type restrictions that do not match their underlying built-in type", async () => {
    const module = parseYang(`module restrictions {
      yang-version 1.1;
      namespace "urn:restrictions"; prefix r;
      typedef port-number { type uint16 { range "0..65535"; } }
      typedef password { type string { length "1..64"; pattern "[^ ]+"; } }
      container legal {
        leaf port { type port-number { range "1..10"; } }
        leaf secret { type password { length "8..64"; } }
        leaf target { type leafref { path "../port"; require-instance true; } }
        leaf reference { type instance-identifier { require-instance false; } }
      }
      container illegal {
        leaf limited-port { type port-number { length "1..10"; } }
        leaf counted-string { type password { range "1..5"; } }
        leaf referenced-port { type uint16 { path "/illegal/counted-string"; } }
        leaf prefix { type string { fraction-digits 2; } }
      }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics
        .map((item) => [item.code, item.source.keyword])
        .filter(([code]) => code === "invalid-type-restriction"),
    ).toEqual([
      ["invalid-type-restriction", "length"],
      ["invalid-type-restriction", "range"],
      ["invalid-type-restriction", "path"],
      ["invalid-type-restriction", "fraction-digits"],
    ]);
  });

  it("accepts repeatable revision and linkage statements without cardinality diagnostics", async () => {
    // RFC 7950 grammar (§14): `revision-stmts = *revision-stmt` and
    // `linkage-stmts = *import-stmt *include-stmt` — both repeatable.
    const module = parseYang(`module revisioned {
      yang-version 1.1;
      namespace "urn:revisioned"; prefix r;
      revision 2024-01-01 { description "first"; }
      revision 2025-06-15 { description "second"; }
      import other { prefix o; }
      import another { prefix a; }
      container offered { leaf id { type string; } }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    expect(
      schema.diagnostics.filter(
        (diagnostic) => diagnostic.code === "invalid-statement-cardinality",
      ),
    ).toEqual([]);
    // Both revisions stay in the AST (only the first is read by the compiler).
    const revisions = module.children.filter(
      (child) => child.keyword === "revision",
    );
    expect(revisions.map((child) => child.argument)).toEqual([
      "2024-01-01",
      "2025-06-15",
    ]);
  });
});

describe("pending-pattern diagnostics (Stage 9 R6)", () => {
  it("reports a pending-pattern diagnostic for patterns that stay pending", async () => {
    const module = parseYang(`module pending {
      yang-version 1.1;
      namespace "urn:pending"; prefix p;
      typedef bad { type string { pattern "(?=a)"; } }
      typedef good { type string { pattern "[a-z]+"; } }
    }`);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(moduleSet);
    const pendingPatterns = schema.diagnostics.filter(
      (item) => item.code === "pending-pattern",
    );
    expect(pendingPatterns).toHaveLength(1);
    expect(pendingPatterns[0]!.source.keyword).toBe("pattern");
    expect(pendingPatterns[0]!.source.argument).toBe("(?=a)");
  });
});

describe("compiler coverage: deviation defensive arms", () => {
  async function compileTwo(base: string, deviations: string) {
    const moduleSet = await resolveModuleSet(
      [parseYang(base), parseYang(deviations)],
      {
        async loadModule() {
          return undefined;
        },
      },
    );
    return compileYangModules(moduleSet);
  }

  it("deviates a parameter node behind data-node ancestors (action input)", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; container cont { action act { input { leaf param { type string; mandatory false; } } output { } } } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:cont/b:act/b:input/b:param { deviate replace { mandatory true; } } }`,
    );
    expect(schema.diagnostics).toEqual([]);
    const act = schema.operations?.find(
      (operation) => operation.name === "act",
    );
    const param = act?.input.find((node) => node.name === "param");
    expect(param?.properties.mandatory?.[0]?.argument).toBe("true");
  });

  it("deviates a parameter node inside a notification", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; notification note { leaf param { type string; mandatory false; } } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:note/b:param { deviate replace { mandatory true; } } }`,
    );
    expect(schema.diagnostics).toEqual([]);
    const note = schema.operations?.find(
      (operation) => operation.name === "note",
    );
    const param = note?.data.find((node) => node.name === "param");
    expect(param?.properties.mandatory?.[0]?.argument).toBe("true");
  });

  it("reports a deviation targeting the notification itself as unresolved", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; notification note { leaf param { type string; } } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:note { deviate not-supported; } }`,
    );
    expect(
      schema.diagnostics.some(
        (diagnostic) => diagnostic.code === "unresolved-deviation",
      ),
    ).toBe(true);
  });

  it("reports a deviation whose first parameter segment is not input/output as unresolved", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; container cont { action act { input { leaf param { type string; } } output { } } } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:cont/b:act/b:param { deviate not-supported; } }`,
    );
    expect(
      schema.diagnostics.some(
        (diagnostic) => diagnostic.code === "unresolved-deviation",
      ),
    ).toBe(true);
  });

  it("reports a non-deviable property as invalid", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf value { type string; } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:value { deviate replace { description "x"; } } }`,
    );
    expect(
      schema.diagnostics.some((diagnostic) =>
        diagnostic.message.includes(
          "Property 'description' cannot be changed by a deviation",
        ),
      ),
    ).toBe(true);
  });

  it("reports adding a non-repeatable property that already exists", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf value { type string; units "a"; } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:value { deviate add { units "b"; } } }`,
    );
    expect(
      schema.diagnostics.some((diagnostic) =>
        diagnostic.message.includes(
          "Cannot add 'units': the property already exists",
        ),
      ),
    ).toBe(true);
  });

  it("reports an unknown deviate operation", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf value { type string; } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:value { deviate frobnicate { } } }`,
    );
    expect(
      schema.diagnostics.some((diagnostic) =>
        diagnostic.message.includes("Unknown deviate operation 'frobnicate'"),
      ),
    ).toBe(true);
  });

  it("reports replacing a property that does not exist", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf value { type string; } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:value { deviate replace { mandatory true; } } }`,
    );
    expect(
      schema.diagnostics.some((diagnostic) =>
        diagnostic.message.includes(
          "Cannot replace 'mandatory': the property does not exist",
        ),
      ),
    ).toBe(true);
  });

  it("reports a deviation path with an unbound prefix as unresolved", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; container system { leaf daylight { type string; } } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /ghost:system/b:daylight { deviate not-supported; } }`,
    );
    expect(
      schema.diagnostics.some(
        (diagnostic) => diagnostic.code === "unresolved-deviation",
      ),
    ).toBe(true);
  });

  it("reports adding a default to a non-leaf-list node that already has one", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf value { type string; default "1"; } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:value { deviate add { default "2"; } } }`,
    );
    expect(
      schema.diagnostics.some((diagnostic) =>
        diagnostic.message.includes(
          "Cannot add 'default': the property already exists",
        ),
      ),
    ).toBe(true);
  });

  it("reports an unresolvable replacement type", async () => {
    const schema = await compileTwo(
      `module base { yang-version 1.1; namespace "urn:base"; prefix b; leaf count { type uint8; } }`,
      `module dev { yang-version 1.1; namespace "urn:dev"; prefix d; import base { prefix b; } deviation /b:count { deviate replace { type ghost-type; } } }`,
    );
    expect(
      schema.diagnostics.some((diagnostic) =>
        diagnostic.message.includes(
          "Replacement type 'ghost-type' could not be resolved",
        ),
      ),
    ).toBe(true);
  });
});
