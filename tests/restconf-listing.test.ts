/**
 * 10.4.9.4 — the listing request: `GET <parent>?fields=<list>(<key1>;<key2>…)`.
 * The listing read targets the PARENT data resource (the container or list
 * entry that holds the list; the datastore resource `{+restconf}/data` for a
 * top-level list), never the list itself — depth=1 does not enumerate entries
 * (RFC 8040 §4.8.2, §B.3.2/erratum 6473), so `fields` (§4.8.3) is what forces
 * the keys in. Red first.
 */
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
  createRestconfListingRequest,
  readRestconfListEntries,
} from "../src/index.js";
import type { YangPathSegment } from "../src/restconf/paths.js";

const PROBE = `module probe { yang-version 1.1;
  namespace "urn:probe"; prefix p;
  container top {
    list items {
      key "id";
      leaf id { type string; }
      list subs {
        key "s";
        leaf s { type string; }
      }
    }
    list multi {
      key "b a";
      leaf a { type string; }
      leaf b { type string; }
    }
    list ephemeral {
      config false;
      leaf note { type string; }
    }
  }
  list topItems {
    key "t";
    leaf t { type string; }
  }
}`;

const CHILD = `module child { yang-version 1.1;
  namespace "urn:child"; prefix c;
  import probe { prefix p; }
  augment "/p:top" {
    list inner {
      key "k";
      leaf k { type string; }
    }
  }
}`;

async function listingSchema() {
  return compileYangModules(
    await resolveModuleSet([parseYang(PROBE), parseYang(CHILD)], {
      async loadModule() {
        return undefined;
      },
    }),
  );
}

describe("createRestconfListingRequest (10.4.9.4)", () => {
  it("targets the parent resource with a fields expression over the list's keys", async () => {
    const schema = await listingSchema();
    const request = createRestconfListingRequest(
      [{ module: "probe", name: "top" }],
      "items",
      schema,
    );
    expect(request.method).toBe("GET");
    expect(request.headers.Accept).toBe("application/yang-data+json");
    expect(request.path).toBe("/restconf/data/probe:top?fields=items(id)");
  });

  it("orders multi-leaf keys by the key statement, not declaration order", async () => {
    const schema = await listingSchema();
    const request = createRestconfListingRequest(
      [{ module: "probe", name: "top" }],
      "multi",
      schema,
    );
    expect(request.path).toBe("/restconf/data/probe:top?fields=multi(b%3Ba)");
  });

  it("targets the datastore resource for a top-level list and qualifies the list", async () => {
    const schema = await listingSchema();
    const request = createRestconfListingRequest([], "topItems", schema);
    expect(request.path).toBe("/restconf/data?fields=probe%3AtopItems(t)");
  });

  it("percent-encodes parent keys when the list sits under a list entry", async () => {
    const schema = await listingSchema();
    const parent: YangPathSegment[] = [
      { module: "probe", name: "top" },
      { module: "probe", name: "items", keys: [{ name: "id", value: "a,b" }] },
    ];
    const request = createRestconfListingRequest(parent, "subs", schema);
    expect(request.path).toBe(
      "/restconf/data/probe:top/items=a%2Cb?fields=subs(s)",
    );
  });

  it("module-qualifies a list defined in a module other than its parent", async () => {
    const schema = await listingSchema();
    const request = createRestconfListingRequest(
      [{ module: "probe", name: "top" }],
      "inner",
      schema,
    );
    expect(request.path).toBe(
      "/restconf/data/probe:top?fields=child%3Ainner(k)",
    );
  });

  it("refuses a list absent from the schema and a non-list node", async () => {
    const schema = await listingSchema();
    expect(() =>
      createRestconfListingRequest(
        [{ module: "probe", name: "top" }],
        "nope",
        schema,
      ),
    ).toThrow(/nope/);
    expect(() =>
      createRestconfListingRequest(
        [{ module: "probe", name: "top" }],
        "items",
        schema,
        { query: { fields: "x" } },
      ),
    ).toThrow(/fields/);
  });

  it("refuses a keyless (config false) list — it has no addressable entry", async () => {
    const schema = await listingSchema();
    expect(() =>
      createRestconfListingRequest(
        [{ module: "probe", name: "top" }],
        "ephemeral",
        schema,
      ),
    ).toThrow(/ephemeral/);
  });

  it("rides content and host depth through, and honors restconfRoot", async () => {
    const schema = await listingSchema();
    const request = createRestconfListingRequest(
      [{ module: "probe", name: "top" }],
      "items",
      schema,
      {
        content: "config",
        query: { depth: 2 },
        restconfRoot: "/yang",
      },
    );
    expect(request.path).toBe(
      "/yang/data/probe:top?content=config&depth=2&fields=items(id)",
    );
  });
});

describe("readRestconfListEntries (10.4.9.5)", () => {
  it("decodes complete entries from the container shape, keys in key-statement order", async () => {
    const schema = await listingSchema();
    const entries = readRestconfListEntries(
      {
        "probe:top": {
          multi: [
            { b: "2", a: "1" },
            { b: "3", a: "4" },
          ],
        },
      },
      "multi",
      schema,
    );
    expect(entries).toEqual([
      { keys: ["2", "1"], status: "complete" },
      { keys: ["3", "4"], status: "complete" },
    ]);
  });

  it("decodes the datastore shape (module-qualified root member)", async () => {
    const schema = await listingSchema();
    const entries = readRestconfListEntries(
      { "probe:topItems": [{ t: "x" }] },
      "topItems",
      schema,
    );
    expect(entries).toEqual([{ keys: ["x"], status: "complete" }]);
  });

  it("treats an empty array and an absent member as no entries", async () => {
    const schema = await listingSchema();
    expect(
      readRestconfListEntries({ "probe:top": { items: [] } }, "items", schema),
    ).toEqual([]);
    expect(
      readRestconfListEntries({ "probe:top": { other: [] } }, "items", schema),
    ).toEqual([]);
  });

  it("treats the §B.3.2 depth shape (member present but not an array) as no entries — never invents keys", async () => {
    const schema = await listingSchema();
    expect(
      readRestconfListEntries({ "probe:top": { items: {} } }, "items", schema),
    ).toEqual([]);
  });

  it("returns an entry missing a key leaf as incomplete, never repaired", async () => {
    const schema = await listingSchema();
    const entries = readRestconfListEntries(
      { "probe:top": { multi: [{ b: "2" }] } },
      "multi",
      schema,
    );
    expect(entries).toEqual([{ keys: ["2", undefined], status: "incomplete" }]);
  });

  it("decodes an augmented list from a module-qualified member", async () => {
    const schema = await listingSchema();
    const entries = readRestconfListEntries(
      { "probe:top": { "child:inner": [{ k: "z" }] } },
      "inner",
      schema,
    );
    expect(entries).toEqual([{ keys: ["z"], status: "complete" }]);
  });

  it("refuses an ambiguous body rather than guessing which member is the list", async () => {
    const schema = await listingSchema();
    expect(() =>
      readRestconfListEntries(
        { one: { items: [{ id: "a" }] }, two: { items: [{ id: "b" }] } },
        "items",
        schema,
      ),
    ).toThrow(/items/);
  });

  it("refuses a malformed entry rather than repairing it", async () => {
    const schema = await listingSchema();
    expect(() =>
      readRestconfListEntries(
        { "probe:top": { items: ["nope"] } },
        "items",
        schema,
      ),
    ).toThrow(/items/);
  });

  it("refuses a list absent from the schema", async () => {
    const schema = await listingSchema();
    expect(() =>
      readRestconfListEntries({ "probe:top": { nope: [] } }, "nope", schema),
    ).toThrow(/nope/);
  });
});

describe("listing-unsupported typing (10.4.9.6)", () => {
  const invalidValueBody = {
    "ietf-restconf:errors": {
      error: [
        {
          "error-type": "protocol",
          "error-tag": "invalid-value",
          "error-message": "Unsupported query parameter: fields",
        },
      ],
    },
  };

  const stubFetch =
    (status: number, body: unknown) => async (): Promise<Response> =>
      ({
        ok: false,
        status,
        statusText: "stub",
        headers: { get: () => null },
        json: async () => body,
        text: async () => JSON.stringify(body),
      }) as unknown as Response;

  it("types a 400 invalid-value on the listing read as listing-unsupported naming the rejected parameter", async () => {
    const { createRestconfClient } = await import("../src/index.js");
    const schema = await listingSchema();
    const request = createRestconfListingRequest(
      [{ module: "probe", name: "top" }],
      "items",
      schema,
    );
    const client = createRestconfClient({
      baseUrl: "https://host",
      fetchImpl: stubFetch(400, invalidValueBody),
    });
    const error = await client.send(request).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(
      (await import("../src/index.js")).RestconfListingUnsupportedError,
    );
    expect(error).toBeInstanceOf(
      (await import("../src/index.js")).RestconfRequestError,
    );
    expect((error as { parameter?: string }).parameter).toBe("fields");
    expect((error as Error).name).toBe("RestconfListingUnsupportedError");
  });

  it("leaves a 400 invalid-value on a non-listing request generic", async () => {
    const { createRestconfClient, createRestconfGetRequest } =
      await import("../src/index.js");
    const client = createRestconfClient({
      baseUrl: "https://host",
      fetchImpl: stubFetch(400, invalidValueBody),
    });
    const error = await client
      .send(
        createRestconfGetRequest(
          [{ module: "probe", name: "top" }],
          "/restconf",
          { fields: "items(id)" },
        ),
      )
      .then(
        () => undefined,
        (e: unknown) => e,
      );
    expect(error).toBeInstanceOf(
      (await import("../src/index.js")).RestconfRequestError,
    );
    expect(error).not.toBeInstanceOf(
      (await import("../src/index.js")).RestconfListingUnsupportedError,
    );
  });

  it("leaves a 400 with a different error-tag on the listing read generic", async () => {
    const { createRestconfClient } = await import("../src/index.js");
    const schema = await listingSchema();
    const request = createRestconfListingRequest(
      [{ module: "probe", name: "top" }],
      "items",
      schema,
    );
    const tagged = {
      "ietf-restconf:errors": {
        error: [
          {
            "error-type": "protocol",
            "error-tag": "data-missing",
            "error-message": "nope",
          },
        ],
      },
    };
    const client = createRestconfClient({
      baseUrl: "https://host",
      fetchImpl: stubFetch(400, tagged),
    });
    const error = await client.send(request).then(
      () => undefined,
      (e: unknown) => e,
    );
    expect(error).toBeInstanceOf(
      (await import("../src/index.js")).RestconfRequestError,
    );
    expect(error).not.toBeInstanceOf(
      (await import("../src/index.js")).RestconfListingUnsupportedError,
    );
  });
});
