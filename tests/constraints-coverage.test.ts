import { describe, expect, it } from "vitest";
import {
  buildAccessibleTree,
  compileYangModules,
  createConstraintEvaluator,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { compileModuleExpression } from "../src/xpath/evaluate-constraints.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";
import { parseXml } from "./dom.js";

// Arm-level characterization of the constraint evaluator: library construction
// options, compilation failures, the RFC 8528 mount-point boundary scan and
// its step scanner. Fixtures are minimal single-root modules; pending items
// assert the boundary verdict, evaluated items assert a defined status.

async function compile(source: string): Promise<CompiledYangSchema> {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet);
}

function treeOf(schema: CompiledYangSchema, namespace: string, inner: string) {
  return buildAccessibleTree(
    schema,
    parseXml(`<root xmlns="${namespace}">${inner}</root>`),
    { context: "datastore-state" },
  );
}

function elementNamed(tree: ReturnType<typeof treeOf>, name: string): Element {
  const found = Array.from(tree.document.getElementsByTagName(name))[0];
  if (!found) {
    throw new Error(`missing element ${name}`);
  }
  return found;
}

describe("constraint evaluator coverage: library construction arms", () => {
  it("builds a library for a module without a prefix or imports", async () => {
    const schema = await compile(`module noprefix {
      yang-version 1.1;
      namespace "urn:noprefix";
      container root { leaf v { type string; must "count(node) >= 0"; } }
    }`);
    const tree = treeOf(schema, "urn:noprefix", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe("met");
  });

  it("builds a library for a module with an import carrying a prefix", async () => {
    const schema = await compile(`module importer {
      yang-version 1.1;
      namespace "urn:importer"; prefix i;
      import "urn:other" { prefix o; }
      container root { leaf v { type string; must "count(node) >= 0"; } }
    }`);
    const tree = treeOf(schema, "urn:importer", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe("met");
  });

  it("ignores an import that carries a prefix but no argument", async () => {
    const schema = await compile(`module brokenimport {
      yang-version 1.1;
      namespace "urn:brokenimport"; prefix bi;
      import { prefix o; }
      container root { leaf v { type string; must "count(node) >= 0"; } }
    }`);
    const tree = treeOf(schema, "urn:brokenimport", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBeDefined();
  });

  it("threads instanceIdentifierStore and virtualRoot through library and evaluation", async () => {
    const schema = await compile(`module opts {
      yang-version 1.1;
      namespace "urn:opts"; prefix o;
      container root { leaf v { type string; must "count(node) >= 0"; when "count(node) >= 0"; } }
    }`);
    const tree = treeOf(schema, "urn:opts", "<v>x</v>");
    const root = tree.document.documentElement!;
    const evaluator = createConstraintEvaluator(schema, {
      instanceIdentifierStore: parseXml("<store/>"),
      virtualRoot: root,
    });
    const items = evaluator.evaluateNode(elementNamed(tree, "v"));
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.pending === undefined)).toBe(true);
  });
});

describe("constraint evaluator coverage: compilation failure arms", () => {
  it("reports an unknown-prefix must and when as indeterminate without a pending verdict", async () => {
    const schema = await compile(`module unknown {
      yang-version 1.1;
      namespace "urn:unknown"; prefix u;
      container root {
        container jail {
          must "descendant::zz:root";
          when "descendant::zz:root";
          leaf v { type string; }
        }
      }
    }`);
    const tree = treeOf(schema, "urn:unknown", "<jail><v>x</v></jail>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "jail"),
    );
    expect(items).toHaveLength(2);
    expect(items.every((item) => item.status === "indeterminate")).toBe(true);
    expect(items.every((item) => item.pending === undefined)).toBe(true);
  });

  it("reports an absolute unknown-prefix must as indeterminate without a pending verdict", async () => {
    const schema = await compile(`module abs {
      yang-version 1.1;
      namespace "urn:abs"; prefix a;
      container root {
        container jail {
          must "/zz:jail/v";
          leaf v { type string; }
        }
      }
    }`);
    const tree = treeOf(schema, "urn:abs", "<jail><v>x</v></jail>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "jail"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe("indeterminate");
    expect(items[0]?.pending).toBeUndefined();
  });
});

describe("constraint evaluator coverage: compilation failure with mount points", () => {
  it("reports an invalid must expression as indeterminate via the !compiled arm", async () => {
    const schema = await compile(`module invalid {
      yang-version 1.1;
      namespace "urn:invalid"; prefix iv;
      container root { leaf v { type string; must "not a valid expression"; } }
    }`);
    const tree = treeOf(schema, "urn:invalid", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe("indeterminate");
  });

  it("reports an invalid when expression as indeterminate via the when !compiled arm", async () => {
    const schema = await compile(`module invalidwhen {
      yang-version 1.1;
      namespace "urn:invalidwhen"; prefix iw;
      container root { leaf v { type string; when "not a valid expression"; } }
    }`);
    const tree = treeOf(schema, "urn:invalidwhen", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe("when");
    expect(items[0]?.status).toBe("indeterminate");
  });

  it("reports an unknown-prefix descendant step against a mount-point module without a boundary verdict", async () => {
    const schema = await compile(`module mounted {
      yang-version 1.1;
      namespace "urn:mounted"; prefix mo;
      container root {
        mount-point "root";
        container jail {
          must "descendant::zz:root";
          leaf v { type string; }
        }
        leaf name { type string; }
      }
    }`);
    const tree = treeOf(
      schema,
      "urn:mounted",
      "<jail><v>x</v></jail><name>y</name>",
    );
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "jail"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.pending).toBeUndefined();
  });
});

describe("constraint evaluator coverage: mount-point boundary arms", () => {
  it("reports a descendant step into a mount point as pending.schema-mount-boundary", async () => {
    const schema = await compile(`module boundary {
      yang-version 1.1;
      namespace "urn:boundary"; prefix b;
      container root {
        mount-point "root";
        container jail {
          must "descendant::b:root";
          leaf v { type string; }
        }
        leaf name { type string; }
      }
    }`);
    const tree = treeOf(
      schema,
      "urn:boundary",
      "<jail><v>x</v></jail><name>y</name>",
    );
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "jail"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe("indeterminate");
    expect(items[0]?.pending?.code).toBe("pending.schema-mount-boundary");
  });

  it("reports a strict-descendant mount point with a descendant step as pending", async () => {
    const schema = await compile(`module nested {
      yang-version 1.1;
      namespace "urn:nested"; prefix n;
      container root {
        container jail {
          mount-point "jail";
          must "descendant::n:v";
          leaf v { type string; }
        }
      }
    }`);
    const tree = treeOf(schema, "urn:nested", "<jail><v>x</v></jail>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "jail"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.status).toBe("indeterminate");
    expect(items[0]?.pending?.code).toBe("pending.schema-mount-boundary");
  });

  it("reports a catch-all root step as pending", async () => {
    const schema = await compile(`module catchall {
      yang-version 1.1;
      namespace "urn:catchall"; prefix c;
      container root {
        mount-point "root";
        container jail {
          must "/child::*";
          leaf v { type string; }
        }
      }
    }`);
    const tree = treeOf(schema, "urn:catchall", "<jail><v>x</v></jail>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "jail"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.pending?.code).toBe("pending.schema-mount-boundary");
  });

  it("evaluates an absolute path whose root step selects the context node", async () => {
    const schema = await compile(`module plain {
      yang-version 1.1;
      namespace "urn:plain"; prefix p;
      container root {
        mount-point "root";
        container jail {
          must "/jail/v";
          leaf v { type string; }
        }
      }
    }`);
    const tree = treeOf(schema, "urn:plain", "<jail><v>x</v></jail>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "jail"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.pending).toBeUndefined();
  });

  it("evaluates an outward-axis expression without a boundary verdict", async () => {
    const schema = await compile(`module outward {
      yang-version 1.1;
      namespace "urn:outward"; prefix o;
      container root {
        container jail {
          leaf v { type string; must "parent::jail/v"; }
        }
      }
    }`);
    const tree = treeOf(schema, "urn:outward", "<jail><v>x</v></jail>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.pending).toBeUndefined();
  });
});

describe("constraint evaluator coverage: step scanner arms", () => {
  it("strips doubled-quote string literals before scanning", async () => {
    const schema = await compile(`module quote {
      yang-version 1.1;
      namespace "urn:quote"; prefix q;
      container root { leaf v { type string; must "'it''s' = 'it''s'"; } }
    }`);
    const tree = treeOf(schema, "urn:quote", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    // The doubled-quote literal reaches the step scanner (arm fired); the
    // compiled evaluator does not accept the literal, so the verdict is
    // indeterminate rather than met.
    expect(items[0]?.status).toBe("indeterminate");
  });

  it("skips variable and attribute names when scanning steps", async () => {
    const schema = await compile(`module variable {
      yang-version 1.1;
      namespace "urn:variable"; prefix va;
      container root { leaf v { type string; must "$v = 'a'"; } }
    }`);
    const tree = treeOf(schema, "urn:variable", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.pending).toBeUndefined();
  });

  it("evaluates an empty must without a boundary verdict", async () => {
    const schema = await compile(`module empty {
      yang-version 1.1;
      namespace "urn:empty"; prefix e;
      container root { leaf v { type string; must ""; } }
    }`);
    const tree = treeOf(schema, "urn:empty", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      elementNamed(tree, "v"),
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.pending).toBeUndefined();
  });
});

describe("constraint evaluator coverage: when holder arms", () => {
  it("evaluates a root-carried when against the root element itself", async () => {
    const schema = await compile(`module rootown {
      yang-version 1.1;
      namespace "urn:rootown"; prefix ro;
      container root {
        when "count(.) >= 0";
        leaf v { type string; }
      }
    }`);
    const tree = treeOf(schema, "urn:rootown", "<v>x</v>");
    const items = createConstraintEvaluator(schema).evaluateNode(
      tree.document.documentElement!,
    );
    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe("when");
    expect(items[0]?.status).toBe("met");
  });
});

describe("constraint evaluator coverage: compileModuleExpression arms", () => {
  it("defaults the document to the module when none is given", async () => {
    const schema = await compile(`module defaults {
      yang-version 1.1;
      namespace "urn:defaults"; prefix d;
      container root { leaf v { type string; } }
    }`);
    expect(
      compileModuleExpression(schema, "defaults", "count(node) >= 0"),
    ).toBeDefined();
  });

  it("returns undefined for a document that is not part of the schema", async () => {
    const schema = await compile(`module bogus {
      yang-version 1.1;
      namespace "urn:bogus"; prefix bo;
      container root { leaf v { type string; } }
    }`);
    expect(
      compileModuleExpression(
        schema,
        "bogus",
        "count(node) >= 0",
        "not-a-document",
      ),
    ).toBeUndefined();
  });
});
