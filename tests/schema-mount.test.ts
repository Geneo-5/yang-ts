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
    expect(schema.diagnostics.filter(d => d.code === "invalid-schema-mount")).toHaveLength(1);
  });
});
