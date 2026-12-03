import { describe, expect, it } from "vitest";
import { compileYangModules, parseYang, resolveModuleSet } from "../src/index.js";

function findNode(nodes: readonly { name: string; children: any[] }[], name: string): any {
  for (const node of nodes) {
    if (node.name === name) return node;
    const found = findNode(node.children, name);
    if (found) return found;
  }
  return undefined;
}

async function compile(source: string) {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], { async loadModule() { return undefined; } });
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
    expect(schema.diagnostics.filter(d => d.code === "invalid-schema-mount")).toHaveLength(1);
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
    expect(schema.diagnostics.filter(d => d.code === "invalid-schema-mount")).toHaveLength(1);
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
    expect(schema.diagnostics.filter(d => d.code === "invalid-schema-mount")).toHaveLength(1);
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
    expect(schema.diagnostics.filter(d => d.code === "invalid-schema-mount")).toHaveLength(1);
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
    expect(schema.diagnostics.filter(d => d.code === "invalid-schema-mount").length).toBeGreaterThanOrEqual(1);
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
    expect(schema.diagnostics.filter(d => d.code === "invalid-schema-mount").length).toBeGreaterThanOrEqual(1);
  });
});
