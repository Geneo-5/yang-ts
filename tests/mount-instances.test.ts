import { describe, expect, it } from "vitest";
import { parseXml } from "./dom.js";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { discoverMountPointInstances } from "../src/restconf/mount-instances.js";

async function compile(source: string) {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet);
}

describe("mount-point instance discovery (2.9.2)", () => {
  it("discovers a top-level container mount point with no keys", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "root";
        leaf name { type string; }
      }
    }`);
    const document = parseXml(
      `<root xmlns="urn:mounted"><name>x</name></root>`,
    );
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.key).toBe("mounted:root");
    expect(found[0]?.path).toEqual([{ name: "root", module: "mounted" }]);
  });

  it("discovers every instance of a list mount point, carrying its keys", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      list root {
        key "id";
        mount-point "root";
        leaf id { type string; }
        leaf name { type string; }
      }
    }`);
    // xmldom parses a single root; use a transport wrapper instead.
    const wrapped = parseXml(`<data xmlns="urn:mounted">
      <root><id>a</id><name>first</name></root>
      <root><id>b</id><name>second</name></root>
    </data>`);
    const found = discoverMountPointInstances(schema, wrapped);
    expect(found).toHaveLength(2);
    expect(found[0]?.path).toEqual([
      { name: "root", module: "mounted", keys: [{ name: "id", value: "a" }] },
    ]);
    expect(found[1]?.path).toEqual([
      { name: "root", module: "mounted", keys: [{ name: "id", value: "b" }] },
    ]);
  });

  it("carries ancestor segments with their own keys", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container top {
        list items {
          key "id";
          leaf id { type string; }
          container mp {
            mount-point "mp";
            leaf v { type string; }
          }
        }
      }
    }`);
    const document = parseXml(`<top xmlns="urn:mounted">
      <items><id>i1</id><mp><v>1</v></mp></items>
      <items><id>i2</id><mp><v>2</v></mp></items>
    </top>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(2);
    expect(found[0]?.path).toEqual([
      { name: "top", module: "mounted" },
      { name: "items", module: "mounted", keys: [{ name: "id", value: "i1" }] },
      { name: "mp", module: "mounted" },
    ]);
    expect(found[1]?.path?.[2]).toEqual({ name: "mp", module: "mounted" });
  });

  it("excludes the transport wrapper from the path", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point "root";
      }
    }`);
    const document = parseXml(
      `<data xmlns="urn:transport"><root xmlns="urn:mounted"/></data>`,
    );
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.path).toEqual([{ name: "root", module: "mounted" }]);
  });

  it("walks through a choice ancestor to the chosen case member", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container top {
        choice sel {
          case a {
            container mp {
              mount-point "mp";
            }
          }
          case b {
            container other { }
          }
        }
      }
    }`);
    const document = parseXml(`<top xmlns="urn:mounted"><mp></mp></top>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.path).toEqual([
      { name: "top", module: "mounted" },
      { name: "mp", module: "mounted" },
    ]);
  });

  it("reports a missing key leaf instead of inventing a path", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      list root {
        key "id";
        mount-point "root";
        leaf id { type string; }
      }
    }`);
    const document = parseXml(`<root xmlns="urn:mounted"></root>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.path).toBeUndefined();
    expect(found[0]?.reason).toMatch(/id/);
  });

  it("discovers a descendant with an undefined path when an ancestor key is unreadable", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      list outer {
        key "id";
        leaf id { type string; }
        container mp {
          mount-point "mp";
        }
      }
    }`);
    const document = parseXml(`<outer xmlns="urn:mounted"><mp></mp></outer>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.key).toBe("mounted:mp");
    expect(found[0]?.path).toBeUndefined();
    expect(found[0]?.reason).toMatch(/outer/);
  });

  it("reports an unresolvable key prefix instead of inventing a path", async () => {
    // The compiler diagnoses the unknown prefix but still compiles the node;
    // discovery must surface the gap, not guess.
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      list root {
        key "ghost:id";
        mount-point "root";
        leaf id { type string; }
      }
    }`);
    const document = parseXml(`<root xmlns="urn:mounted"><id>a</id></root>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.path).toBeUndefined();
    expect(found[0]?.reason).toMatch(/unresolvable/);
  });

  it("answers an empty list when the schema carries no mount points", async () => {
    const schema = await compile(`module plain {
      yang-version 1.1;
      namespace "urn:plain"; prefix p;
      container root { leaf v { type string; } }
    }`);
    const document = parseXml(`<root xmlns="urn:plain"><v>x</v></root>`);
    expect(discoverMountPointInstances(schema, document)).toEqual([]);
  });

  it("discovers every mount point in the document", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container a { mount-point "a"; }
      container b { mount-point "b"; }
    }`);
    const document = parseXml(
      `<data xmlns="urn:transport"><a xmlns="urn:mounted"/><b xmlns="urn:mounted"/></data>`,
    );
    const found = discoverMountPointInstances(schema, document);
    expect(found.map((item) => item.key)).toEqual(["mounted:a", "mounted:b"]);
  });
});

describe("mount-point instance discovery defensive arms", () => {
  it("resolves a module-qualified key prefix to the list's namespace", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      list root {
        key "m:id";
        mount-point "root";
        leaf id { type string; }
      }
    }`);
    const document = parseXml(`<root xmlns="urn:mounted"><id>a</id></root>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.path).toEqual([
      { name: "root", module: "mounted", keys: [{ name: "id", value: "a" }] },
    ]);
  });

  it("keeps discovering a mount point below a poisoned ancestor container", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      list outer {
        key "id";
        leaf id { type string; }
        container mid {
          container mp {
            mount-point "mp";
          }
        }
      }
    }`);
    const document = parseXml(
      `<outer xmlns="urn:mounted"><mid><mp></mp></mid></outer>`,
    );
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.key).toBe("mounted:mp");
    expect(found[0]?.path).toBeUndefined();
    expect(found[0]?.reason).toMatch(/missing key leaf/);
  });

  it("skips a root-level choice entirely", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      choice sel {
        case a {
          container mp {
            mount-point "mp";
          }
        }
      }
    }`);
    const document = parseXml(`<sel xmlns="urn:mounted"><mp></mp></sel>`);
    expect(discoverMountPointInstances(schema, document)).toEqual([]);
  });
});

describe("mount-point instance discovery — choice cases and argument arms", () => {
  it("walks through a choice with a case to the case member", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container sel {
        choice pick {
          case a {
            container mp {
              mount-point "mp";
            }
          }
        }
      }
    }`);
    const document = parseXml(`<sel xmlns="urn:mounted"><mp></mp></sel>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.key).toBe("mounted:mp");
    expect(found[0]?.path).toEqual([
      { name: "sel", module: "mounted" },
      { name: "mp", module: "mounted" },
    ]);
  });

  it("walks through a choice with bare members to the matching member", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container top {
        choice sel {
          container mp {
            mount-point "mp";
          }
          container other { }
        }
      }
    }`);
    const document = parseXml(`<top xmlns="urn:mounted"><mp></mp></top>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.key).toBe("mounted:mp");
  });

  it("answers an empty list when the document has no document element", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root { mount-point "root"; }
    }`);
    const fake = { documentElement: null } as unknown as Document;
    expect(discoverMountPointInstances(schema, fake)).toEqual([]);
  });

  it("falls back to the node name when the mount-point statement carries no argument", async () => {
    // The compiler diagnoses the missing label but still compiles the node;
    // discovery must surface the node, not guess a label.
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix m;
      container root {
        mount-point;
      }
    }`);
    const document = parseXml(`<root xmlns="urn:mounted"></root>`);
    const found = discoverMountPointInstances(schema, document);
    expect(found).toHaveLength(1);
    expect(found[0]?.key).toBe("mounted:root");
  });
});
