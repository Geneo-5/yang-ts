import { afterEach, describe, expect, it } from "vitest";
import { createRestconfClient } from "../src/index.js";
import { readMountedYangLibrary } from "../src/restconf/mount-library.js";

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

const YANG_LIBRARY_PAYLOAD = {
  "content-id": "mounted-1",
  "module-set": [
    {
      name: "mounted",
      module: [
        {
          name: "mounted",
          revision: "2026-01-01",
          namespace: "urn:mounted",
          location: "http://unused/mounted.yang",
        },
      ],
    },
  ],
};

const MODULES_STATE_PAYLOAD = {
  "module-set-id": "mounted-7895-1",
  module: [
    {
      name: "mounted",
      revision: "2026-01-01",
      namespace: "urn:mounted",
      "conformance-type": "implement",
    },
  ],
};

const INSTANCE_PATH = [
  {
    name: "network-instance",
    module: "ietf-network-instance",
    keys: [{ name: "name", value: "rtrA" }],
  },
] as const;

describe("readMountedYangLibrary (RFC 8528 §3.3/§6, rule (e)/(c))", () => {
  it("probes yang-library first and answers the inventory, content-id and flavour", async () => {
    const base = await mockWith({
      "ietf-network-instance:network-instance=rtrA/ietf-yang-library:yang-library":
        YANG_LIBRARY_PAYLOAD,
    });
    const client = createRestconfClient({ baseUrl: base });
    const library = await readMountedYangLibrary(client, INSTANCE_PATH);

    expect(library?.flavour).toBe("yang-library");
    expect(library?.id).toBe("mounted-1");
    expect(library?.inventory.modules).toEqual([
      {
        name: "mounted",
        revision: "2026-01-01",
        namespace: "urn:mounted",
        location: "http://unused/mounted.yang",
      },
    ]);
  });

  it("falls back to modules-state on a 404 and answers module-set-id", async () => {
    const base = await mockWith({
      "ietf-network-instance:network-instance=rtrA/ietf-yang-library:modules-state":
        MODULES_STATE_PAYLOAD,
    });
    const client = createRestconfClient({ baseUrl: base });
    const library = await readMountedYangLibrary(client, INSTANCE_PATH);

    expect(library?.flavour).toBe("modules-state");
    expect(library?.id).toBe("mounted-7895-1");
    expect(library?.inventory.modules).toEqual([
      {
        name: "mounted",
        revision: "2026-01-01",
        namespace: "urn:mounted",
        conformance: "implement",
      },
    ]);
  });

  it("answers undefined when the instance carries no library data (both probes 404)", async () => {
    const base = await mockWith({});
    const client = createRestconfClient({ baseUrl: base });
    expect(await readMountedYangLibrary(client, INSTANCE_PATH)).toBeUndefined();
  });

  it("honours a fixed libraryResource instead of probing", async () => {
    const base = await mockWith({
      "ietf-network-instance:network-instance=rtrA/ietf-yang-library:modules-state":
        MODULES_STATE_PAYLOAD,
    });
    const client = createRestconfClient({ baseUrl: base });
    const library = await readMountedYangLibrary(client, INSTANCE_PATH, {
      libraryResource: "ietf-yang-library:modules-state",
    });

    expect(library?.flavour).toBe("modules-state");
    expect(library?.id).toBe("mounted-7895-1");
  });

  it("answers undefined when the fixed libraryResource is absent", async () => {
    const base = await mockWith({});
    const client = createRestconfClient({ baseUrl: base });
    expect(
      await readMountedYangLibrary(client, INSTANCE_PATH, {
        libraryResource: "ietf-yang-library:yang-library",
      }),
    ).toBeUndefined();
  });

  it("targets the NMDA operational datastore when a datastore is given", async () => {
    const seen: string[] = [];
    const fakeFetch = async (input: RequestInfo | URL): Promise<Response> => {
      seen.push(String(input));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          "ietf-yang-library:yang-library": YANG_LIBRARY_PAYLOAD,
        }),
        headers: new Headers(),
      } as unknown as Response;
    };
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: fakeFetch,
    });
    const library = await readMountedYangLibrary(client, INSTANCE_PATH, {
      datastore: "ietf-datastores:operational",
    });

    expect(seen).toEqual([
      "http://unused/restconf/ds/ietf-datastores:operational/ietf-network-instance:network-instance=rtrA/ietf-yang-library:yang-library",
    ]);
    expect(library?.id).toBe("mounted-1");
  });

  it("builds the RFC 8528 Appendix A.4 resource path from the discovered segments", async () => {
    const seen: string[] = [];
    const fakeFetch = async (input: RequestInfo | URL): Promise<Response> => {
      seen.push(String(input));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          "ietf-yang-library:yang-library": YANG_LIBRARY_PAYLOAD,
        }),
        headers: new Headers(),
      } as unknown as Response;
    };
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: fakeFetch,
    });
    await readMountedYangLibrary(client, INSTANCE_PATH);

    expect(seen).toEqual([
      "http://unused/restconf/data/ietf-network-instance:network-instance=rtrA/ietf-yang-library:yang-library",
    ]);
  });

  it("answers id undefined when the payload carries no content-id / module-set-id", async () => {
    const base = await mockWith({
      "ietf-network-instance:network-instance=rtrA/ietf-yang-library:yang-library":
        {
          "module-set": [
            {
              name: "mounted",
              module: [{ name: "mounted", revision: "2026-01-01" }],
            },
          ],
        },
    });
    const client = createRestconfClient({ baseUrl: base });
    const library = await readMountedYangLibrary(client, INSTANCE_PATH);

    expect(library?.id).toBeUndefined();
    expect(library?.inventory.modules).toHaveLength(1);
  });

  it("answers a bare modules-state payload (no wrapper) with its module-set-id", async () => {
    const fakeFetch = async (): Promise<Response> =>
      ({
        ok: true,
        status: 200,
        json: async () => ({
          module: [{ name: "mounted", revision: "2026-01-01" }],
          "module-set-id": "bare-1",
        }),
        headers: new Headers(),
      }) as unknown as Response;
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: fakeFetch,
    });
    const library = await readMountedYangLibrary(client, INSTANCE_PATH, {
      libraryResource: "modules-state",
    });

    expect(library?.flavour).toBe("modules-state");
    expect(library?.id).toBe("bare-1");
    expect(library?.inventory.modules).toEqual([
      { name: "mounted", revision: "2026-01-01" },
    ]);
  });

  it("throws on a fixed libraryResource it cannot recognise", async () => {
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: async () => {
        throw new Error("must not be called");
      },
    });
    await expect(
      readMountedYangLibrary(client, INSTANCE_PATH, {
        libraryResource: "bogus:leaf",
      }),
    ).rejects.toThrow(/not a recognised/);
  });

  it("propagates non-404 failures instead of answering undefined", async () => {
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
    await expect(readMountedYangLibrary(client, INSTANCE_PATH)).rejects.toThrow(
      /500/,
    );
  });

  it("flattens RFC 8525 nested submodules and import-only modules through the inventory", async () => {
    const base = await mockWith({
      "ietf-network-instance:network-instance=rtrA/ietf-yang-library:yang-library":
        {
          "content-id": "mounted-2",
          "module-set": [
            {
              name: "mounted",
              module: [
                {
                  name: "mounted",
                  revision: "2026-01-01",
                  submodule: [
                    { name: "mounted-parts", revision: "2026-01-01" },
                  ],
                },
              ],
              "import-only-module": [
                {
                  name: "types",
                  revision: "2026-01-01",
                  location: "http://unused/types.yang",
                },
              ],
            },
          ],
        },
    });
    const client = createRestconfClient({ baseUrl: base });
    const library = await readMountedYangLibrary(client, INSTANCE_PATH);

    expect(library?.inventory.modules.map((entry) => entry.name)).toEqual([
      "mounted",
      "types",
    ]);
    expect(library?.inventory.submodules).toEqual([
      { name: "mounted-parts", revision: "2026-01-01" },
    ]);
    expect(
      library?.inventory.modules.find((entry) => entry.name === "types")
        ?.conformance,
    ).toBe("import");
  });
});
