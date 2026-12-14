import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { findNode } from "./dom.js";

async function compile(source: string) {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet);
}

describe("schema-mount (RFC 8528)", () => {
  it("records the mount-point extension on a container", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "root";
        leaf name { type string; }
      }
    }`);
    const root = findNode(schema.roots, "root");
    expect(root?.mountPoint?.argument).toBe("root");
    expect(schema.diagnostics).toEqual([]);
  });

  it("records the mount-point extension on a list", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      list root {
        key "name";
        mount-point "root";
        leaf name { type string; }
      }
    }`);
    const root = findNode(schema.roots, "root");
    expect(root?.mountPoint?.argument).toBe("root");
    expect(schema.diagnostics).toEqual([]);
  });

  it("diagnoses a mount-point statement under a leaf", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      leaf root {
        type string;
        mount-point "root";
      }
    }`);
    expect(
      schema.diagnostics.filter((d) => d.code === "invalid-schema-mount"),
    ).toHaveLength(1);
  });

  it("diagnoses a mount-point statement appearing twice under one container", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "one";
        mount-point "two";
        leaf name { type string; }
      }
    }`);
    expect(
      schema.diagnostics.filter((d) => d.code === "invalid-schema-mount"),
    ).toHaveLength(1);
  });

  it("diagnoses a mount-point label that is not a YANG identifier", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "not a valid label!";
        leaf name { type string; }
      }
    }`);
    expect(
      schema.diagnostics.filter((d) => d.code === "invalid-schema-mount"),
    ).toHaveLength(1);
  });

  it("diagnoses a mount-point statement without an argument", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point;
        leaf name { type string; }
      }
    }`);
    expect(
      schema.diagnostics.filter((d) => d.code === "invalid-schema-mount"),
    ).toHaveLength(1);
  });

  it("diagnoses a mount-point statement in a YANG version 1 module", async () => {
    const schema = await compile(`module mounted {
      yang-version 1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "root";
        leaf name { type string; }
      }
    }`);
    expect(
      schema.diagnostics.filter((d) => d.code === "invalid-schema-mount")
        .length,
    ).toBeGreaterThanOrEqual(1);
  });
});

describe("schema-mount mount-point index (RFC 8528 §3.3)", () => {
  it("indexes mount points by module:label", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "root";
        leaf name { type string; }
      }
    }`);
    expect(schema.mountPoints["mounted:root"]).toHaveLength(1);
    expect(schema.mountPoints["mounted:root"]![0]!.name).toBe("root");
  });

  it("indexes the same label used multiple times with one entry per node", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      grouping mount {
        container inner {
          mount-point "inner";
          leaf name { type string; }
        }
      }
      container a {
        uses mount;
      }
      container b {
        uses mount;
      }
    }`);
    const entries = schema.mountPoints["mounted:inner"];
    expect(entries).toBeDefined();
    expect(entries!.length).toBeGreaterThanOrEqual(2);
  });

  it("diagnoses a YANG 1 module that reaches a mount-point through uses", async () => {
    const schema = await compile(`module mounted {
      yang-version 1;
      namespace "urn:mounted"; prefix m;
      grouping mount {
        container inner {
          mount-point "inner";
          leaf name { type string; }
        }
      }
      container root {
        uses mount;
      }
    }`);
    expect(
      schema.diagnostics.filter((d) => d.code === "invalid-schema-mount")
        .length,
    ).toBeGreaterThanOrEqual(1);
  });
});

describe("schema-mount void/unavailable mount (RFC 8528 §3.3)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const mountPointSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      mount-point "root";
      leaf name { type string; }
    }
  }`;

  it("reports indeterminate with pending.schema-mount-unavailable when no provider answers", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const result = validateDataTree(schema, instance);
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((issue) => issue.code)).toContain(
      "pending.schema-mount-unavailable",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "schema-mount-void",
    );
  });

  it("reports invalid with schema-mount-void when the provider says the schema is void", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => undefined },
    });
    expect(result.status).toBe("invalid");
    expect(result.issues.map((issue) => issue.code)).toContain(
      "schema-mount-void",
    );
  });

  it("does not report unmatched data when the provider answers with a schema", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "schema-mount-void",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "pending.schema-mount-unavailable",
    );
  });

  it("does not report data defined in the parent schema", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name></root>`,
    );
    const result = validateDataTree(schema, instance);
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "pending.schema-mount-unavailable",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "schema-mount-void",
    );
  });

  it("treats an async provider as unavailable", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: async () => undefined },
    });
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((issue) => issue.code)).toContain(
      "pending.schema-mount-unavailable",
    );
  });
});

describe("schema-mount jail validation (RFC 8528 §4)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const mountPointSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      mount-point "root";
      leaf name { type string; }
    }
  }`;

  it("validates the mounted schema against the mount-point instance element (mandatory leaf)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf required { type string; mandatory true; }
      }
    }`);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).toContain(
      "missing-mandatory",
    );
  });

  it("validates the mounted schema against the mount-point instance element (must constraint)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        must "extra = 'expected'";
      }
    }`);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).toContain("must-unmet");
  });

  it("reports valid when the mounted schema is satisfied", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "missing-mandatory",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "schema-mount-void",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "pending.schema-mount-unavailable",
    );
  });
});

describe("schema-mount jail validation (RFC 8528 §4) — leafref", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const mountPointSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      mount-point "root";
      leaf name { type string; }
    }
  }`;

  it("reports a dangling leafref when the path leaves the jail", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra><ref>b</ref></root>`,
    );
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type leafref { path "/missing"; } }
      }
    }`);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).toContain(
      "leafref-dangling",
    );
  });

  it("resolves a leafref that points inside the jail", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra><ref>b</ref></root>`,
    );
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type leafref { path "../extra"; } }
      }
    }`);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "leafref-dangling",
    );
  });
});

describe("schema-mount config override (RFC 8528 §3.3)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const mountPointSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      mount-point "root";
      leaf name { type string; }
    }
  }`;

  const configFalseMountPointSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      mount-point "root";
      config false;
      leaf name { type string; }
    }
  }`;

  const providerSchemaSource = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      leaf extra { type string; }
      leaf required { type string; mandatory true; }
    }
  }`;

  it("hides the mounted subtree and enforces no mandatory requirement when the mount point is config false", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(configFalseMountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const providerSchema = await compileWithMountPoint(providerSchemaSource);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "missing-mandatory",
    );
  });

  it("hides the mounted subtree and enforces no mandatory requirement when the provider reports config false", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const providerSchema = await compileWithMountPoint(providerSchemaSource);
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: () => ({ schema: providerSchema, config: false }),
      },
    });
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "missing-mandatory",
    );
  });

  it("validates the mounted subtree normally when neither condition applies", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(mountPointSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const providerSchema = await compileWithMountPoint(providerSchemaSource);
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema: providerSchema }) },
    });
    expect(result.issues.map((issue) => issue.code)).toContain(
      "missing-mandatory",
    );
  });
});

describe("schema-mount nested mounts (RFC 8528 §3.4)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const parentSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      mount-point "root";
      leaf name { type string; }
    }
  }`;

  const outerMountedSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      container inner {
        mount-point "inner";
        leaf extra { type string; }
      }
    }
  }`;

  const nestedMountedSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container inner {
      leaf leaf { type string; mandatory true; }
    }
  }`;

  it("recurses into a nested mount point and validates the nested jail", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchema);
    const outer = await compileWithMountPoint(outerMountedSchema);
    const nested = await compileWithMountPoint(nestedMountedSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><inner><leaf>x</leaf></inner></root>`,
    );
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: (mountPoint) =>
          mountPoint.name === "root" ? { schema: outer } : { schema: nested },
      },
    });
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "missing-mandatory",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "schema-mount-void",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "pending.schema-mount-unavailable",
    );
  });

  it("propagates hard issues from the nested jail", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchema);
    const outer = await compileWithMountPoint(outerMountedSchema);
    const nested = await compileWithMountPoint(nestedMountedSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><inner><unknown>x</unknown></inner></root>`,
    );
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: (mountPoint) =>
          mountPoint.name === "root" ? { schema: outer } : { schema: nested },
      },
    });
    expect(result.issues.map((issue) => issue.code)).toContain(
      "missing-mandatory",
    );
  });

  it("stops a nested mount cycle with pending.schema-mount-cycle", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchema);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    const result = validateDataTree(schema, instance, {
      mounts: { resolveMountedSchema: () => ({ schema }) },
    });
    expect(result.issues.map((issue) => issue.code)).toContain(
      "pending.schema-mount-cycle",
    );
    expect(result.status).toBe("indeterminate");
  });
});

describe("schema-mount parent-reference graft (RFC 8528 §4)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const parentSchemaSource = `module parent {
    yang-version 1.1;
    namespace "urn:mounted"; prefix p;
    container device {
      container interfaces {
        list interface {
          key "name";
          leaf name { type string; }
          leaf bind-network-instance-name { type string; }
        }
      }
      container network-instances {
        list network-instance {
          key "name";
          leaf name { type string; }
          container root {
            mount-point "root";
          }
        }
      }
    }
  }`;

  const parentInstanceSource = `<device xmlns="urn:mounted">
    <interfaces>
      <interface>
        <name>eth0</name>
        <bind-network-instance-name>ni1</bind-network-instance-name>
      </interface>
    </interfaces>
    <network-instances>
      <network-instance>
        <name>ni1</name>
        <root><extra>b</extra></root>
      </network-instance>
    </network-instances>
  </device>`;

  const mountedSchemaSource = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      leaf extra { type string; }
      must "../interfaces/interface[name = 'eth0']/bind-network-instance-name = 'ni1'";
    }
  }`;

  // RFC 8528 Appendix A.3: the parent-reference selects the interfaces bound
  // to this network instance — evaluated with the mount-point node as context.
  const parentReferences = [
    "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]",
  ];
  const parentReferenceNamespaces = { p: "urn:mounted" };

  it("grafts the parent-reference node into the mounted accessible tree (Appendix A.3)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(mountedSchemaSource);
    const result = validateDataTree(schema, parseXml(parentInstanceSource), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences,
          parentReferenceNamespaces,
        }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "leafref-dangling",
    );
  });

  it("fails the mounted must when the grafted interface is not the one the parent-reference selected", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(mountedSchemaSource);
    // The must still sees exactly one interface (eth0) — the graft is small,
    // and the expression below selects a different (absent) interface, so no
    // graft is built and the must reports the grafted node as missing.
    const result = validateDataTree(schema, parseXml(parentInstanceSource), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = 'not-ni1']",
          ],
          parentReferenceNamespaces,
        }),
      },
    });
    expect(result.issues.map((issue) => issue.code)).toContain("must-unmet");
  });

  it("runs the mounted schema unchanged when no parent-reference is provided", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const result = validateDataTree(schema, parseXml(parentInstanceSource), {
      mounts: {
        resolveMountedSchema: () => ({ schema: mounted }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
  });
});

describe("schema-mount instance-identifier at the jail boundary (RFC 8528 §4)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const parentSchemaSource = `module parent {
    yang-version 1.1;
    namespace "urn:mounted"; prefix p;
    container device {
      container interfaces {
        list interface {
          key "name";
          leaf name { type string; }
          leaf bind-network-instance-name { type string; }
        }
      }
      container network-instances {
        list network-instance {
          key "name";
          leaf name { type string; }
          container root {
            mount-point "root";
          }
        }
      }
    }
  }`;

  const instancePrefix = `<device xmlns="urn:mounted" xmlns:p="urn:mounted">
    <interfaces>
      <interface>
        <name>eth0</name>
        <bind-network-instance-name>ni1</bind-network-instance-name>
      </interface>
    </interfaces>
    <network-instances>
      <network-instance>
        <name>ni1</name>
        <root>`;

  const instanceSuffix = `</root>
      </network-instance>
    </network-instances>
  </device>`;

  it("validates an instance-identifier inside the jail that names an in-jail node", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type instance-identifier; }
      }
    }`);
    const instance =
      instancePrefix +
      `<extra>b</extra><ref>/p:root/p:extra</ref>` +
      instanceSuffix;
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "instance-identifier-invalid",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "instance-identifier-dangling",
    );
  });

  it("validates an instance-identifier inside the jail that names an in-jail node — with a graft", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type instance-identifier; }
      }
    }`);
    const instance =
      instancePrefix +
      `<extra>b</extra><ref>/p:root/p:extra</ref>` +
      instanceSuffix;
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]",
          ],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "instance-identifier-invalid",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "instance-identifier-dangling",
    );
  });

  it("reports an instance-identifier inside the jail that names a node outside the jail — without a graft", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf ref { type instance-identifier; }
      }
    }`);
    const instance =
      instancePrefix +
      `<ref>/p:interfaces/p:interface[p:bind-network-instance-name='ni1']</ref>` +
      instanceSuffix;
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
    });
    expect(result.status).not.toBe("valid");
    expect(
      result.issues
        .map((issue) => issue.code)
        .some((code) => code.startsWith("instance-identifier-")),
    ).toBe(true);
  });

  it("reports an instance-identifier inside the jail that names a node outside the jail", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf ref { type instance-identifier; }
      }
    }`);
    const instance =
      instancePrefix +
      `<ref>/p:interfaces/p:interface[p:bind-network-instance-name='ni1']</ref>` +
      instanceSuffix;
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]",
          ],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).not.toBe("valid");
    expect(
      result.issues
        .map((issue) => issue.code)
        .some((code) => code.startsWith("instance-identifier-")),
    ).toBe(true);
  });
});

describe("schema-mount parent-side must stepping into the jail (RFC 8528 §4, decision (c))", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const instance = `<device xmlns="urn:mounted">
    <network-instances>
      <network-instance>
        <name>ni1</name>
        <root><extra>b</extra></root>
      </network-instance>
    </network-instances>
  </device>`;

  it("reports indeterminate with pending.schema-mount-boundary for a must on the mount-point node that steps into the jail", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
              must "missing = 'x'";
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
    });
    expect(result.status).not.toBe("invalid");
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toContain("pending.schema-mount-boundary");
    expect(codes).not.toContain("must-unmet");
  });

  it("reports indeterminate with pending.schema-mount-boundary for a parent-side must that steps through the mount point", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        must "network-instances/network-instance[name='ni1']/root/missing = 'x'";
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
    });
    expect(result.status).not.toBe("invalid");
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toContain("pending.schema-mount-boundary");
    expect(codes).not.toContain("must-unmet");
  });

  it("reports indeterminate with pending.schema-mount-boundary for a must that derefs a jail-side reference", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
              must "count(deref(ref)) = 1";
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type instance-identifier; }
      }
    }`);
    const instance = `<device xmlns="urn:mounted" xmlns:p="urn:mounted">
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><extra>b</extra><ref>/p:root/p:extra</ref></root>
        </network-instance>
      </network-instances>
    </device>`;
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
    });
    expect(result.status).not.toBe("invalid");
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toContain("pending.schema-mount-boundary");
    expect(codes).not.toContain("must-unmet");
  });

  it("leaves a parent-side must that walks outside the mount point alone", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        must "network-instances/network-instance[name='ni1']/name = 'ni1'";
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "pending.schema-mount-boundary",
    );
  });
});

describe("schema-mount deref() at the graft boundary (RFC 8528 §4, decision (c))", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const parentSchemaSource = `module parent {
    yang-version 1.1;
    namespace "urn:mounted"; prefix p;
    container device {
      container interfaces {
        list interface {
          key "name";
          leaf name { type string; }
          leaf bind-network-instance-name { type string; }
        }
      }
      container network-instances {
        list network-instance {
          key "name";
          leaf name { type string; }
          container root {
            mount-point "root";
          }
        }
      }
    }
  }`;

  const parentInstanceSource = `<device xmlns="urn:mounted" xmlns:p="urn:mounted">
    <interfaces>
      <interface>
        <name>eth0</name>
        <bind-network-instance-name>ni1</bind-network-instance-name>
      </interface>
    </interfaces>
    <network-instances>
      <network-instance>
        <name>ni1</name>
        <root>
          <extra>b</extra>
          <ref>/p:interfaces/p:interface[p:bind-network-instance-name = 'ni1']</ref>
        </root>
      </network-instance>
    </network-instances>
  </device>`;

  it("resolves deref() against the jail alone — the grafted nodes are XPath-only", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type instance-identifier; }
        must "count(deref(/m:root/m:ref)) = 0";
      }
    }`);
    const result = validateDataTree(schema, parseXml(parentInstanceSource), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]",
          ],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    const codes = result.issues.map((issue) => issue.code);
    // The must is met because deref() sees the jail alone and the grafted
    // interface does not resolve — the run is invalid only because the
    // instance-identifier names a node outside the mount point.
    expect(codes).not.toContain("must-unmet");
    expect(codes.some((code) => code.startsWith("instance-identifier-"))).toBe(
      true,
    );
    expect(result.status).not.toBe("valid");
  });

  it("keeps a valid in-jail instance-identifier visible to deref()", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type instance-identifier; }
        must "count(deref(/m:root/m:ref)) = 1";
      }
    }`);
    const inJailInstance = parentInstanceSource.replace(
      `<ref>/p:interfaces/p:interface[p:bind-network-instance-name = 'ni1']</ref>`,
      `<ref>/p:root/p:extra</ref>`,
    );
    const result = validateDataTree(schema, parseXml(inJailInstance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]",
          ],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).not.toContain("must-unmet");
    expect(codes).not.toContain("instance-identifier-dangling");
    expect(result.status).toBe("valid");
  });
});

describe("schema-mount parent-side instance-identifier at the jail boundary (RFC 8528 §4, decision (c))", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  // T1/T2/T3 share this shape: a parent-side instance-identifier leaf living
  // on the device, naming jail content. The mounted jail carries one leaf.
  const parentSchemaSource = `module parent {
    yang-version 1.1;
    namespace "urn:mounted"; prefix p;
    container device {
      leaf ref { type instance-identifier; }
      container network-instances {
        list network-instance {
          key "name";
          leaf name { type string; }
          container root {
            mount-point "root";
          }
        }
      }
    }
  }`;

  const mountedSchemaSource = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      leaf extra { type string; }
    }
  }`;

  const jailInstance = (
    refValue: string,
  ) => `<device xmlns="urn:mounted" xmlns:p="urn:mounted">
    <ref>${refValue}</ref>
    <network-instances>
      <network-instance>
        <name>ni1</name>
        <root><extra>b</extra></root>
      </network-instance>
    </network-instances>
  </device>`;

  it("T1: rejects a parent-side instance-identifier that names jail content at schema level", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(parentSchemaSource);
    const mounted = await compileWithMountPoint(mountedSchemaSource);
    const result = validateDataTree(
      schema,
      parseXml(jailInstance("/p:root/p:extra")),
      {
        mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
      },
    );
    const invalid = result.issues.filter(
      (issue) => issue.code === "instance-identifier-invalid",
    );
    expect(invalid.length).toBeGreaterThan(0);
    // Code + node name, not the full message (directive T1).
    expect(invalid[0]!.path).toContain("ref");
  });

  it("T2: still rejects jail content with require-instance false (path compilation is unconditional)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        leaf ref {
          type instance-identifier {
            require-instance false;
          }
        }
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(mountedSchemaSource);
    const result = validateDataTree(
      schema,
      parseXml(jailInstance("/p:root/p:extra")),
      {
        mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
      },
    );
    const invalid = result.issues.filter(
      (issue) => issue.code === "instance-identifier-invalid",
    );
    expect(invalid.length).toBeGreaterThan(0);
    expect(invalid[0]!.path).toContain("ref");
  });

  it("T3: reports instance-identifier-invalid AND must-unmet, never pending.schema-mount-boundary", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        leaf ref { type instance-identifier; }
        must "count(deref(ref)) = 1";
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(mountedSchemaSource);
    const result = validateDataTree(
      schema,
      parseXml(jailInstance("/p:root/p:extra")),
      {
        mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
      },
    );
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).toContain("instance-identifier-invalid");
    expect(codes).toContain("must-unmet");
    expect(codes).not.toContain("pending.schema-mount-boundary");
  });

  it("T4: accepts a parent-side instance-identifier targeting the parent-side node when the module is shared", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    // The SAME module name backs both the parent and the mounted schema — the
    // engine must not reject the value by module name alone.
    const sharedParent = `module shared {
      yang-version 1.1;
      namespace "urn:shared"; prefix s;
      container device {
        leaf ref { type instance-identifier; }
        must "count(deref(ref)) = 1";
        container target {
          leaf marker { type string; }
        }
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
            }
          }
        }
      }
    }`;
    const sharedMounted = `module shared {
      yang-version 1.1;
      namespace "urn:shared"; prefix s;
      container root {
        leaf extra { type string; }
        leaf ref { type instance-identifier; }
      }
    }`;
    const schema = await compileWithMountPoint(sharedParent);
    const mounted = await compileWithMountPoint(sharedMounted);
    const instance = `<device xmlns="urn:shared" xmlns:s="urn:shared">
      <ref>/s:device/s:target/s:marker</ref>
      <target><marker>x</marker></target>
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><extra>b</extra><ref>/s:root/s:extra</ref></root>
        </network-instance>
      </network-instances>
    </device>`;
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: { resolveMountedSchema: () => ({ schema: mounted }) },
    });
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).not.toContain("instance-identifier-invalid");
    expect(codes).not.toContain("instance-identifier-dangling");
    expect(codes).not.toContain("must-unmet");
    expect(result.status).toBe("valid");
  });
});

describe("schema-mount in-jail relative path on the chosen injection (RFC 8528 §4, option 1)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  it("evaluates an in-jail relative path against the jail while the wrapper carries the graft", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const parentSchema = `module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        container interfaces {
          list interface {
            key "name";
            leaf name { type string; }
            leaf bind-network-instance-name { type string; }
          }
        }
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
            }
          }
        }
      }
    }`;
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        leaf ref { type instance-identifier; }
        must "count(deref(ref)) = 1";
      }
    }`);
    const schema = await compileWithMountPoint(parentSchema);
    const instance = `<device xmlns="urn:mounted" xmlns:p="urn:mounted">
      <interfaces>
        <interface>
          <name>eth0</name>
          <bind-network-instance-name>ni1</bind-network-instance-name>
        </interface>
      </interfaces>
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><extra>b</extra><ref>/p:root/p:extra</ref></root>
        </network-instance>
      </network-instances>
    </device>`;
    const result = validateDataTree(schema, parseXml(instance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]",
          ],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    const codes = result.issues.map((issue) => issue.code);
    expect(codes).not.toContain("must-unmet");
    expect(codes).not.toContain("instance-identifier-dangling");
    expect(result.status).toBe("valid");
  });
});

describe("schema-mount coverage arms (RFC 8528)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  it("treats data defined inside a choice under the mount point as parent-defined (no jail)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "root";
        choice flavor {
          case a { leaf alpha { type string; } }
          case b { leaf beta { type string; } }
        }
      }
    }`);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><alpha>x</alpha></root>`,
    );
    const result = validateDataTree(schema, instance);
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "pending.schema-mount-unavailable",
    );
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "schema-mount-void",
    );
  });

  it("stays conservative (indeterminate, no graft) when a parent-reference expression will not parse", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        container network-instances {
          list network-instance {
            key "name";
            leaf name { type string; }
            container root {
              mount-point "root";
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const instance = parseXml(`<device xmlns="urn:mounted">
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><extra>b</extra></root>
        </network-instance>
      </network-instances>
    </device>`);
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: ["this is not (valid xpath"],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
  });

  it("skips the mounted run's cancelled issue (the parent reports cancellation)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const controller = new AbortController();
    const schema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "root";
        leaf name { type string; }
      }
    }`);
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const instance = parseXml(
      `<root xmlns="urn:mounted"><name>a</name><extra>b</extra></root>`,
    );
    // The provider aborts the signal synchronously, mid-jail: the mounted run
    // bails and reports a `cancelled` issue, which the jail must skip (the
    // parent's own cancellation logic is responsible for it). Note the top-level
    // run does not re-check cancellation after the jail, so no top-level
    // `cancelled` issue appears either — the verdict stays conservative.
    const result = validateDataTree(schema, instance, {
      signal: controller.signal,
      mounts: {
        resolveMountedSchema: () => {
          controller.abort();
          return { schema: providerSchema };
        },
      },
    });
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((issue) => issue.code)).not.toContain("cancelled");
  });
});

describe("schema-mount remaining honest arms (RFC 8528)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const deviceSchema = `module parent {
    yang-version 1.1;
    namespace "urn:mounted"; prefix p;
    container device {
      container interfaces {
        list interface {
          key "name";
          leaf name { type string; }
          leaf bind-network-instance-name { type string; }
        }
      }
      container network-instances {
        list network-instance {
          key "name";
          leaf name { type string; }
          container root {
            mount-point "root";
          }
        }
      }
    }
  }`;

  const deviceInstance = `<device xmlns="urn:mounted">
    <interfaces>
      <interface>
        <name>eth0</name>
        <bind-network-instance-name>ni1</bind-network-instance-name>
      </interface>
    </interfaces>
    <network-instances>
      <network-instance>
        <name>ni1</name>
        <root><extra>b</extra></root>
      </network-instance>
    </network-instances>
  </device>`;

  const mountedSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      leaf extra { type string; }
      must "../interfaces/interface[name = 'eth0']/bind-network-instance-name = 'ni1'";
    }
  }`;

  const interfaceExpression =
    "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]";

  it("strips mount-point subtrees through a transport wrapper (RFC 7950 §5.3)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(mountedSchema);
    const instance = parseXml(`<data xmlns="urn:transport">
      ${deviceInstance}
    </data>`);
    // Absolute expressions anchor at the copied document node, so with a
    // transport wrapper the host must account for it (the same contract as
    // the accessible tree: absolute paths resolve reliably only in
    // single-root documents).
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "/t:data/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]",
          ],
          parentReferenceNamespaces: { t: "urn:transport", p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
  });

  it("strips mount-point subtrees through a choice ancestor (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        choice flavor {
          case a {
            container interfaces {
              list interface {
                key "name";
                leaf name { type string; }
                leaf bind-network-instance-name { type string; }
              }
            }
            container network-instances {
              list network-instance {
                key "name";
                leaf name { type string; }
                container root {
                  mount-point "root";
                }
              }
            }
          }
          case b { container other { leaf x { type string; } } }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(mountedSchema);
    const result = validateDataTree(schema, parseXml(deviceInstance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [interfaceExpression],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
  });

  it("caches the resolved mounted schema across list entries of one mount point", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        list network-instance {
          key "name";
          leaf name { type string; }
          container root {
            mount-point "root";
          }
        }
      }
    }`);
    const providerSchema = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; mandatory true; }
      }
    }`);
    let calls = 0;
    const instance = parseXml(`<device xmlns="urn:mounted">
      <network-instance><name>ni1</name><root><extra>a</extra></root></network-instance>
      <network-instance><name>ni2</name><root><extra>b</extra></root></network-instance>
    </device>`);
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: () => {
          calls++;
          return { schema: providerSchema };
        },
      },
    });
    expect(calls).toBe(1);
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "missing-mandatory",
    );
  });

  it("skips empty, non-element, duplicate and root-selecting parent-reference expressions", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
        must "count(../interfaces/interface) = 1";
      }
    }`);
    const result = validateDataTree(schema, parseXml(deviceInstance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [
            "",
            "/p:device/p:interfaces/p:interface/p:name/text()",
            "/p:device/p:interfaces/p:interface[p:name = 'eth0']",
            "/p:device/p:interfaces/p:interface[p:name = 'eth0']",
            "/p:device",
          ],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
  });

  it("stays conservative when the outer strip removes the nested jail's context (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const outer = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        container inner {
          mount-point "inner";
        }
      }
    }`);
    const inner = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container inner {
        leaf leaf { type string; mandatory true; }
        must "../interfaces/interface[name = 'eth0']/bind-network-instance-name = 'ni1'";
      }
    }`);
    const instance = parseXml(`<device xmlns="urn:mounted">
      <interfaces>
        <interface>
          <name>eth0</name>
          <bind-network-instance-name>ni1</bind-network-instance-name>
        </interface>
      </interfaces>
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><inner><leaf>x</leaf></inner></root>
        </network-instance>
      </network-instances>
    </device>`);
    // The outer jail builds a graft (selecting the bound interface) and passes
    // it down; the inner jail's strip then removes the nested jail's context,
    // so the graft cannot be located and the run stays conservative.
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: (mountPoint) =>
          mountPoint.name === "root"
            ? {
                schema: outer,
                parentReferences: [interfaceExpression],
                parentReferenceNamespaces: { p: "urn:mounted" },
              }
            : {
                schema: inner,
                parentReferences: [
                  "/p:device/p:interfaces/p:interface[p:name = 'eth0']",
                ],
                parentReferenceNamespaces: { p: "urn:mounted" },
              },
      },
    });
    expect(result.status).toBe("invalid");
    expect(result.issues.map((issue) => issue.code)).toContain("must-unmet");
  });
});

describe("schema-mount remaining coverage arms (RFC 8528)", () => {
  async function compileWithMountPoint(source: string) {
    const module = parseYang(source);
    const moduleSet = await resolveModuleSet([module], {
      async loadModule() {
        return undefined;
      },
    });
    return compileYangModules(moduleSet);
  }

  const deviceSchema = `module parent {
    yang-version 1.1;
    namespace "urn:mounted"; prefix p;
    container device {
      container interfaces {
        list interface {
          key "name";
          leaf name { type string; }
          leaf bind-network-instance-name { type string; }
        }
      }
      container network-instances {
        list network-instance {
          key "name";
          leaf name { type string; }
          container root {
            mount-point "root";
          }
        }
      }
    }
  }`;

  const mountedSchema = `module mounted {
    yang-version 1.1;
    namespace "urn:mounted"; prefix m;
    container root {
      leaf extra { type string; }
      must "../interfaces/interface[name = 'eth0']/bind-network-instance-name = 'ni1'";
    }
  }`;

  const deviceInstance = `<device xmlns="urn:mounted">
    <interfaces>
      <interface>
        <name>eth0</name>
        <bind-network-instance-name>ni1</bind-network-instance-name>
      </interface>
    </interfaces>
    <network-instances>
      <network-instance>
        <name>ni1</name>
        <root><extra>b</extra></root>
      </network-instance>
    </network-instances>
  </device>`;

  const interfaceExpression =
    "/p:device/p:interfaces/p:interface[p:bind-network-instance-name = current()/../p:name]";

  it("strips mount-point subtrees through a choice with a direct leaf member (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(`module parent {
      yang-version 1.1;
      namespace "urn:mounted"; prefix p;
      container device {
        choice flavor {
          leaf flag { type boolean; }
          container network-instances {
            list network-instance {
              key "name";
              leaf name { type string; }
              container root {
                mount-point "root";
              }
            }
          }
        }
      }
    }`);
    const mounted = await compileWithMountPoint(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        leaf extra { type string; }
      }
    }`);
    const result = validateDataTree(
      schema,
      parseXml(`<device xmlns="urn:mounted">
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><extra>b</extra></root>
        </network-instance>
      </network-instances>
    </device>`),
      {
        mounts: {
          resolveMountedSchema: () => ({
            schema: mounted,
            parentReferences: [interfaceExpression],
            parentReferenceNamespaces: { p: "urn:mounted" },
          }),
        },
      },
    );
    expect(result.status).toBe("valid");
  });

  it("reuses a shared shell across selected nodes (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(mountedSchema);
    const instance = parseXml(`<device xmlns="urn:mounted">
      <interfaces>
        <interface>
          <name>eth0</name>
          <bind-network-instance-name>ni1</bind-network-instance-name>
        </interface>
        <interface>
          <name>eth1</name>
          <bind-network-instance-name>ni2</bind-network-instance-name>
        </interface>
      </interfaces>
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><extra>b</extra></root>
        </network-instance>
      </network-instances>
    </device>`);
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: ["/p:device/p:interfaces/p:interface"],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
  });

  it("copies xmlns declarations from a chain element into the graft (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(mountedSchema);
    const instance = parseXml(`<device xmlns="urn:mounted">
      <interfaces xmlns="urn:mounted" xmlns:x="urn:x" foo="bar">
        <interface>
          <name>eth0</name>
          <bind-network-instance-name>ni1</bind-network-instance-name>
        </interface>
      </interfaces>
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root><extra>b</extra></root>
        </network-instance>
      </network-instances>
    </device>`);
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [interfaceExpression],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
    expect(result.issues.map((issue) => issue.code)).not.toContain(
      "must-unmet",
    );
  });

  it("redeclares the jail scope including prefixed and non-namespace attributes (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(mountedSchema);
    const instance = parseXml(`<device xmlns="urn:mounted">
      <interfaces>
        <interface>
          <name>eth0</name>
          <bind-network-instance-name>ni1</bind-network-instance-name>
        </interface>
      </interfaces>
      <network-instances>
        <network-instance>
          <name>ni1</name>
          <root xmlns="urn:mounted" xmlns:m="urn:mounted" foo="bar"><extra>b</extra></root>
        </network-instance>
      </network-instances>
    </device>`);
    const result = validateDataTree(schema, instance, {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [interfaceExpression],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
  });

  it("builds no graft when the expression selects the data root itself (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(mountedSchema);
    const result = validateDataTree(schema, parseXml(deviceInstance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: ["/p:device"],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    // The selected node is the data root, so its chain is empty and no graft
    // survives — the mounted must sees no interfaces and reports unmet.
    expect(result.issues.map((issue) => issue.code)).toContain("must-unmet");
  });

  it("runs the mounted schema without namespaces when the provider omits them (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(mountedSchema);
    const result = validateDataTree(schema, parseXml(deviceInstance), {
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [interfaceExpression],
        }),
      },
    });
    // The prefixed expression selects nothing without namespaces — no graft
    // survives, so the mounted must reports unmet.
    expect(result.status).toBe("invalid");
    expect(result.issues.map((issue) => issue.code)).toContain("must-unmet");
  });

  it("passes a deadline through to the mounted run (RFC 8528 §4)", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { parseXml } = await import("./dom.js");
    const schema = await compileWithMountPoint(deviceSchema);
    const mounted = await compileWithMountPoint(mountedSchema);
    const result = validateDataTree(schema, parseXml(deviceInstance), {
      deadlineMs: 60000,
      mounts: {
        resolveMountedSchema: () => ({
          schema: mounted,
          parentReferences: [interfaceExpression],
          parentReferenceNamespaces: { p: "urn:mounted" },
        }),
      },
    });
    expect(result.status).toBe("valid");
  });
});
