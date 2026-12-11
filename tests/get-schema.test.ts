/**
 * 10.2.5.3 — opt-in RFC 6022 get-schema fallback on createRestconfModuleLoader:
 * enabled by an explicit option AND by the library listing ietf-netconf-monitoring
 * as implemented; POST {root}/operations/ietf-netconf-monitoring:get-schema with
 * identifier/version/format; the anyxml `data` output is read as schema text.
 * A 404/405/501 or an unreadable output makes the source unavailable (module not
 * loaded, diagnostic names get-schema), never an exception.
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRestconfModuleLoader,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";

vi.spyOn(console, "warn").mockImplementation(() => undefined);
afterEach(() => vi.restoreAllMocks());

const OVEN = `module oven { yang-version 1.1;
  namespace "urn:oven"; prefix o;
  container oven { leaf temperature { type uint8; } }
}`;
const BREAD = `module bread { yang-version 1.1;
  namespace "urn:bread"; prefix b;
  import oven { prefix o; }
  leaf crust { type string; }
}`;

interface Call {
  method: string;
  url: string;
  body?: string;
}

const LIBRARY = {
  "ietf-yang-library:modules-state": {
    module: [
      { name: "oven", revision: "2020-01-01" },
      {
        name: "ietf-netconf-monitoring",
        revision: "2013-07-15",
        "conformance-type": "implement",
      },
    ],
  },
};

function fakeFetch(
  options: {
    library?: unknown;
    getSchemaStatus?: number;
    getSchemaBody?: unknown;
    yangProbeText?: string;
  },
  calls: Call[],
): typeof fetch {
  return (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = String(input);
    const method = init?.method ?? "GET";
    calls.push({
      method,
      url,
      ...(typeof init?.body === "string" ? { body: init.body } : {}),
    });
    if (url.includes("modules-state") || url.includes("yang-library")) {
      return {
        ok: true,
        status: 200,
        json: async () => options.library ?? LIBRARY,
      } as unknown as Response;
    }
    if (url.includes("operations/ietf-netconf-monitoring:get-schema")) {
      const status = options.getSchemaStatus ?? 200;
      if (status !== 200) {
        return {
          ok: false,
          status,
          json: async () => ({}),
          text: async () => "",
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () =>
          options.getSchemaBody ?? {
            "ietf-netconf-monitoring:output": { data: OVEN },
          },
      } as unknown as Response;
    }
    if (url.includes("yang?module=")) {
      if (options.yangProbeText === undefined) {
        return {
          ok: false,
          status: 404,
          text: async () => "",
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        text: async () => options.yangProbeText,
      } as unknown as Response;
    }
    return {
      ok: false,
      status: 404,
      text: async () => "",
    } as unknown as Response;
  }) as typeof fetch;
}

async function resolve(loader: ReturnType<typeof createRestconfModuleLoader>) {
  return resolveModuleSet([parseYang(BREAD)], loader, {
    budget: {
      maxModules: 10,
      maxSourceCharacters: 100_000,
      deadlineMs: 10_000,
    },
  });
}

describe("get-schema fallback (10.2.5.3)", () => {
  it("POSTs identifier/version/format and loads the schema text from the output", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: fakeFetch({}, calls),
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    const post = calls.find((c) =>
      c.url.includes("operations/ietf-netconf-monitoring:get-schema"),
    );
    expect(post, JSON.stringify(calls)).toBeDefined();
    expect(post!.method).toBe("POST");
    expect(JSON.parse(post!.body!)).toEqual({
      "ietf-netconf-monitoring:input": {
        identifier: "oven",
        version: "2020-01-01",
        format: "yang",
      },
    });
    expect(calls.some((c) => c.url.includes("yang?module="))).toBe(false);
  });

  it("is opt-in: without the option the yang?module= probe is used", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: fakeFetch({ yangProbeText: OVEN }, calls),
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    expect(
      calls.some((c) =>
        c.url.includes("operations/ietf-netconf-monitoring:get-schema"),
      ),
    ).toBe(false);
    expect(calls.some((c) => c.url.includes("yang?module=oven"))).toBe(true);
  });

  it("stays off when the library does not list ietf-netconf-monitoring", async () => {
    const calls: Call[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [{ name: "oven", revision: "2020-01-01" }],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: library,
      fetchImpl: fakeFetch({ yangProbeText: OVEN }, calls),
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    expect(
      calls.some((c) =>
        c.url.includes("operations/ietf-netconf-monitoring:get-schema"),
      ),
    ).toBe(false);
  });

  it("stays off when the library lists ietf-netconf-monitoring as an import", async () => {
    const calls: Call[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          { name: "oven", revision: "2020-01-01" },
          { name: "ietf-netconf-monitoring", "conformance-type": "import" },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: library,
      fetchImpl: fakeFetch({ yangProbeText: OVEN }, calls),
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    expect(
      calls.some((c) =>
        c.url.includes("operations/ietf-netconf-monitoring:get-schema"),
      ),
    ).toBe(false);
  });

  it("omits version when the entry carries none", async () => {
    const calls: Call[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          { name: "oven" },
          { name: "ietf-netconf-monitoring", "conformance-type": "implement" },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: library,
      fetchImpl: fakeFetch({}, calls),
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    const post = calls.find((c) =>
      c.url.includes("operations/ietf-netconf-monitoring:get-schema"),
    );
    expect(JSON.parse(post!.body!)).toEqual({
      "ietf-netconf-monitoring:input": { identifier: "oven", format: "yang" },
    });
  });

  it("a 501 makes the source unavailable: module not loaded, diagnostic names get-schema, probe never runs", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: fakeFetch(
        { getSchemaStatus: 501, yangProbeText: OVEN },
        calls,
      ),
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(false);
    expect(
      set.diagnostics.some((d) => /get-schema/.test(d.message)),
      JSON.stringify(set.diagnostics),
    ).toBe(true);
    expect(calls.some((c) => c.url.includes("yang?module="))).toBe(false);
  });

  it("an unreadable output makes the source unavailable", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: fakeFetch(
        {
          getSchemaBody: {
            "ietf-netconf-monitoring:output": { unexpected: true },
          },
          yangProbeText: OVEN,
        },
        calls,
      ),
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(false);
    expect(
      set.diagnostics.some((d) => /get-schema/.test(d.message)),
      JSON.stringify(set.diagnostics),
    ).toBe(true);
    expect(calls.some((c) => c.url.includes("yang?module="))).toBe(false);
  });
});

describe("get-schema failure arms", () => {
  it("rides a network-level fetch rejection as a get-schema diagnostic naming the cause", async () => {
    const calls: Call[] = [];
    const rejecting = (async (): Promise<Response> => {
      throw new Error("socket hangup");
    }) as unknown as typeof fetch;
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: LIBRARY,
      fetchImpl: rejecting,
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(false);
    const diagnostic = set.diagnostics.find((d) =>
      /get-schema/.test(d.message),
    );
    expect(diagnostic, JSON.stringify(set.diagnostics)).toBeDefined();
    expect(diagnostic!.message).toContain("socket hangup");
    expect(calls).toEqual([]);
  });

  it("rides an unreadable get-schema response as a get-schema diagnostic", async () => {
    const calls: Call[] = [];
    const unreadable = (async (input: RequestInfo | URL): Promise<Response> => {
      const url = String(input);
      calls.push({ method: "GET", url });
      if (url.includes("modules-state")) {
        return {
          ok: true,
          status: 200,
          json: async () => LIBRARY,
        } as unknown as Response;
      }
      if (url.includes("operations/ietf-netconf-monitoring:get-schema")) {
        return {
          ok: true,
          status: 200,
          json: async () => {
            throw new Error("bad json");
          },
        } as unknown as Response;
      }
      return {
        ok: false,
        status: 404,
        text: async () => "",
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: unreadable,
      getSchema: true,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(false);
    const diagnostic = set.diagnostics.find((d) =>
      /get-schema/.test(d.message),
    );
    expect(diagnostic, JSON.stringify(set.diagnostics)).toBeDefined();
    expect(diagnostic!.message).toMatch(/unreadable response/);
  });
});
