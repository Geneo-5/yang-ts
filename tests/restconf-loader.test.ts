import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compileInputsFromInventory,
  compileYangModules,
  createRestconfModuleLoader,
  parseYang,
  resolveModuleSet,
  yangLibraryInventory,
} from "../src/index.js";
import { yangLibraryEntries } from "../src/internal.js";

const OVEN = `module oven { yang-version 1.1;
  namespace "urn:oven"; prefix o;
  container oven { leaf temperature { type uint8; } }
}`;
const BREAD = `module bread { yang-version 1.1;
  namespace "urn:bread"; prefix b;
  import oven { prefix o; }
  leaf crust { type string; }
}`;

// Legacy suite exercises the frozen deprecated baseUrl form; the deprecation
// note itself is asserted in tests/root-meaning.test.ts.
vi.spyOn(console, "warn").mockImplementation(() => undefined);
afterEach(() => vi.restoreAllMocks());

interface Call {
  url: string;
  accept?: string;
}

function fakeFetch(
  library: unknown,
  schemaSources: Record<string, string | undefined>,
  calls: Call[],
) {
  const impl = async (
    url: string | URL,
    init?: { headers?: Record<string, string> },
  ): Promise<Response> => {
    const urlText = String(url);
    calls.push({
      url: urlText,
      ...(init?.headers ? { accept: init.headers["accept"] } : {}),
    });
    if (urlText.includes("modules-state") || urlText.includes("yang-library")) {
      return {
        ok: true,
        status: 200,
        json: async () => library,
      } as unknown as Response;
    }
    for (const [fragment, source] of Object.entries(schemaSources)) {
      if (urlText.includes(fragment)) {
        if (source === undefined) {
          return { ok: false, status: 404 } as unknown as Response;
        }
        return {
          ok: true,
          status: 200,
          text: async () => source,
        } as unknown as Response;
      }
    }
    return { ok: false, status: 404 } as unknown as Response;
  };
  return impl as unknown as typeof fetch;
}

describe("RESTCONF YANG Library adapter", () => {
  it("reads module rows from both RFC 7895 and RFC 8525 payload shapes", () => {
    const rfc7895 = yangLibraryEntries({
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "oven",
            revision: "2020-01-01",
            namespace: "urn:oven",
            "conformance-type": "implement",
          },
        ],
      },
    });
    expect(rfc7895).toEqual([
      {
        name: "oven",
        revision: "2020-01-01",
        namespace: "urn:oven",
        conformance: "implement",
      },
    ]);
    const rfc8525 = yangLibraryEntries({
      "ietf-yang-library:yang-library": {
        "module-set": [
          {
            name: "main",
            module: [
              {
                name: "bread",
                revision: "2023-05-01",
                location: "https://host/schemas/bread.yang",
              },
            ],
          },
        ],
      },
    });
    expect(rfc8525).toEqual([
      {
        name: "bread",
        revision: "2023-05-01",
        location: "https://host/schemas/bread.yang",
      },
    ]);
    // RFC 8525: submodules nest inside each module and import-only-module
    // row; import-only modules are their own list and count as `import`.
    const importOnly = yangLibraryEntries({
      "ietf-yang-library:yang-library": {
        "module-set": [
          {
            name: "main",
            module: [
              {
                name: "bread",
                revision: "2023-05-01",
                submodule: [{ name: "bread-parts", revision: "2023-05-01" }],
              },
            ],
            "import-only-module": [
              {
                name: "types",
                revision: "2023-01-01",
                location: "https://host/schemas/types.yang",
              },
            ],
          },
        ],
      },
    });
    expect(importOnly).toEqual([
      { name: "bread", revision: "2023-05-01" },
      {
        name: "types",
        revision: "2023-01-01",
        location: "https://host/schemas/types.yang",
        conformance: "import",
      },
    ]);
    expect(() => yangLibraryEntries({ unexpected: true })).toThrow(
      "no module list",
    );
    expect(() => yangLibraryEntries("text")).toThrow("not a JSON object");
  });

  it("resolves an import closure from a live RESTCONF endpoint", async () => {
    const calls: Call[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "bread",
            revision: "2023-05-01",
            namespace: "urn:bread",
            "conformance-type": "implement",
            location: "https://host/schemas/bread@2023-05-01.yang",
          },
          {
            name: "oven",
            revision: "2020-01-01",
            namespace: "urn:oven",
            "conformance-type": "implement",
            location: "https://host/schemas/oven@2020-01-01.yang",
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(
        library,
        {
          "schemas/bread": BREAD,
          "schemas/oven": OVEN,
        },
        calls,
      ),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(set.modules.map((item) => item.argument).sort()).toEqual([
      "bread",
      "oven",
    ]);
    const libraryCalls = calls.filter(
      (call) =>
        call.url ===
        "https://host/restconf/data/ietf-yang-library:modules-state",
    );
    expect(libraryCalls).toHaveLength(1);
    expect(
      calls.some(
        (call) => call.url === "https://host/schemas/oven@2020-01-01.yang",
      ),
    ).toBe(true);
  });

  it("falls back to a schema URL template and reports missing modules", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(
        {
          "yang-library": {
            "module-set": [
              { name: "s", module: [{ name: "oven", revision: "2020-01-01" }] },
            ],
          },
        },
        {
          "yaml-template": undefined,
        },
        calls,
      ),
      libraryResource: "ietf-yang-library:yang-library",
      schemaUrlTemplate: (moduleSchema) =>
        `https://host/restconf/yaml-template?module=${moduleSchema.name}@${moduleSchema.revision ?? ""}`,
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics.map((item) => item.code)).toEqual([
      "invalid-document",
    ]);
    expect(
      calls.some(
        (call) =>
          call.url ===
          "https://host/restconf/yaml-template?module=oven@2020-01-01",
      ),
    ).toBe(true);
  });

  it("compiles schemas fetched through the adapter end to end", async () => {
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "oven",
            revision: "2020-01-01",
            "conformance-type": "implement",
            location: "https://host/s/oven.yang",
          },
          {
            name: "bread",
            "conformance-type": "implement",
            location: "https://host/s/bread.yang",
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(
        library,
        { "/oven.yang": OVEN, "/bread.yang": BREAD },
        [],
      ),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    const schema = compileYangModules(set);
    expect(schema.diagnostics).toEqual([]);
    expect(schema.roots.map((root) => root.name)).toContain("crust");
  });
});

describe("RESTCONF loader hardening (RFC 8040/8525)", () => {
  it("prefixes the default library resource with /data/", async () => {
    const calls: Call[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "oven",
            revision: "2020-01-01",
            "conformance-type": "implement",
            location: "https://host/s/oven.yang",
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(library, { "/oven.yang": OVEN }, calls),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      calls.some(
        (call) =>
          call.url ===
          "https://host/restconf/data/ietf-yang-library:modules-state",
      ),
    ).toBe(true);
    // The pre-RFC 8040 URL must no longer be requested.
    expect(
      calls.some(
        (call) =>
          call.url === "https://host/restconf/ietf-yang-library:modules-state",
      ),
    ).toBe(false);
  });

  it("loads import-only-module entries and their nested submodules", async () => {
    const calls: Call[] = [];
    const types = `module types { yang-version 1.1; namespace "urn:types"; prefix t; typedef percent { type uint8; } }`;
    const sizesParts = `submodule sizes-parts { yang-version 1.1; belongs-to sizes { prefix s; } cup { } }`;
    const sizes = `module sizes { yang-version 1.1; namespace "urn:sizes"; prefix s; include sizes-parts; leaf size { type uint8; } }`;
    const bread = `module bread { yang-version 1.1; namespace "urn:bread"; prefix b; import types { prefix t; } leaf crust { type t:percent; } }`;
    const library = {
      "ietf-yang-library:yang-library": {
        "module-set": [
          {
            name: "main",
            module: [
              {
                name: "bread",
                revision: "2024-01-01",
                namespace: "urn:bread",
                location: "https://host/s/bread.yang",
              },
              {
                name: "sizes",
                revision: "2024-01-01",
                namespace: "urn:sizes",
                location: "https://host/s/sizes.yang",
                submodule: [
                  {
                    name: "sizes-parts",
                    revision: "2024-01-01",
                    location: "https://host/s/sizes-parts.yang",
                  },
                ],
              },
            ],
            "import-only-module": [
              {
                name: "types",
                revision: "2024-01-01",
                namespace: "urn:types",
                location: "https://host/s/types.yang",
              },
            ],
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(
        library,
        {
          "bread.yang": bread,
          "types.yang": types,
          "sizes.yang": sizes,
          "sizes-parts.yang": sizesParts,
        },
        calls,
      ),
    });
    const set = await resolveModuleSet([parseYang(bread)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(calls.some((call) => call.url === "https://host/s/types.yang")).toBe(
      true,
    );
    const schema = compileYangModules(set);
    expect(schema.diagnostics.map((item) => item.code)).toEqual([]);
    // The import-only module's typedef resolved the crust leaf's type.
    const crust = schema.roots.find((root) => root.name === "crust");
    expect(crust).toBeDefined();
    expect(crust!.resolvedType).toBe("uint8");
  });

  it("loads the RFC 7895 submodule lists nested in each module row", async () => {
    const calls: Call[] = [];
    const breadParts = `submodule bread-parts { yang-version 1.1; belongs-to bread { prefix b; } leaf crumb { type string; } }`;
    const plainBread = `module bread { yang-version 1.1; namespace "urn:bread"; prefix b; include bread-parts; leaf crust { type string; } }`;
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "bread",
            revision: "2024-01-01",
            namespace: "urn:bread",
            "conformance-type": "implement",
            location: "https://host/s/bread.yang",
            submodule: [
              {
                name: "bread-parts",
                revision: "2024-01-01",
                location: "https://host/s/bread-parts.yang",
              },
            ],
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(
        library,
        { "bread.yang": plainBread, "bread-parts.yang": breadParts },
        calls,
      ),
    });
    const set = await resolveModuleSet([parseYang(plainBread)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      calls.some((call) => call.url === "https://host/s/bread-parts.yang"),
    ).toBe(true);
  });

  it("loads submodules from the RFC 8525 nested submodule lists", async () => {
    const calls: Call[] = [];
    const breadParts = `submodule bread-parts { yang-version 1.1; belongs-to bread { prefix b; } leaf crumb { type string; } }`;
    const breadModule = `module bread { yang-version 1.1;
      namespace "urn:bread"; prefix b;
      include bread-parts;
      leaf crust { type string; }
    }`;
    const library = {
      "ietf-yang-library:yang-library": {
        "module-set": [
          {
            name: "main",
            module: [
              {
                name: "bread",
                revision: "2024-01-01",
                namespace: "urn:bread",
                "conformance-type": "implement",
                location: "https://host/s/bread.yang",
                submodule: [
                  {
                    name: "bread-parts",
                    revision: "2024-01-01",
                    location: "https://host/s/bread-parts.yang",
                  },
                ],
              },
            ],
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(
        library,
        { "bread.yang": breadModule, "bread-parts.yang": breadParts },
        calls,
      ),
    });
    const set = await resolveModuleSet([parseYang(breadModule)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      calls.some((call) => call.url === "https://host/s/bread-parts.yang"),
    ).toBe(true);
  });

  it("falls back to the RFC 7895 schema URL when a module row has no location", async () => {
    const calls: Call[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "oven",
            revision: "2020-01-01",
            "conformance-type": "implement",
            schema: "https://host/schema/oven.yang",
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(library, { "schema/oven.yang": OVEN }, calls),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      calls.some((call) => call.url === "https://host/schema/oven.yang"),
    ).toBe(true);
    expect(calls.some((call) => call.url.includes("yang?module=oven"))).toBe(
      false,
    );
  });

  it("passes an AbortSignal to schema and library requests", async () => {
    const calls: Call[] = [];
    const signals: unknown[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "oven",
            revision: "2020-01-01",
            "conformance-type": "implement",
            location: "https://host/s/oven.yang",
          },
        ],
      },
    };
    const fetchImpl = async (
      url: string | URL,
      init?: { headers?: Record<string, string>; signal?: AbortSignal },
    ): Promise<Response> => {
      calls.push({ url: String(url) });
      signals.push(init?.signal);
      if (String(url).includes("modules-state")) {
        return {
          ok: true,
          status: 200,
          json: async () => library,
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        text: async () => OVEN,
      } as unknown as Response;
    };
    const controller = new AbortController();
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fetchImpl as unknown as typeof fetch,
      signal: controller.signal,
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      signals.filter((signal) => signal === controller.signal).length,
    ).toBe(2);
  });
});

describe("RESTCONF loader pinned-revision arms", () => {
  const TWO_REVISIONS = {
    "ietf-yang-library:modules-state": {
      module: [
        {
          name: "oven",
          revision: "2020-01-01",
          location: "https://host/oven@2020.yang",
        },
        {
          name: "oven",
          revision: "2021-06-01",
          location: "https://host/oven@2021.yang",
        },
      ],
    },
  };

  it("pins the requested revision when one row matches exactly", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: TWO_REVISIONS,
      fetchImpl: fakeFetch(
        TWO_REVISIONS,
        { "oven@2021": OVEN, "oven@2020": BREAD },
        calls,
      ),
    });
    const document = await loader.loadModule("oven", "2021-06-01");
    expect(typeof document).toBe("string");
    expect(String(document)).toContain("urn:oven");
    expect(calls.some((c) => c.url.includes("oven@2021"))).toBe(true);
  });

  it("returns undefined for a pinned revision no row carries when several rows compete", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: TWO_REVISIONS,
      fetchImpl: fakeFetch(
        TWO_REVISIONS,
        { "oven@2021": OVEN, "oven@2020": BREAD },
        calls,
      ),
    });
    const document = await loader.loadModule("oven", "1999-01-01");
    expect(document).toBeUndefined();
  });

  it("falls through to the newest row when the pin misses and only one row competes", async () => {
    const calls: Call[] = [];
    // A revision-less row passes the pin filter (entry.revision === undefined),
    // so the pin miss falls through to the newest-row arm instead of bailing.
    const single = {
      "ietf-yang-library:modules-state": {
        module: [{ name: "oven", location: "https://host/oven@2020.yang" }],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: single,
      fetchImpl: fakeFetch(single, { "oven@2020": OVEN }, calls),
    });
    const document = await loader.loadModule("oven", "1999-01-01");
    expect(String(document)).toContain("urn:oven");
  });
});

describe("library-loader — normalization arms", () => {
  it("normalizes rows: drops non-objects and nameless rows, filters lists, rides conformance", () => {
    const entries = yangLibraryEntries({
      "ietf-yang-library:modules-state": {
        module: [
          "bogus",
          { name: 42 },
          {
            name: "oven",
            revision: "",
            namespace: 42,
            "conformance-type": "bogus",
            location: ["https://a", 42, "https://b"],
            schema: "",
            feature: "f1",
            deviation: "d1",
          },
          {
            name: "bread",
            feature: ["g1", "", 42, "g2"],
            deviation: ["h1", { name: "h2" }, { revision: "x" }, 42],
          },
          { name: "types", feature: ["", 42], deviation: ["", 42] },
          { name: "importme", "conformance-type": "import" },
        ],
      },
    });
    expect(entries.map((entry) => entry.name)).toEqual([
      "oven",
      "bread",
      "types",
      "importme",
    ]);
    expect(entries[0]).toEqual({
      name: "oven",
      location: ["https://a", "https://b"],
      features: ["f1"],
      deviations: ["d1"],
    });
    expect(entries[1]).toEqual({
      name: "bread",
      features: ["g1", "g2"],
      deviations: ["h1", "h2"],
    });
    expect(entries[2]).toEqual({ name: "types" });
    expect(entries[3]).toEqual({ name: "importme", conformance: "import" });
  });

  it("flattens a single (non-array) module row and nested submodules", () => {
    const inventory = yangLibraryInventory({
      module: { name: "oven", submodule: [{ name: "bread" }] },
    });
    expect(inventory.modules.map((entry) => entry.name)).toEqual(["oven"]);
    expect(inventory.submodules.map((entry) => entry.name)).toEqual(["bread"]);
  });

  it("skips non-record sets and rows inside RFC 8525 payloads", () => {
    const inventory = yangLibraryInventory({
      "ietf-yang-library:yang-library": {
        "module-set": [
          "bogus",
          {
            module: ["bogus", { name: "oven", submodule: [{ name: "bread" }] }],
            "import-only-module": [
              { name: "types", "conformance-type": "implement" },
            ],
          },
        ],
      },
    });
    expect(inventory.modules.map((entry) => entry.name)).toEqual([
      "oven",
      "types",
    ]);
    expect(inventory.modules[1]?.conformance).toBe("implement");
    expect(inventory.submodules.map((entry) => entry.name)).toEqual(["bread"]);
  });

  it("flattens a single (non-array) module-set record", () => {
    const inventory = yangLibraryInventory({
      "ietf-yang-library:yang-library": {
        "module-set": { module: [{ name: "oven" }] },
      },
    });
    expect(inventory.modules.map((entry) => entry.name)).toEqual(["oven"]);
  });

  it("flattens a flat unwrapped payload with its own submodule list", () => {
    const inventory = yangLibraryInventory({
      module: [{ name: "oven", submodule: [{ name: "bread" }] }],
      submodule: [{ name: "leaf" }],
    });
    expect(inventory.modules.map((entry) => entry.name)).toEqual(["oven"]);
    expect(inventory.submodules.map((entry) => entry.name)).toEqual([
      "bread",
      "leaf",
    ]);
  });

  it("derives compiler inputs: implement-only features and deduped deviations", () => {
    const inputs = compileInputsFromInventory({
      modules: [
        {
          name: "oven",
          conformance: "implement",
          features: ["f1", "f2"],
          deviations: ["d1", "d2"],
        },
        {
          name: "bread",
          conformance: "implement",
          features: ["f3"],
          deviations: ["d1", "d3"],
        },
        {
          name: "types",
          conformance: "import",
          features: ["ignored"],
          deviations: ["ignored"],
        },
      ],
      submodules: [],
    });
    expect([...inputs.enabledFeatures].sort()).toEqual([
      "bread:f3",
      "oven:f1",
      "oven:f2",
    ]);
    expect(inputs.deviationModules).toEqual(["d1", "d2", "d3"]);
  });
});

describe("library-loader — loader arms", () => {
  const OVEN_ROW = {
    name: "oven",
    revision: "2020-01-01",
    namespace: "urn:oven",
  };

  function jsonResponse(body: unknown, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () =>
        typeof body === "string" ? body : JSON.stringify(body),
    } as unknown as Response;
  }

  function textResponse(text: string, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      text: async () => text,
      json: async () => {
        throw new Error("not json");
      },
    } as unknown as Response;
  }

  function libraryPayload(rows: unknown[], monitoring = false) {
    const module = monitoring
      ? [{ name: "ietf-netconf-monitoring", conformance: "implement" }, ...rows]
      : rows;
    return { "ietf-yang-library:modules-state": { module } };
  }

  it("never strips an explicit restconfRoot from the origin", async () => {
    const calls: string[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server/custom",
      restconfRoot: "/custom",
      fetchImpl: (async (url: string | URL) => {
        calls.push(String(url));
        return jsonResponse(libraryPayload([OVEN_ROW]));
      }) as unknown as typeof fetch,
    });
    await loader.inventory();
    expect(calls[0]).toContain("/custom/data/ietf-yang-library:modules-state");
  });

  it("puts the library at the origin when the root is '/'", async () => {
    const calls: string[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      restconfRoot: "/",
      fetchImpl: (async (url: string | URL) => {
        calls.push(String(url));
        return jsonResponse(libraryPayload([OVEN_ROW]));
      }) as unknown as typeof fetch,
    });
    await loader.inventory();
    expect(calls[0]).toBe("http://server/data/ietf-yang-library:modules-state");
  });

  it("falls back to the ambient fetch implementation", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      jsonResponse(libraryPayload([OVEN_ROW]))) as typeof fetch;
    try {
      const loader = createRestconfModuleLoader({ baseUrl: "http://server" });
      const inventory = await loader.inventory();
      expect(inventory.modules.map((entry) => entry.name)).toEqual(["oven"]);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("throws when no fetch implementation is available anywhere", () => {
    const original = globalThis.fetch;
    // @ts-expect-error — simulate an environment without fetch
    globalThis.fetch = undefined;
    try {
      expect(() =>
        createRestconfModuleLoader({ baseUrl: "http://server" }),
      ).toThrow("No fetch implementation available");
    } finally {
      globalThis.fetch = original;
    }
  });

  it("uses an absolute libraryResource unchanged", async () => {
    const calls: string[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "https://cdn.example/lib.json",
      fetchImpl: (async (url: string | URL) => {
        calls.push(String(url));
        return jsonResponse(libraryPayload([OVEN_ROW]));
      }) as unknown as typeof fetch,
    });
    await loader.inventory();
    expect(calls[0]).toBe("https://cdn.example/lib.json");
  });

  it("rejects inventory when the library request is not OK", async () => {
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: (async () =>
        ({
          ok: false,
          status: 503,
        }) as unknown as Response) as unknown as typeof fetch,
    });
    await expect(loader.inventory()).rejects.toThrow(
      "YANG Library request failed: 503",
    );
  });

  it("probes yang?module= under the deprecated base with the revision", async () => {
    const calls: string[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server/restconf",
      libraryPayload: libraryPayload([OVEN_ROW]),
      fetchImpl: (async (url: string | URL) => {
        calls.push(String(url));
        return textResponse(OVEN);
      }) as unknown as typeof fetch,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(
      calls.some((url) => url.includes("yang?module=oven&revision=2020-01-01")),
    ).toBe(true);
  });

  it("rides the host schemaSource result and captures revision and namespace", async () => {
    const inputs: Array<Record<string, unknown>> = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: libraryPayload([OVEN_ROW]),
      schemaSource: (input) => {
        inputs.push(input as Record<string, unknown>);
        return OVEN;
      },
      fetchImpl: (async () => {
        throw new Error("must not fetch");
      }) as unknown as typeof fetch,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(inputs[0]).toEqual({
      name: "oven",
      revision: "2020-01-01",
      namespace: "urn:oven",
    });
  });

  it("fetches the template URL and captures namespace without revision", async () => {
    const inputs: Array<Record<string, unknown>> = [];
    const row = { name: "oven", namespace: "urn:oven" };
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: libraryPayload([row]),
      schemaUrlTemplate: (input) => {
        inputs.push(input as Record<string, unknown>);
        return "https://host/tpl.yang";
      },
      fetchImpl: (async (url: string | URL) => {
        expect(String(url)).toBe("https://host/tpl.yang");
        return textResponse(OVEN);
      }) as unknown as typeof fetch,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(inputs[0]).toEqual({ name: "oven", namespace: "urn:oven" });
  });

  it("falls through a falsy template to the yang?module= probe", async () => {
    const calls: string[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: libraryPayload([{ name: "oven" }]),
      schemaUrlTemplate: () => "",
      fetchImpl: (async (url: string | URL) => {
        calls.push(String(url));
        return textResponse(OVEN);
      }) as unknown as typeof fetch,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(calls.some((url) => url.includes("yang?module=oven"))).toBe(true);
  });

  it("fetches the first advertised location from an array", async () => {
    const row = {
      name: "oven",
      location: ["https://host/a.yang", "https://host/b.yang"],
    };
    const calls: string[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: libraryPayload([row]),
      fetchImpl: (async (url: string | URL) => {
        calls.push(String(url));
        return textResponse(OVEN);
      }) as unknown as typeof fetch,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(calls).toEqual(["https://host/a.yang"]);
  });

  it("sorts rows with missing revisions to pick the newest", async () => {
    const rows = [
      { name: "oven", location: "https://host/old.yang" },
      {
        name: "oven",
        revision: "2021-06-01",
        location: "https://host/new.yang",
      },
    ];
    const calls: string[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: libraryPayload(rows),
      fetchImpl: (async (url: string | URL) => {
        calls.push(String(url));
        return textResponse(OVEN);
      }) as unknown as typeof fetch,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(calls).toEqual(["https://host/new.yang"]);
  });

  it("returns undefined for a pin miss when several revision-less rows compete", async () => {
    const rows = [
      { name: "oven", location: "https://host/a.yang" },
      { name: "oven", location: "https://host/b.yang" },
    ];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: libraryPayload(rows),
      fetchImpl: (async () => textResponse(OVEN)) as unknown as typeof fetch,
    });
    const document = await loader.loadModule("oven", "1999-01-01");
    expect(document).toBeUndefined();
  });

  it("returns undefined for a missing submodule", async () => {
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: libraryPayload([OVEN_ROW]),
      fetchImpl: (async () => textResponse(OVEN)) as unknown as typeof fetch,
    });
    // createRestconfModuleLoader always provides loadSubmodule; the optional
    // slot exists for other loaders, so the probe asserts presence.
    const document = await loader.loadSubmodule!("ghost");
    expect(document).toBeUndefined();
  });
});

describe("library-loader — auto flavour detection", () => {
  function versionFetch(
    responder: (url: string, init?: { signal?: AbortSignal }) => unknown,
  ) {
    const calls: Array<{ url: string; init?: { signal?: AbortSignal } }> = [];
    const impl = async (url: string | URL, init?: { signal?: AbortSignal }) => {
      const urlText = String(url);
      calls.push(
        init === undefined ? { url: urlText } : { url: urlText, init },
      );
      return responder(urlText, init) as Response;
    };
    return { calls, impl: impl as unknown as typeof fetch };
  }

  function jsonResponse(body: unknown, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as unknown as Response;
  }

  const LIBRARY = {
    "ietf-yang-library:modules-state": { module: [{ name: "oven" }] },
  };
  const YANG_LIBRARY = {
    "ietf-yang-library:yang-library": {
      "module-set": [{ module: [{ name: "oven" }] }],
    },
  };

  it("falls back to modules-state on a 404", async () => {
    const { calls, impl } = versionFetch((url) => {
      if (url.includes("yang-library-version")) {
        return { ok: false, status: 404 } as unknown as Response;
      }
      return jsonResponse(LIBRARY);
    });
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "auto",
      fetchImpl: impl,
    });
    const inventory = await loader.inventory();
    expect(inventory.modules.map((entry) => entry.name)).toEqual(["oven"]);
    expect(calls.some((c) => c.url.includes("modules-state"))).toBe(true);
  });

  it("throws on a non-OK detection response", async () => {
    const { impl } = versionFetch(
      () => ({ ok: false, status: 500 }) as unknown as Response,
    );
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "auto",
      fetchImpl: impl,
    });
    await expect(loader.inventory()).rejects.toThrow(
      "flavour detection failed: 500",
    );
  });

  it("wraps a network failure with the underlying message", async () => {
    const { impl } = versionFetch(() => {
      throw new Error("conn refused");
    });
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "auto",
      fetchImpl: impl,
    });
    await expect(loader.inventory()).rejects.toThrow(
      "flavour detection failed for http://server/restconf/yang-library-version: conn refused",
    );
  });

  it("throws when the version leaf is missing", async () => {
    const { impl } = versionFetch((url) => {
      if (url.includes("yang-library-version")) {
        return jsonResponse({});
      }
      return jsonResponse(LIBRARY);
    });
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "auto",
      fetchImpl: impl,
    });
    await expect(loader.inventory()).rejects.toThrow(
      "yang-library-version leaf missing",
    );
  });

  it("reads an array-wrapped version and forwards the host signal", async () => {
    const controller = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const { calls, impl } = versionFetch((url, init) => {
      if (url.includes("yang-library-version")) {
        seenSignal = init?.signal;
        return jsonResponse({ "yang-library-version": ["2020-01-01"] });
      }
      return jsonResponse(YANG_LIBRARY);
    });
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "auto",
      signal: controller.signal,
      fetchImpl: impl,
    });
    const inventory = await loader.inventory();
    expect(inventory.modules.map((entry) => entry.name)).toEqual(["oven"]);
    expect(seenSignal).toBe(controller.signal);
    expect(calls.some((c) => c.url.includes("yang-library"))).toBe(true);
  });

  it("picks modules-state for a pre-2019 revision", async () => {
    const { calls, impl } = versionFetch((url) => {
      if (url.includes("yang-library-version")) {
        return jsonResponse({ "yang-library-version": "2018-01-01" });
      }
      return jsonResponse(LIBRARY);
    });
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "auto",
      fetchImpl: impl,
    });
    const inventory = await loader.inventory();
    expect(inventory.modules.map((entry) => entry.name)).toEqual(["oven"]);
    expect(calls.some((c) => c.url.includes("modules-state"))).toBe(true);
  });
});

describe("library-loader — get-schema arms", () => {
  function jsonResponse(body: unknown, status = 200): Response {
    return {
      ok: status >= 200 && status < 300,
      status,
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as unknown as Response;
  }

  function monitoringPayload(rows: unknown[]) {
    return {
      "ietf-yang-library:modules-state": {
        module: [
          { name: "ietf-netconf-monitoring", conformance: "implement" },
          ...rows,
        ],
      },
    };
  }

  function postCapture(
    handler: (
      url: string,
      init?: { body?: string; signal?: AbortSignal },
    ) => Response,
  ) {
    const posts: Array<{ url: string; body?: string; signal?: AbortSignal }> =
      [];
    const impl = async (
      url: string | URL,
      init?: { body?: string; signal?: AbortSignal },
    ) => {
      const urlText = String(url);
      if (urlText.includes("get-schema")) {
        posts.push({
          url: urlText,
          ...(init?.body !== undefined ? { body: init.body } : {}),
          ...(init?.signal !== undefined ? { signal: init.signal } : {}),
        });
        return handler(urlText, init);
      }
      return jsonResponse(
        monitoringPayload([
          { name: "oven", revision: "2020-01-01", namespace: "urn:oven" },
        ]),
      );
    };
    return { posts, impl: impl as unknown as typeof fetch };
  }

  it("POSTs identifier and version and rides the output text", async () => {
    const controller = new AbortController();
    const { posts, impl } = postCapture(() =>
      jsonResponse({ "ietf-netconf-monitoring:output": { data: OVEN } }),
    );
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: monitoringPayload([
        { name: "oven", revision: "2020-01-01", namespace: "urn:oven" },
      ]),
      getSchema: true,
      signal: controller.signal,
      fetchImpl: impl,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(posts).toHaveLength(1);
    const body = JSON.parse(posts[0]!.body!);
    expect(body["ietf-netconf-monitoring:input"]).toEqual({
      identifier: "oven",
      format: "yang",
      version: "2020-01-01",
    });
    expect(posts[0]!.signal).toBe(controller.signal);
  });

  it("wraps a network failure from the POST", async () => {
    const { impl } = postCapture(() => {
      throw new Error("boom");
    });
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: monitoringPayload([{ name: "oven" }]),
      getSchema: true,
      fetchImpl: impl,
    });
    await expect(loader.loadModule("oven")).rejects.toThrow(
      "get-schema unavailable for 'oven': boom",
    );
  });

  it("rejects on a non-OK POST", async () => {
    const { impl } = postCapture(
      () => ({ ok: false, status: 404 }) as unknown as Response,
    );
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: monitoringPayload([{ name: "oven" }]),
      getSchema: true,
      fetchImpl: impl,
    });
    await expect(loader.loadModule("oven")).rejects.toThrow(
      "get-schema unavailable for 'oven': 404",
    );
  });

  it("rejects when the output carries no schema text", async () => {
    const { impl } = postCapture(() =>
      jsonResponse({ "ietf-netconf-monitoring:output": { data: 42 } }),
    );
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: monitoringPayload([{ name: "oven" }]),
      getSchema: true,
      fetchImpl: impl,
    });
    await expect(loader.loadModule("oven")).rejects.toThrow(
      "carries no schema text",
    );

    const { impl: implEmpty } = postCapture(() =>
      jsonResponse({ "ietf-netconf-monitoring:output": { data: "" } }),
    );
    const loaderEmpty = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: monitoringPayload([{ name: "oven" }]),
      getSchema: true,
      fetchImpl: implEmpty,
    });
    await expect(loaderEmpty.loadModule("oven")).rejects.toThrow(
      "carries no schema text",
    );
  });

  it("POSTs under the deprecated base form", async () => {
    const { posts, impl } = postCapture(() =>
      jsonResponse({ "ietf-netconf-monitoring:output": { data: OVEN } }),
    );
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server/restconf",
      libraryPayload: monitoringPayload([{ name: "oven" }]),
      getSchema: true,
      fetchImpl: impl,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(posts[0]!.url).toContain("get-schema");
  });

  it("POSTs at the server root when the root is '/'", async () => {
    const { posts, impl } = postCapture(() =>
      jsonResponse({ "ietf-netconf-monitoring:output": { data: OVEN } }),
    );
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      restconfRoot: "/",
      libraryPayload: monitoringPayload([{ name: "oven" }]),
      getSchema: true,
      fetchImpl: impl,
    });
    const document = await loader.loadModule("oven");
    expect(document).toBe(OVEN);
    expect(posts[0]!.url).toBe(
      "http://server/operations/ietf-netconf-monitoring:get-schema",
    );
  });
});
