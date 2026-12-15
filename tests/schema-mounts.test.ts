import { afterEach, describe, expect, it } from "vitest";
import { createRestconfClient } from "../src/index.js";
import { readSchemaMounts } from "../src/internal.js";

const running: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.close()));
});

async function mockWith(data: Record<string, unknown>) {
  const { createMockRestconfServer } =
    await import("../examples/next-static/mock-restconf.mjs");
  const mock = createMockRestconfServer({ data });
  const base = await mock.listen();
  running.push(mock);
  return base;
}

const SCHEMA_MOUNTS = {
  namespace: [
    {
      prefix: "ietf-network-instance",
      uri: "urn:ietf:params:xml:ns:network-instance",
    },
    { prefix: "ietf-isis", uri: "urn:ietf:params:xml:ns:isis" },
    { prefix: "orphan-prefix" },
  ],
  "mount-point": [
    { module: "ietf-network-instance", label: "network-instance", inline: {} },
    {
      module: "ietf-network-instance",
      label: "logical-network-element",
      config: false,
      "shared-schema": {
        "parent-reference": [
          "/ietf-network-instance:network-instance[ietf-network-instance:name='rtrA']",
          "/ietf-isis:interface",
        ],
      },
    },
  ],
};

describe("readSchemaMounts (RFC 8528 §3.2)", () => {
  it("reads the namespace prefix map and the mount-point entries keyed module:label", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": SCHEMA_MOUNTS,
    });
    const client = createRestconfClient({ baseUrl: base });
    const result = await readSchemaMounts(client);

    expect(result.namespaces).toEqual({
      "ietf-network-instance": "urn:ietf:params:xml:ns:network-instance",
      "ietf-isis": "urn:ietf:params:xml:ns:isis",
    });
    expect(Object.keys(result.entries).sort()).toEqual([
      "ietf-network-instance:logical-network-element",
      "ietf-network-instance:network-instance",
    ]);

    const inline = result.entries["ietf-network-instance:network-instance"];
    expect(inline).toMatchObject({
      module: "ietf-network-instance",
      label: "network-instance",
      kind: "inline",
    });
    expect(inline?.config).toBeUndefined();
    expect(inline?.parentReferences).toBeUndefined();

    const shared =
      result.entries["ietf-network-instance:logical-network-element"];
    expect(shared).toMatchObject({
      module: "ietf-network-instance",
      label: "logical-network-element",
      kind: "shared-schema",
      config: false,
    });
    expect(shared?.parentReferences).toEqual([
      "/ietf-network-instance:network-instance[ietf-network-instance:name='rtrA']",
      "/ietf-isis:interface",
    ]);
  });

  it("answers with no mounts when the container is missing (404)", async () => {
    const base = await mockWith({});
    const client = createRestconfClient({ baseUrl: base });
    const result = await readSchemaMounts(client);
    expect(result).toEqual({ namespaces: {}, entries: {} });
  });

  it("honours an explicit path (NMDA operational datastore)", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": SCHEMA_MOUNTS,
    });
    const client = createRestconfClient({ baseUrl: base });
    const result = await readSchemaMounts(client, {
      path: "/restconf/ds/ietf-datastores:operational/ietf-yang-schema-mount:schema-mounts",
    });
    expect(Object.keys(result.entries)).toContain(
      "ietf-network-instance:network-instance",
    );
  });

  it("propagates non-404 failures instead of answering empty", async () => {
    const failingFetch = async (): Promise<Response> =>
      ({
        ok: false,
        status: 500,
        statusText: "Server Error",
        json: async () => ({}),
        headers: new Headers(),
      }) as unknown as Response;
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: failingFetch,
    });
    await expect(readSchemaMounts(client)).rejects.toThrow(/500/);
  });

  it("accepts a bare payload (no wrapper) carrying namespace and mount-point lists", async () => {
    // Servers that do not wrap the container serve the bare shape; the mock
    // always wraps, so answer through a fake fetch instead.
    const bareFetch = async (): Promise<Response> =>
      ({
        ok: true,
        status: 200,
        json: async () => ({
          namespace: [{ prefix: "p", uri: "urn:p" }],
          "mount-point": [{ module: "m", label: "l", inline: {} }],
        }),
        headers: new Headers(),
      }) as unknown as Response;
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: bareFetch,
    });
    const result = await readSchemaMounts(client);
    expect(result.namespaces).toEqual({ p: "urn:p" });
    expect(result.entries["m:l"]?.kind).toBe("inline");
  });

  it("throws on a payload that carries neither namespace nor mount-point", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": { unexpected: true },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(
      /no namespace or mount-point/i,
    );
  });

  it("throws on a mount-point entry that carries neither inline nor shared-schema", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [{ module: "m", label: "l" }],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(
      /neither|inline|shared-schema/i,
    );
  });

  it("throws on a mount-point entry carrying both inline and shared-schema", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [
          { module: "m", label: "l", inline: {}, "shared-schema": {} },
        ],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(
      /both|inline|shared-schema/i,
    );
  });

  it("throws on a duplicated module:label entry", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [
          { module: "m", label: "l", inline: {} },
          { module: "m", label: "l", "shared-schema": {} },
        ],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(/duplicat|same/i);
  });

  it("throws on a non-boolean config leaf", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [{ module: "m", label: "l", config: "yes", inline: {} }],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(/config/i);
  });
});

describe("readSchemaMounts — uncovered arms", () => {
  it("throws when the payload is not a JSON object", async () => {
    const bareFetch = async (): Promise<Response> =>
      ({
        ok: true,
        status: 200,
        json: async () => "just a string",
        headers: new Headers(),
      }) as unknown as Response;
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: bareFetch,
    });
    await expect(readSchemaMounts(client)).rejects.toThrow(
      /not a JSON object/i,
    );
  });

  it("accepts a single namespace object and a single mount-point object", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        namespace: { prefix: "p", uri: "urn:p" },
        "mount-point": { module: "m", label: "l", inline: {} },
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    const result = await readSchemaMounts(client);
    expect(result.namespaces).toEqual({ p: "urn:p" });
    expect(result.entries["m:l"]?.kind).toBe("inline");
  });

  it("skips namespace rows that are not objects and prefixes without a URI", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        namespace: [42, { prefix: "orphan" }, { prefix: "ok", uri: "urn:ok" }],
        "mount-point": [],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    const result = await readSchemaMounts(client);
    expect(result.namespaces).toEqual({ ok: "urn:ok" });
  });

  it("accepts a single parent-reference and omits it when absent", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [
          {
            module: "m",
            label: "single",
            "shared-schema": { "parent-reference": "/m:target" },
          },
          { module: "m", label: "none", "shared-schema": {} },
        ],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    const result = await readSchemaMounts(client);
    expect(result.entries["m:single"]?.parentReferences).toEqual(["/m:target"]);
    expect(result.entries["m:none"]?.parentReferences).toBeUndefined();
  });

  it("throws on a non-string parent-reference", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [
          {
            module: "m",
            label: "bad",
            "shared-schema": { "parent-reference": [42] },
          },
        ],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(
      /non-string parent-reference/i,
    );
  });

  it("throws on a mount-point row that is not an object", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [42],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(/not an object/i);
  });

  it("throws on a mount-point row with a non-string module leaf", async () => {
    const base = await mockWith({
      "ietf-yang-schema-mount:schema-mounts": {
        "mount-point": [{ module: 42, label: "l", inline: {} }],
      },
    });
    const client = createRestconfClient({ baseUrl: base });
    await expect(readSchemaMounts(client)).rejects.toThrow(
      /missing module or label/i,
    );
  });
});
