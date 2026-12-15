import { DOMParser } from "@xmldom/xmldom";
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  createRestconfGetRequest,
  createRestconfRpcRequest,
  documentToYangJson,
  formInputToRestconfBody,
  formPathToYangPathSegments,
  formValuesToRestconfBody,
  nodeToRestconfDataPath,
  parseYang,
  resolveModuleSet,
  validateDataTree,
  yangJsonToDocument,
} from "../src/index.js";
import { createFormModel } from "../src/index.js";
import type { FormModel } from "../src/forms/form-model.js";

const PROBE = `module probe { yang-version 1.1;
  namespace "urn:probe"; prefix p;
  typedef my-int { type int64; }
  typedef my-dec { type decimal64 { fraction-digits 2; } }
  container top {
    leaf i8 { type int8; }
    leaf i64 { type my-int; }
    leaf dec { type my-dec; }
    leaf b { type boolean; }
    leaf bits { type bits { bit a; bit b; } }
    leaf emp { type empty; }
    leaf-list tags { type string; }
    list items { key k; leaf k { type string; } leaf v { type uint32; } }
  }
}`;

const OVEN = `module oven { yang-version 1.1;
  namespace "urn:oven"; prefix o;
  rpc insert-food {
    input {
      leaf time { type uint32; }
      leaf kind { type string; }
    }
  }
}`;

async function probeModel(): Promise<FormModel> {
  const set = await resolveModuleSet([parseYang(PROBE)], {
    async loadModule() {
      return undefined;
    },
  });
  expect(set.diagnostics).toEqual([]);
  return createFormModel(parseYang(PROBE));
}

async function ovenModel(): Promise<FormModel> {
  return createFormModel(parseYang(OVEN));
}

const emptyDoc = (): Document =>
  new DOMParser().parseFromString(
    "<placeholder/>",
    "application/xml",
  ) as unknown as Document;

describe("form values → RESTCONF bodies (§195)", () => {
  it("encodes scalars with the RFC 7951 conventions shared with documentToYangJson", async () => {
    const model = await probeModel();
    const body = formValuesToRestconfBody(model, {
      "/top/i8": 7,
      "/top/i64": "1234567890123",
      "/top/dec": "7.25",
      "/top/b": "true",
      "/top/bits": ["a", "b"],
      "/top/emp": true,
      "/top/tags": ["one", "two"],
    });
    expect(body).toEqual({
      "probe:top": {
        i8: 7,
        i64: "1234567890123",
        dec: "7.25",
        b: true,
        bits: "a b",
        emp: [null],
        tags: ["one", "two"],
      },
    });
    // Values absent from the map are omitted, never defaulted.
    const partial = formValuesToRestconfBody(model, { "/top/i8": 7 });
    expect(partial).toEqual({ "probe:top": { i8: 7 } });
  });

  it("expands list entries from ordered value records", async () => {
    const model = await probeModel();
    const body = formValuesToRestconfBody(model, {
      "/top/items[*]": [
        { "/top/items[*]/k": "first", "/top/items[*]/v": 1 },
        { "/top/items[*]/k": "second", "/top/items[*]/v": 2 },
      ],
    });
    expect(body).toEqual({
      "probe:top": {
        items: [
          { k: "first", v: 1 },
          { k: "second", v: 2 },
        ],
      },
    });
  });

  it("round trips form values through JSON ↔ document and validates", async () => {
    const model = await probeModel();
    const set = await resolveModuleSet([parseYang(PROBE)], {
      async loadModule() {
        return undefined;
      },
    });
    const schema = compileYangModules(set);
    expect(schema.diagnostics).toEqual([]);
    const values = {
      "/top/i8": 7,
      "/top/i64": "1234567890123",
      "/top/b": true,
      "/top/bits": ["a", "b"],
      "/top/emp": true,
      "/top/tags": ["one", "two"],
      "/top/items[*]": [{ "/top/items[*]/k": "first", "/top/items[*]/v": 1 }],
    };
    const body = formValuesToRestconfBody(model, values);
    const document = yangJsonToDocument(schema, body, { document: emptyDoc() });
    const result = validateDataTree(schema, document);
    expect(result.status).toBe("valid");
    expect(result.issues).toEqual([]);
    expect(documentToYangJson(schema, document)).toEqual(body);
  });

  it("builds the RPC input body the createRestconfRpcRequest wrapper expects", async () => {
    const model = await ovenModel();
    const operation = model.operations[0]!;
    const input = formInputToRestconfBody(operation, {
      "/insert-food/input/time": 1700,
      "/insert-food/input/kind": "bagel",
    });
    expect(input).toEqual({ time: 1700, kind: "bagel" });
    const request = createRestconfRpcRequest(operation, input);
    expect(request.body).toEqual({
      "oven:input": { time: 1700, kind: "bagel" },
    });
    expect(request.method).toBe("POST");
  });

  it("maps form paths to YangPathSegment paths that match the request builders", async () => {
    const segments = formPathToYangPathSegments("/top/items[*]/v", "probe", {
      listKeys: [{ k: "first" }],
    });
    expect(segments).toEqual([
      { name: "top", module: "probe" },
      { name: "items", module: "probe", keys: [{ name: "k", value: "first" }] },
      { name: "v", module: "probe" },
    ]);
    const listEntry = formPathToYangPathSegments("/top/items[*]", "probe", {
      listKeys: [{ k: "first" }],
    });
    expect(createRestconfGetRequest(listEntry).path).toBe(
      nodeToRestconfDataPath(segments.slice(0, 2)),
    );
    const parent = formPathToYangPathSegments("/top/items[*]/", "probe", {
      listKeys: [{ k: "first" }],
    });
    expect(createRestconfGetRequest(parent).path).toBe(
      createRestconfGetRequest(listEntry).path,
    );
    const leafList = formPathToYangPathSegments("/top/tags", "probe", {
      leafListValue: "one",
    });
    expect(leafList[leafList.length - 1]).toEqual({
      name: "tags",
      module: "probe",
      leafListValue: "one",
    });
  });

  it("refuses list segments whose key values are missing", async () => {
    expect(() =>
      formPathToYangPathSegments("/top/items[*]/v", "probe", { listKeys: [] }),
    ).toThrowError(/items/);
    expect(() =>
      formPathToYangPathSegments("/top/items[*]/v", "probe"),
    ).toThrowError(/items/);
  });
});

const NEST = `module nest { yang-version 1.1;
  namespace "urn:nest"; prefix n;
  container top {
    container inner {
      leaf deep { type string; }
    }
    leaf outer { type string; }
  }
}`;

const SELF = `module self { yang-version 1.1;
  namespace "urn:self"; prefix s;
  leaf lonely { type string; }
}`;

const TOPLIST = `module toplist { yang-version 1.1;
  namespace "urn:toplist"; prefix t;
  list widgets { key wname; leaf wname { type string; } leaf wnum { type uint32; } }
}`;

describe("form values → RESTCONF bodies — edge arms", () => {
  it("encodes edge scalar arms: string bits, false booleans, numeric strings, NaN, objects, scalar leaf-lists", async () => {
    const model = await probeModel();
    const body = formValuesToRestconfBody(model, {
      "/top/bits": "a b",
      "/top/b": "false",
      "/top/i8": "7",
      "/top/tags": "one",
    });
    expect(body).toEqual({
      "probe:top": {
        bits: "a b",
        b: false,
        i8: 7,
        tags: ["one"],
      },
    });
    // Boolean false as a real boolean takes the same arm.
    expect(formValuesToRestconfBody(model, { "/top/b": false })).toEqual({
      "probe:top": { b: false },
    });
    // A non-numeric string for a number type keeps the text form.
    expect(formValuesToRestconfBody(model, { "/top/i8": "abc" })).toEqual({
      "probe:top": { i8: "abc" },
    });
    // A value that is neither string, number nor boolean is omitted entirely.
    expect(formValuesToRestconfBody(model, { "/top/i8": { x: 1 } })).toEqual({
      "probe:top": {},
    });
    // Any other text for a boolean keeps the text form.
    expect(formValuesToRestconfBody(model, { "/top/b": "yes" })).toEqual({
      "probe:top": { b: "yes" },
    });
  });

  it("nests nested containers under their parent", async () => {
    const model = createFormModel(parseYang(NEST));
    expect(
      formValuesToRestconfBody(model, {
        "/top/inner/deep": "d",
        "/top/outer": "o",
      }),
    ).toEqual({ "nest:top": { outer: "o", inner: { deep: "d" } } });
  });

  it("encodes a top-level leaf as the data resource itself", async () => {
    const model = createFormModel(parseYang(SELF));
    expect(formValuesToRestconfBody(model, { "/lonely": "x" })).toEqual({
      "self:lonely": "x",
    });
    // Absent value → nothing rides, but the resource is still acknowledged.
    expect(formValuesToRestconfBody(model, {})).toEqual({});
  });

  it("encodes a top-level list directly and refuses malformed entries", async () => {
    const model = createFormModel(parseYang(TOPLIST));
    expect(
      formValuesToRestconfBody(model, {
        "/widgets[*]": [{ "/widgets[*]/wname": "a", "/widgets[*]/wnum": 1 }],
      }),
    ).toEqual({ "toplist:widgets": [{ wname: "a", wnum: 1 }] });
    // Nothing submitted → acknowledged, omitted.
    expect(formValuesToRestconfBody(model, {})).toEqual({});
    expect(() =>
      formValuesToRestconfBody(model, { "/widgets[*]": "oops" }),
    ).toThrow(/must be an array/);
    expect(() =>
      formValuesToRestconfBody(model, { "/widgets[*]": ["oops"] }),
    ).toThrow(/must be a record/);
    expect(() =>
      formValuesToRestconfBody(model, { "/widgets[*]": [null] }),
    ).toThrow(/must be a record/);
    expect(() =>
      formValuesToRestconfBody(model, { "/widgets[*]": [[]] }),
    ).toThrow(/must be a record/);
  });

  it("returns an empty body when the model carries no data fields", async () => {
    const model = await ovenModel();
    expect(
      formValuesToRestconfBody(model, { "/insert-food/input/time": 1 }),
    ).toEqual({});
  });

  it("qualifies with the model module when topModules is absent", async () => {
    const model = createFormModel(parseYang(PROBE), { module: "probe" });
    expect(formValuesToRestconfBody(model, { "/top/i8": 7 })).toEqual({
      "probe:top": { i8: 7 },
    });
  });

  it("refuses malformed list values under a container", async () => {
    const model = await probeModel();
    expect(() =>
      formValuesToRestconfBody(model, { "/top/items[*]": "oops" }),
    ).toThrow(/must be an array/);
    expect(() =>
      formValuesToRestconfBody(model, { "/top/items[*]": ["oops"] }),
    ).toThrow(/must be a record/);
  });

  it("refuses key records with no values", () => {
    expect(() =>
      formPathToYangPathSegments("/top/items[*]/v", "probe", {
        listKeys: [{}],
      }),
    ).toThrow(/no key values/);
  });
});
