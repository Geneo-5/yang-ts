/**
 * 10.1.5 — server errors to field paths: restconfErrorToFieldPath maps an
 * RFC 8040 §7 `error-path` (an instance-identifier) back to the form field
 * it targets, plus the list entries descended, or returns undefined.
 */
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  createFormModel,
  parseYang,
  restconfErrorToFieldPath,
  resolveModuleSet,
} from "../src/index.js";

const SHOP = `module shop { yang-version 1.1; namespace "urn:shop"; prefix s;
  container catalog {
    list artist { key name; leaf name { type string; }
      leaf bio { type string; }
      leaf-list tags { type string; }
      list album { key title; leaf title { type string; } leaf year { type uint16; } }
    }
  }
}`;

const compile = async () =>
  compileYangModules(
    await resolveModuleSet([parseYang(SHOP)], {
      async loadModule() {
        return undefined;
      },
    }),
  );

describe("restconfErrorToFieldPath (10.1.5)", () => {
  it("maps an error-path to the targeted field and the list entry descended", async () => {
    const model = createFormModel(await compile());
    const target = restconfErrorToFieldPath(
      model,
      "/s:catalog/s:artist[name='Foo Fighters']/s:bio",
    );
    expect(target).toEqual({
      fieldPath: "/catalog/artist[*]/bio",
      listEntries: [
        {
          module: "shop",
          name: "artist",
          keys: [{ name: "name", value: "Foo Fighters" }],
        },
      ],
    });
  });

  it("strips the RFC 8040 §7 example prefix and descends multiple lists", async () => {
    const model = createFormModel(await compile());
    const target = restconfErrorToFieldPath(
      model,
      "/rc:restconf/rc:data/s:catalog/s:artist[name='A']/s:album[title='B']/s:year",
    );
    expect(target).toEqual({
      fieldPath: "/catalog/artist[*]/album[*]/year",
      listEntries: [
        {
          module: "shop",
          name: "artist",
          keys: [{ name: "name", value: "A" }],
        },
        {
          module: "shop",
          name: "album",
          keys: [{ name: "title", value: "B" }],
        },
      ],
    });
  });

  it("unescapes doubled single quotes in predicates", async () => {
    const model = createFormModel(await compile());
    const target = restconfErrorToFieldPath(
      model,
      "/s:catalog/s:artist[name='O''Brien']/s:bio",
    );
    expect(target?.listEntries?.[0]?.keys).toEqual([
      { name: "name", value: "O'Brien" },
    ]);
  });

  it("resolves a leaf-list field, ignoring the instance predicate", async () => {
    const model = createFormModel(await compile());
    const target = restconfErrorToFieldPath(
      model,
      "/s:catalog/s:artist[name='A']/s:tags[.='red']",
    );
    expect(target?.fieldPath).toBe("/catalog/artist[*]/tags");
    expect(target?.listEntries).toHaveLength(1);
  });

  it("returns undefined for list/container endings and unparseable paths", async () => {
    const model = createFormModel(await compile());
    expect(
      restconfErrorToFieldPath(model, "/s:catalog/s:artist[name='A']"),
    ).toBeUndefined();
    expect(restconfErrorToFieldPath(model, "/s:catalog")).toBeUndefined();
    expect(restconfErrorToFieldPath(model, "")).toBeUndefined();
    expect(
      restconfErrorToFieldPath(model, "not an xpath at all!!!"),
    ).toBeUndefined();
    expect(
      restconfErrorToFieldPath(model, "/s:catalog/s:nosuch/s:bio"),
    ).toBeUndefined();
  });
});

/* Stage 14 coverage grind: error-path defensive arms. */
describe("restconfErrorToFieldPath — defensive arms", () => {
  it("strips an unprefixed restconf/data prefix by local name", async () => {
    const model = createFormModel(await compile());
    const target = restconfErrorToFieldPath(
      model,
      "/restconf/data/catalog/artist[name='A']/bio",
    );
    expect(target?.fieldPath).toBe("/catalog/artist[*]/bio");
    expect(target?.listEntries?.[0]?.keys).toEqual([
      { name: "name", value: "A" },
    ]);
  });

  it("returns undefined for a path that reduces to no segments", async () => {
    const model = createFormModel(await compile());
    expect(restconfErrorToFieldPath(model, "/")).toBeUndefined();
  });

  it("returns undefined for a segment that is not a valid local name", async () => {
    const model = createFormModel(await compile());
    expect(
      restconfErrorToFieldPath(model, "/s:catalog/123bad/s:bio"),
    ).toBeUndefined();
  });
});
