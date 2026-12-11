/**
 * 10.1.4 — inverse of the path builders: parseRestconfDataPath turns a
 * RESTCONF data-resource URI back into YangPathSegment[], and
 * parseLocationHeader does the same for a POST/PUT Location header.
 * Round-trip corpus: keys containing / , % and quotes; leaf-list values.
 */
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  nodeToRestconfDataPath,
  parseLocationHeader,
  parseRestconfDataPath,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import type { YangPathSegment } from "../src/index.js";

const compile = async (modules: readonly string[]) =>
  compileYangModules(
    await resolveModuleSet(
      modules.map((text) => parseYang(text)),
      {
        async loadModule() {
          return undefined;
        },
      },
    ),
  );

const ROUND = `module round { yang-version 1.1; namespace "urn:round"; prefix r;
  container site {
    list device { key name slot; leaf name { type string; } leaf slot { type uint32; }
      leaf serial { type string; }
      leaf-list tags { type string; }
    }
    leaf-list notes { type string; }
  }
}`;

const compileRound = () => compile([ROUND]);

describe("parseRestconfDataPath (10.1.4)", () => {
  it("round-trips a corpus of adversarial key values and leaf-list values", async () => {
    const schema = await compileRound();
    const corpus: readonly YangPathSegment[][] = [
      [
        { module: "round", name: "site" },
        {
          module: "round",
          name: "device",
          keys: [
            { name: "name", value: "a/b" },
            { name: "slot", value: 7 },
          ],
        },
      ],
      [
        { module: "round", name: "site" },
        {
          module: "round",
          name: "device",
          keys: [
            { name: "name", value: "x,y" },
            { name: "slot", value: 1 },
          ],
        },
      ],
      [
        { module: "round", name: "site" },
        {
          module: "round",
          name: "device",
          keys: [
            { name: "name", value: "100%" },
            { name: "slot", value: 2 },
          ],
        },
      ],
      [
        { module: "round", name: "site" },
        {
          module: "round",
          name: "device",
          keys: [
            { name: "name", value: "it's" },
            { name: "slot", value: 3 },
          ],
        },
      ],
      [
        { module: "round", name: "site" },
        {
          module: "round",
          name: "device",
          keys: [
            { name: "name", value: 'say "hi"' },
            { name: "slot", value: 4 },
          ],
        },
      ],
      [
        { module: "round", name: "site" },
        { module: "round", name: "notes", leafListValue: "a/b,c%" },
      ],
      [
        { module: "round", name: "site" },
        {
          module: "round",
          name: "device",
          keys: [
            { name: "name", value: "dev" },
            { name: "slot", value: 5 },
          ],
        },
        { module: "round", name: "serial" },
      ],
    ];
    for (const segments of corpus) {
      const path = nodeToRestconfDataPath(segments);
      expect(parseRestconfDataPath(path, schema)).toEqual(segments);
    }
  });

  it("accepts an absolute URL and a datastore form, and normalizes qualification to the first segment", async () => {
    const schema = await compileRound();
    const segments: YangPathSegment[] = [
      { module: "round", name: "site" },
      {
        module: "round",
        name: "device",
        keys: [
          { name: "name", value: "edge" },
          { name: "slot", value: 9 },
        ],
      },
    ];
    const path = nodeToRestconfDataPath(segments);
    expect(
      parseRestconfDataPath(`https://device.example${path}`, schema),
    ).toEqual(segments);
    expect(
      parseRestconfDataPath(
        `/restconf/ds/ietf-datastores:operational${path.slice("/restconf".length)}`,
        schema,
      ),
    ).toEqual(segments);
    // servers may qualify later segments too; the output normalizes like the builder
    expect(
      parseRestconfDataPath(
        "/restconf/data/round:site/round:device=edge,9",
        schema,
      ),
    ).toEqual(segments);
  });

  it("decodes builtin key types conservatively and keeps anything else a string", async () => {
    const schema = await compileRound();
    const segments = parseRestconfDataPath(
      "/restconf/data/round:site/device=dev,42",
      schema,
    );
    expect(segments[1]?.keys).toEqual([
      { name: "name", value: "dev" },
      { name: "slot", value: 42 },
    ]);
  });

  it("refuses operations paths, empty segments, count mismatches and ambiguous names", async () => {
    const schema = await compileRound();
    expect(() =>
      parseRestconfDataPath("/restconf/operations/round:ping", schema),
    ).toThrow(/operation/i);
    expect(() =>
      parseRestconfDataPath("/restconf/data/round:site//device=x,1", schema),
    ).toThrow(/segment/i);
    expect(() =>
      parseRestconfDataPath(
        "/restconf/data/round:site/device=only-one",
        schema,
      ),
    ).toThrow(/key/i);
    const ambiguous = await compile([
      `module alpha { yang-version 1.1; namespace "urn:alpha"; prefix a; container widget { leaf v { type string; } } }`,
      `module beta { yang-version 1.1; namespace "urn:beta"; prefix b; container widget { leaf w { type string; } } }`,
    ]);
    expect(() =>
      parseRestconfDataPath("/restconf/data/widget", ambiguous),
    ).toThrow(/ambiguous/i);
  });

  it("parseLocationHeader reuses the data-path inverse for POST Location values", async () => {
    const schema = await compileRound();
    const location =
      "https://device.example/restconf/data/round:site/device=created,11";
    expect(parseLocationHeader(location, schema)).toEqual([
      { module: "round", name: "site" },
      {
        module: "round",
        name: "device",
        keys: [
          { name: "name", value: "created" },
          { name: "slot", value: 11 },
        ],
      },
    ]);
  });
});
