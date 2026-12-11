/**
 * 10.2.3 — libraryResource: 'auto' detects the YANG Library flavour by reading
 * /restconf/yang-library-version (RFC 8040 §3.3.3): revision >= 2019-01-04 →
 * RFC 8525 yang-library, anything older → RFC 7895 modules-state, 404 →
 * modules-state. Other failures surface; explicit libraryResource is untouched.
 */
import { describe, expect, it, vi, afterEach } from "vitest";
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
  url: string;
}

function fakeFetch(
  version: { status: number; leaf?: string | undefined },
  library: unknown,
  schemas: Record<string, string>,
  calls: Call[],
): typeof fetch {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    calls.push({ url });
    if (url.endsWith("/yang-library-version")) {
      if (version.status !== 200) {
        return {
          ok: false,
          status: version.status,
          json: async () => ({}),
        } as unknown as Response;
      }
      return {
        ok: true,
        status: 200,
        json: async () =>
          version.leaf === undefined
            ? {}
            : { "ietf-restconf:yang-library-version": version.leaf },
      } as unknown as Response;
    }
    if (url.includes("yang-library")) {
      return {
        ok: true,
        status: 200,
        json: async () => library,
      } as unknown as Response;
    }
    for (const [fragment, source] of Object.entries(schemas)) {
      if (url.includes(fragment)) {
        return {
          ok: true,
          status: 200,
          text: async () => source,
        } as unknown as Response;
      }
    }
    return {
      ok: false,
      status: 404,
      text: async () => "",
    } as unknown as Response;
  }) as typeof fetch;
}

const RFC8525_LIBRARY = {
  "ietf-yang-library:yang-library": {
    "module-set": [
      {
        name: "main",
        module: [
          {
            name: "oven",
            revision: "2020-01-01",
            location: "http://server/schemas/oven.yang",
          },
        ],
      },
    ],
  },
};
const RFC7895_LIBRARY = {
  "ietf-yang-library:modules-state": {
    module: [
      {
        name: "oven",
        revision: "2020-01-01",
        location: "http://server/schemas/oven.yang",
      },
    ],
  },
};

async function load(
  flavour: string,
  version: { status: number; leaf?: string | undefined },
  library: unknown,
) {
  const calls: Call[] = [];
  const loader = createRestconfModuleLoader({
    baseUrl: "http://server",
    libraryResource: flavour,
    fetchImpl: fakeFetch(version, library, { "oven.yang": OVEN }, calls),
  });
  const set = await resolveModuleSet([parseYang(BREAD)], loader, {
    budget: {
      maxModules: 10,
      maxSourceCharacters: 100_000,
      deadlineMs: 10_000,
    },
  });
  return { set, calls };
}

describe("libraryResource: 'auto' (10.2.3)", () => {
  it("picks yang-library for revisions >= 2019-01-04", async () => {
    const { calls } = await load(
      "auto",
      { status: 200, leaf: "2019-01-04" },
      RFC8525_LIBRARY,
    );
    expect(calls.some((c) => c.url.endsWith("/yang-library-version"))).toBe(
      true,
    );
    expect(
      calls.some((c) => c.url.includes("ietf-yang-library:yang-library")),
    ).toBe(true);
    expect(calls.some((c) => c.url.includes("modules-state"))).toBe(false);
  });

  it("picks modules-state for older revisions and on 404", async () => {
    for (const version of [
      { status: 200, leaf: "2016-06-21" },
      { status: 404 },
    ]) {
      const { calls } = await load("auto", version, RFC7895_LIBRARY);
      expect(calls.some((c) => c.url.includes("modules-state"))).toBe(true);
      expect(
        calls.some((c) => c.url.includes("ietf-yang-library:yang-library")),
      ).toBe(false);
    }
  });

  it("surfaces other detection failures instead of guessing", async () => {
    for (const version of [{ status: 500 }, { status: 200, leaf: undefined }]) {
      const { set } = await load("auto", version, RFC7895_LIBRARY);
      expect(
        set.diagnostics.some((d) => /flavour detection/.test(d.message)),
        JSON.stringify(set.diagnostics),
      ).toBe(true);
    }
  });

  it("surfaces a network failure on detection via diagnostics", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryResource: "auto",
      fetchImpl: (async (input: RequestInfo | URL): Promise<Response> => {
        calls.push({ url: String(input) });
        throw new TypeError("Failed to fetch");
      }) as typeof fetch,
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader, {
      budget: {
        maxModules: 10,
        maxSourceCharacters: 100_000,
        deadlineMs: 10_000,
      },
    });
    expect(
      set.diagnostics.some((d) => /flavour detection/.test(d.message)),
      JSON.stringify(set.diagnostics),
    ).toBe(true);
  });

  it("detects under the deprecated root-as-base form", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server/restconf",
      libraryResource: "auto",
      fetchImpl: fakeFetch(
        { status: 200, leaf: "2019-01-04" },
        RFC8525_LIBRARY,
        { "oven.yang": OVEN },
        calls,
      ),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader, {
      budget: {
        maxModules: 10,
        maxSourceCharacters: 100_000,
        deadlineMs: 10_000,
      },
    });
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    expect(calls.some((c) => c.url.endsWith("/yang-library-version"))).toBe(
      true,
    );
  });

  it("leaves an explicit libraryResource untouched (no detection request)", async () => {
    const { calls } = await load(
      "ietf-yang-library:modules-state",
      { status: 404 },
      RFC7895_LIBRARY,
    );
    expect(calls.some((c) => c.url.endsWith("/yang-library-version"))).toBe(
      false,
    );
    expect(calls.some((c) => c.url.includes("modules-state"))).toBe(true);
  });
});
