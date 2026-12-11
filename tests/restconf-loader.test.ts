import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compileYangModules,
  createRestconfModuleLoader,
  parseYang,
  resolveModuleSet,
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
