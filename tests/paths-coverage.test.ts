/**
 * Scoped branch coverage for src/restconf/paths.ts — arms left below 90%.
 * Hand-built layers cover what YANG cannot express (ambiguous schemaChild,
 * cross-module key refs, ambiguous findSchemaListNode); everything else
 * compiles a real fixture.
 */
import { describe, expect, it } from "vitest";
import {
  buildRestconfFields,
  compileYangModules,
  createRestconfActionRequest,
  createRestconfAddRequest,
  createRestconfDatastoreRequest,
  createRestconfGetRequest,
  createRestconfListingRequest,
  createRestconfRpcRequest,
  nodeToRestconfDataPath,
  nodeToXPath,
  parseRestconfDataPath,
  parseYang,
  readRestconfData,
  readRestconfListEntries,
  readRestconfRpcOutput,
  resolveModuleSet,
} from "../src/index.js";
import { findSchemaListNode } from "../src/restconf/paths.js";
import type { YangModule, YangStatement } from "../src/yang/ast.js";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../src/yang/compiler.js";
import type { FormRpcOperation } from "../src/forms/form-model.js";

const LOC = { offset: 0, line: 1, column: 1 };

const PV = `module pv { yang-version 1.1; namespace "urn:pv"; prefix p;
  container top {
    container sub { leaf x { type string; } }
    list items { key "flag slot"; leaf flag { type boolean; } leaf slot { type decimal64 { fraction-digits 2; } } }
    leaf-list notes { type string; }
  }
}`;

async function pvSchema() {
  return compileYangModules(
    await resolveModuleSet([parseYang(PV)], {
      async loadModule() {
        return undefined;
      },
    }),
  );
}

const ctxWithPrefix = (): YangModule => ({
  keyword: "module",
  argument: "m",
  children: [{ keyword: "prefix", argument: "p", children: [], location: LOC }],
  location: LOC,
});

const ctxNoPrefix = (): YangModule => ({
  keyword: "module",
  argument: "m",
  children: [],
  location: LOC,
});

const node = (over: Partial<CompiledSchemaNode>): CompiledSchemaNode =>
  ({
    kind: "container",
    name: "n",
    module: "m",
    namespace: "urn:m",
    declaredIn: "m",
    path: "/m:n",
    config: true,
    keys: [],
    typedefChain: [],
    typedefChainModules: [],
    must: [],
    whenConstraints: [],
    whenHolders: [],
    ifFeatures: [],
    featureRequirements: [],
    properties: {},
    deviations: [],
    source: { keyword: "container", children: [], location: LOC },
    children: [],
    ...over,
  }) as CompiledSchemaNode;

const schemaWith = (...roots: CompiledSchemaNode[]): CompiledYangSchema =>
  ({ roots }) as unknown as CompiledYangSchema;

const rpcOp = (over: Partial<FormRpcOperation> = {}): FormRpcOperation => ({
  kind: "rpc",
  name: "go",
  module: "m",
  parentPath: [],
  label: "go",
  hasInput: false,
  hasOutput: false,
  inputFields: [],
  outputFields: [],
  source: { keyword: "rpc", children: [], location: LOC } as YangStatement,
  ...over,
});

describe("nodeToXPath arms", () => {
  it("returns '/' for an empty path", () => {
    expect(nodeToXPath(ctxWithPrefix(), [])).toBe("/");
  });

  it("throws when the context module has no prefix statement", () => {
    expect(() =>
      nodeToXPath(ctxNoPrefix(), [{ module: "m", name: "n" }]),
    ).toThrow(/has no prefix/);
  });

  it("concatenates a value carrying both quote kinds", () => {
    const result = nodeToXPath(ctxWithPrefix(), [
      {
        module: "m",
        name: "n",
        keys: [{ name: "k", value: `a'b"c` }],
      },
    ]);
    expect(result).toContain("concat(");
  });

  it("double-quotes a value carrying only a single quote", () => {
    const result = nodeToXPath(ctxWithPrefix(), [
      {
        module: "m",
        name: "n",
        keys: [{ name: "k", value: "a'b" }],
      },
    ]);
    expect(result).toContain(`[p:k="a'b"]`);
  });

  it("adds a leaf-list instance predicate", () => {
    const result = nodeToXPath(ctxWithPrefix(), [
      { module: "m", name: "l", leafListValue: "v" },
    ]);
    expect(result).toBe("/p:l[.='v']");
  });
});

describe("nodeToRestconfDataPath arms", () => {
  it("throws for a list segment carrying an empty keys array", () => {
    expect(() =>
      nodeToRestconfDataPath([{ module: "m", name: "d", keys: [] }]),
    ).toThrow(/no key values/);
  });
});

describe("parseRestconfDataPath arms", () => {
  it("returns [] for a bare datastore resource and a bare data resource", async () => {
    const schema = await pvSchema();
    expect(
      parseRestconfDataPath(
        "/restconf/ds/ietf-datastores:running/data",
        schema,
      ),
    ).toEqual([]);
    expect(parseRestconfDataPath("/restconf/data", schema)).toEqual([]);
  });

  it("refuses a path that is neither data nor datastore", async () => {
    const schema = await pvSchema();
    expect(() => parseRestconfDataPath("/restconf/bogus", schema)).toThrow(
      /not a RESTCONF data path/,
    );
  });

  it("decodes boolean and decimal key values", async () => {
    const schema = await pvSchema();
    const trueSeg = await parseRestconfDataPath(
      "/restconf/data/pv:top/items=true,1.5",
      schema,
    );
    expect(trueSeg[1]!.keys).toEqual([
      { name: "flag", value: true },
      { name: "slot", value: 1.5 },
    ]);
    const falseSeg = await parseRestconfDataPath(
      "/restconf/data/pv:top/items=false,2.5",
      schema,
    );
    expect(falseSeg[1]!.keys![0]).toEqual({ name: "flag", value: false });
    const fallthrough = await parseRestconfDataPath(
      "/restconf/data/pv:top/items=maybe,2.5",
      schema,
    );
    expect(fallthrough[1]!.keys![0]).toEqual({ name: "flag", value: "maybe" });
  });

  it("throws for a list segment without key values", async () => {
    const schema = await pvSchema();
    expect(() =>
      parseRestconfDataPath("/restconf/data/pv:top/items", schema),
    ).toThrow(/requires key values/);
  });

  it("throws for a leaf-list segment without a value", async () => {
    const schema = await pvSchema();
    expect(() =>
      parseRestconfDataPath("/restconf/data/pv:top/notes", schema),
    ).toThrow(/Leaf-list .* requires a value/);
  });

  it("throws for a non-list segment carrying a value", async () => {
    const schema = await pvSchema();
    expect(() =>
      parseRestconfDataPath("/restconf/data/pv:top=x", schema),
    ).toThrow(/does not carry a value/);
  });

  it("throws for an empty node name and for an absent node", async () => {
    const schema = await pvSchema();
    expect(() => parseRestconfDataPath("/restconf/data/pv:", schema)).toThrow(
      /Empty node name/,
    );
    expect(() =>
      parseRestconfDataPath("/restconf/data/pv:ghost", schema),
    ).toThrow(/No schema node/);
  });
});

describe("buildRestconfFields arms", () => {
  it("refuses an empty selection and a dangling sub-selector", () => {
    expect(() => buildRestconfFields([""])).toThrow(/Invalid fields selection/);
    expect(() => buildRestconfFields(["genre/"])).toThrow(
      /Invalid fields selection/,
    );
  });

  it("refuses expressions nested past the depth cap", () => {
    expect(() => buildRestconfFields(["a(b(c(d(e(f(g(h(i(j)))))))))"])).toThrow(
      /Invalid fields selection/,
    );
  });
});

describe("query parameter arms", () => {
  const PATH = [{ module: "m", name: "top" }] as const;

  it("refuses a filter carrying a control character", () => {
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { filter: "/m:top\x01" }),
    ).toThrow(/filter/);
  });

  it("refuses a point carrying a control character", () => {
    expect(() =>
      createRestconfAddRequest(
        PATH,
        { module: "m", name: "item", data: { v: 1 } },
        "/restconf",
        { insert: "before", point: "/m:top\x01" },
      ),
    ).toThrow(/point/);
  });

  it("refuses a non-boolean with-origin", () => {
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", {
        "with-origin": "yes" as never,
      }),
    ).toThrow(/with-origin/);
  });

  it("omits a false with-origin from the rendered query", () => {
    const request = createRestconfGetRequest(PATH, "/restconf", {
      "with-origin": false,
    });
    expect(request.path).toBe("/restconf/data/m:top");
  });

  it("lets vendor parameters ride an RPC request untouched", () => {
    const request = createRestconfRpcRequest(rpcOp(), undefined, "/restconf", {
      "x-vendor": "yes",
    });
    expect(request.path).toBe("/restconf/operations/m:go?x-vendor=yes");
  });
});

describe("datastore request arms", () => {
  it("refuses with-origin on a non-GET datastore request", () => {
    expect(() =>
      createRestconfDatastoreRequest(
        "HEAD",
        "ietf-datastores:operational",
        [],
        undefined,
        { "with-origin": true },
      ),
    ).toThrow(/only valid on GET/);
  });

  it("refuses a body-less body method, a body on a non-body method, and a targetless PUT", () => {
    expect(() =>
      createRestconfDatastoreRequest("POST", "ietf-datastores:running", []),
    ).toThrow(/requires a data resource body/);
    expect(() =>
      createRestconfDatastoreRequest(
        "HEAD",
        "ietf-datastores:operational",
        [],
        { module: "m", name: "x", data: {} },
      ),
    ).toThrow(/does not accept a data resource body/);
    expect(() =>
      createRestconfDatastoreRequest("PUT", "ietf-datastores:intended", [], {
        module: "m",
        name: "x",
        data: {},
      }),
    ).toThrow(/requires a target data resource/);
  });
});

describe("data envelope arms", () => {
  const PATH = [{ module: "m", name: "top" }] as const;

  it("refuses a resource without a module/name and one without data", () => {
    expect(() =>
      createRestconfAddRequest(PATH, {
        module: "",
        name: "item",
        data: { v: 1 },
      }),
    ).toThrow(/module and name/);
    expect(() =>
      createRestconfAddRequest(PATH, {
        module: "m",
        name: "item",
        data: undefined as never,
      }),
    ).toThrow(/data is required/);
  });
});

describe("listing request arms", () => {
  it("refuses a parent path naming an absent node", async () => {
    const schema = await pvSchema();
    expect(() =>
      createRestconfListingRequest(
        [{ module: "pv", name: "ghost" }],
        "items",
        schema,
      ),
    ).toThrow(/No schema node/);
  });

  it("names the datastore resource in the error for a top-level list miss", async () => {
    const schema = await pvSchema();
    expect(() => createRestconfListingRequest([], "nope", schema)).toThrow(
      /\{\+restconf\}\/data/,
    );
  });

  it("refuses a non-list child of the parent", async () => {
    const schema = await pvSchema();
    expect(() =>
      createRestconfListingRequest(
        [{ module: "pv", name: "top" }],
        "sub",
        schema,
      ),
    ).toThrow(/not a list/);
  });

  it("module-qualifies a key defined in a module other than the list", () => {
    const schema = schemaWith(
      node({
        name: "top",
        module: "probe",
        children: [
          node({
            name: "items",
            module: "probe",
            kind: "list",
            keys: ["id"],
            children: [node({ name: "id", module: "other", kind: "leaf" })],
          }),
        ],
      }),
    );
    const request = createRestconfListingRequest(
      [{ module: "probe", name: "top" }],
      "items",
      schema,
    );
    expect(request.path).toContain("other%3Aid");
  });
});

describe("findSchemaListNode arms", () => {
  it("refuses an ambiguous list name", () => {
    const schema = schemaWith(
      node({ name: "items", module: "a" }),
      node({ name: "items", module: "b" }),
    );
    expect(() => findSchemaListNode(schema, "items")).toThrow(/ambiguous/);
  });

  it("refuses a non-list node", () => {
    const schema = schemaWith(
      node({ name: "thing", module: "a", kind: "container" }),
    );
    expect(() => findSchemaListNode(schema, "thing")).toThrow(/not a list/);
  });
});

describe("readRestconfListEntries arms", () => {
  it("skips non-object top-level values while hunting the member", async () => {
    const schema = await pvSchema();
    expect(
      readRestconfListEntries(
        { "pv:top": "scalar", "pv:other": { items: [] } },
        "items",
        schema,
      ),
    ).toEqual([]);
  });

  it("refuses a non-object body and a non-array member", async () => {
    const schema = await pvSchema();
    expect(() => readRestconfListEntries("nope", "items", schema)).toThrow(
      /not an object/,
    );
    expect(() =>
      readRestconfListEntries(
        { "pv:top": { items: "scalar" } },
        "items",
        schema,
      ),
    ).toThrow(/not an array/);
  });

  it("maps an explicit null key leaf to incomplete, never repaired", async () => {
    const schema = await pvSchema();
    const entries = readRestconfListEntries(
      { "pv:top": { items: [{ "pv:flag": null, "pv:slot": 1.5 }] } },
      "items",
      schema,
    );
    expect(entries).toEqual([{ keys: [undefined, 1.5], status: "incomplete" }]);
  });
});

describe("readRestconfData arms", () => {
  it("returns undefined for a non-object response", () => {
    expect(readRestconfData(null, "m", "x")).toBeUndefined();
    expect(readRestconfData([1], "m", "x")).toBeUndefined();
    expect(readRestconfData({ "m:x": 42 }, "m", "x")).toBe(42);
  });
});

describe("action request arms", () => {
  it("refuses a non-action operation", () => {
    expect(() => createRestconfActionRequest(rpcOp(), [])).toThrow(
      /use createRestconfRpcRequest/,
    );
  });

  it("names <module root> when the action has no ancestors", () => {
    const action = rpcOp({ kind: "action", parentPath: [] });
    expect(() =>
      createRestconfActionRequest(action, [{ module: "m", name: "ghost" }]),
    ).toThrow(/<module root>/);
  });
});

describe("readRestconfRpcOutput arms", () => {
  it("returns undefined without output and for a non-object response", () => {
    expect(
      readRestconfRpcOutput(rpcOp({ hasOutput: false }), { "m:output": {} }),
    ).toBeUndefined();
    const withOutput = rpcOp({ hasOutput: true });
    expect(readRestconfRpcOutput(withOutput, null)).toBeUndefined();
    expect(readRestconfRpcOutput(withOutput, [1])).toBeUndefined();
  });
});
