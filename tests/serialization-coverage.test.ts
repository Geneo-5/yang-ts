import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import {
  COMPILED_SCHEMA_FORMAT,
  CompiledSchemaFormatError,
  deserializeCompiledSchema,
  serializeCompiledSchema,
} from "../src/yang/serialization.js";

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

/** Serialized → JSON text → parsed: the byte-level shape a browser would load. */
function asLoaded(schema: ReturnType<typeof compileYangModules>) {
  return JSON.parse(JSON.stringify(serializeCompiledSchema(schema)));
}

function expectFormatError(
  payload: unknown,
  code: CompiledSchemaFormatError["code"],
  messagePart?: string,
) {
  try {
    deserializeCompiledSchema(payload);
  } catch (error) {
    expect(error).toBeInstanceOf(CompiledSchemaFormatError);
    expect((error as CompiledSchemaFormatError).code).toBe(code);
    if (messagePart) {
      expect((error as CompiledSchemaFormatError).message).toContain(
        messagePart,
      );
    }
    return;
  }
  throw new Error(`expected a ${code} deserialization error`);
}

const FACTORY = `module factory { yang-version 1.1;
  namespace "urn:factory"; prefix f;
  container line { leaf transport { type string; } }
  rpc drain { input { leaf force { type boolean; } } }
}`;

describe("serialization coverage: serialize-side arms", () => {
  it("refuses non-object schemas outright", () => {
    for (const bad of [null, [], 42]) {
      try {
        serializeCompiledSchema(bad as never);
        throw new Error("expected a structure error");
      } catch (error) {
        expect(error).toBeInstanceOf(CompiledSchemaFormatError);
        expect((error as CompiledSchemaFormatError).code).toBe("structure");
        expect((error as CompiledSchemaFormatError).message).toContain(
          "Expected a CompiledYangSchema object",
        );
      }
    }
  });

  it("names symbols, bigints and custom-prototype objects in the refusal", async () => {
    const schema = await compile(FACTORY);
    class Foo {}
    try {
      serializeCompiledSchema(new Foo() as never);
      throw new Error("expected an unsupported-value error");
    } catch (error) {
      expect((error as CompiledSchemaFormatError).code).toBe(
        "unsupported-value",
      );
      expect((error as CompiledSchemaFormatError).message).toContain(
        "the schema holds a Foo instance",
      );
    }
    const withSymbol = asLoaded(schema);
    withSymbol.schema.roots[0].poison = Symbol("x");
    try {
      serializeCompiledSchema(withSymbol.schema);
      throw new Error("expected an unsupported-value error");
    } catch (error) {
      expect((error as CompiledSchemaFormatError).message).toContain(
        "a symbol",
      );
    }
    const withBigint = asLoaded(schema);
    withBigint.schema.roots[0].poison = BigInt(1);
    try {
      serializeCompiledSchema(withBigint.schema);
      throw new Error("expected an unsupported-value error");
    } catch (error) {
      expect((error as CompiledSchemaFormatError).message).toContain(
        "a bigint",
      );
    }
  });

  it("carries null values but refuses undefined array items", async () => {
    const schema = await compile(FACTORY);
    const withNull = asLoaded(schema);
    withNull.schema.diagnostics = null;
    const payload = serializeCompiledSchema(withNull.schema);
    expect(payload.schema.diagnostics).toBeNull();
    const withUndefined = asLoaded(schema);
    withUndefined.schema.roots = [undefined];
    try {
      serializeCompiledSchema(withUndefined.schema);
      throw new Error("expected an unsupported-value error");
    } catch (error) {
      expect((error as CompiledSchemaFormatError).code).toBe(
        "unsupported-value",
      );
      expect((error as CompiledSchemaFormatError).message).toContain(
        "roots[0]",
      );
    }
  });

  it("silently drops undefined object properties", async () => {
    const schema = await compile(FACTORY);
    const broken = asLoaded(schema);
    const root = broken.schema.roots[0];
    root.poison = undefined;
    const payload = serializeCompiledSchema(broken.schema);
    expect("poison" in payload.schema.roots[0]!).toBe(false);
  });
});

describe("serialization coverage: envelope and primitive arms", () => {
  it("names the missing version in the refusal", async () => {
    const schema = await compile(FACTORY);
    const payload = serializeCompiledSchema(schema);
    expectFormatError(
      { format: COMPILED_SCHEMA_FORMAT, schema: payload.schema },
      "version",
      "missing",
    );
  });

  it("describes primitive values in string refusals", async () => {
    const schema = await compile(FACTORY);
    const broken = asLoaded(schema);
    broken.schema.roots[0].name = 42;
    expectFormatError(broken, "structure", "the number 42");
  });

  it("describes DOM nodes and exotic objects without a nodeName", async () => {
    const schema = await compile(FACTORY);
    const domless = asLoaded(schema);
    domless.schema.roots[0].name = { nodeType: 1 };
    expectFormatError(domless, "structure", "a DOM node");
    const exotic = asLoaded(schema);
    exotic.schema.roots[0].name = {};
    expectFormatError(exotic, "structure", "an exotic object");
  });
});

describe("serialization coverage: node-level refusals", () => {
  async function payload() {
    return asLoaded(await compile(FACTORY));
  }

  it("refuses non-array string collections and statement chains", async () => {
    const broken = await payload();
    broken.schema.roots[0].keys = "nope";
    expectFormatError(broken, "structure", "expected an array of strings");
    const broken2 = await payload();
    broken2.schema.roots[0].typedefChain = "nope";
    expectFormatError(broken2, "structure", "expected an array of statements");
  });

  it("refuses malformed locations", async () => {
    const broken = await payload();
    broken.schema.roots[0].source.location = "nope";
    expectFormatError(broken, "structure", "location must be an object");
    const broken2 = await payload();
    broken2.schema.roots[0].source.location = {
      offset: "x",
      line: 1,
      column: 2,
    };
    expectFormatError(
      broken2,
      "structure",
      "location needs numeric offset, line and column",
    );
  });

  it("refuses malformed source statements", async () => {
    const broken = await payload();
    broken.schema.roots[0].source = "nope";
    expectFormatError(broken, "structure", "expected a statement object");
    const broken2 = await payload();
    broken2.schema.roots[0].source = {
      keyword: 42,
      children: [],
      location: { offset: 0, line: 1, column: 1 },
    };
    expectFormatError(broken2, "structure", "keyword must be a string");
    const broken3 = await payload();
    broken3.schema.roots[0].source = { keyword: "container", children: [] };
    expectFormatError(broken3, "structure", "location is required");
  });

  it("refuses non-object nodes and non-boolean configs", async () => {
    const broken = await payload();
    broken.schema.roots = ["nope"];
    expectFormatError(broken, "structure", "expected a schema node object");
    const broken2 = await payload();
    broken2.schema.roots[0].config = "yes";
    expectFormatError(broken2, "structure", "config must be a boolean");
  });

  it("refuses non-array feature requirements", async () => {
    const broken = await payload();
    broken.schema.roots[0].featureRequirements = "nope";
    expectFormatError(
      broken,
      "structure",
      "featureRequirements must be an array",
    );
  });
});

describe("serialization coverage: operation and module refusals", () => {
  async function payload() {
    return asLoaded(await compile(FACTORY));
  }

  it("refuses non-array operation data and unknown operation kinds", async () => {
    const broken = await payload();
    broken.schema.operations[0].data = "nope";
    expectFormatError(broken, "structure", "expected an array of schema nodes");
    const broken2 = await payload();
    broken2.schema.operations[0].kind = "widget";
    expectFormatError(broken2, "structure", "unknown operation kind");
    const broken3 = await payload();
    broken3.schema.operations[0].schemaPath = "nope";
    expectFormatError(broken3, "structure", "schemaPath must be an array");
  });

  it("refuses modules that are not module statements and modules without a name", async () => {
    const broken = await payload();
    broken.schema.modules = [
      {
        keyword: "container",
        argument: "x",
        children: [],
        location: { offset: 0, line: 1, column: 1 },
      },
    ];
    expectFormatError(
      broken,
      "structure",
      "expected a module or submodule statement",
    );
    const broken2 = await payload();
    broken2.schema.modules = [
      {
        keyword: "module",
        children: [],
        location: { offset: 0, line: 1, column: 1 },
      },
    ];
    expectFormatError(broken2, "structure", "module name is required");
  });

  it("refuses non-array top-level collections", async () => {
    for (const key of [
      "operations",
      "identities",
      "diagnostics",
      "modules",
      "submodules",
    ]) {
      const broken = await payload();
      broken.schema[key] = "nope";
      expectFormatError(broken, "structure", `schema: ${key} must be an array`);
    }
  });
});

describe("serialization coverage: real revived shapes", () => {
  it("revives mount-point nodes and their index", async () => {
    const schema = await compile(
      `module mounted { yang-version 1.1; namespace "urn:mounted"; prefix m; container root { mount-point "root"; leaf name { type string; } } }`,
    );
    expect(schema.mountPoints["mounted:root"]).toHaveLength(1);
    const revived = deserializeCompiledSchema(asLoaded(schema));
    expect(revived).toEqual(schema);
    expect(revived.roots[0]!.mountPoint?.argument).toBe("root");
    expect(Object.keys(revived.mountPoints)).toEqual(["mounted:root"]);
    expect(revived.mountPoints["mounted:root"]![0]!.name).toBe("root");
  });

  it("revives feature-disabled enum values", async () => {
    const schema = await compile(
      `module gated { yang-version 1.1; namespace "urn:gated"; prefix g; feature advanced; typedef base-enum { type enumeration { enum manual; enum turbo { if-feature advanced; } } } container c { leaf mode { type base-enum; } } }`,
      { enabledFeatures: new Set() },
    );
    const leaf = schema.roots[0]!.children[0]!;
    expect(leaf.featureDisabledValues).toEqual(["turbo"]);
    const revived = deserializeCompiledSchema(asLoaded(schema));
    expect(revived).toEqual(schema);
    expect(revived.roots[0]!.children[0]!.featureDisabledValues).toEqual([
      "turbo",
    ]);
  });

  it("derives parentSchemaPath for nested actions", async () => {
    const schema = await compile(
      `module nested { yang-version 1.1; namespace "urn:nested"; prefix n; container c { action a { input { leaf x { type string; } } } } }`,
    );
    expect(schema.operations).toHaveLength(1);
    expect(schema.operations[0]!.schemaPath).toHaveLength(2);
    const revived = deserializeCompiledSchema(asLoaded(schema));
    expect(revived).toEqual(schema);
    expect(revived.operations[0]!.parentSchemaPath).toEqual([
      { module: "nested", name: "c" },
    ]);
  });

  it("revives diagnostics from a broken compilation", async () => {
    const schema = await compile(
      `module broken { yang-version 1.1; namespace "urn:broken"; prefix b; container c { leaf l { type widget; } } }`,
    );
    expect(schema.diagnostics.length).toBeGreaterThan(0);
    const revived = deserializeCompiledSchema(asLoaded(schema));
    expect(revived).toEqual(schema);
    expect(revived.diagnostics).toEqual(schema.diagnostics);
  });

  it("treats a missing mountPoints block as an empty index", async () => {
    const schema = await compile(FACTORY);
    const payload = asLoaded(schema);
    delete payload.schema.mountPoints;
    const revived = deserializeCompiledSchema(payload);
    expect(revived.mountPoints).toEqual({});
  });
});
