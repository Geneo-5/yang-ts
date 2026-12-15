/**
 * 10.2.5.1/.2 — injectable schemaSource callback on createRestconfModuleLoader:
 * called with { name, revision?, namespace? } before any probe; its text wins;
 * undefined falls through; a throw surfaces as a diagnostic, never a crash.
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
  url: string;
}

function fakeFetch(
  schemas: Record<string, string | undefined>,
  calls: Call[],
): typeof fetch {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    calls.push({ url });
    if (url.includes("modules-state") || url.includes("yang-library")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          "ietf-yang-library:modules-state": {
            module: [{ name: "oven", revision: "2020-01-01" }],
          },
        }),
      } as unknown as Response;
    }
    for (const [fragment, source] of Object.entries(schemas)) {
      if (url.includes(fragment)) {
        if (source === undefined) {
          return {
            ok: false,
            status: 404,
            text: async () => "",
          } as unknown as Response;
        }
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

async function resolve(loader: ReturnType<typeof createRestconfModuleLoader>) {
  return resolveModuleSet([parseYang(BREAD)], loader, {
    budget: {
      maxModules: 10,
      maxSourceCharacters: 100_000,
      deadlineMs: 10_000,
    },
  });
}

describe("schemaSource callback (10.2.5.1/.2)", () => {
  it("is called with name and revision and its text wins over the probe", async () => {
    const calls: Call[] = [];
    const seen: Array<{ name: string; revision?: string }> = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: fakeFetch({}, calls),
      schemaSource: (module) => {
        seen.push(module);
        return OVEN;
      },
    });
    const set = await resolve(loader);
    expect(seen).toEqual([{ name: "oven", revision: "2020-01-01" }]);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    expect(calls.some((c) => c.url.includes("yang?module="))).toBe(false);
  });

  it("undefined falls through to the yang?module= probe", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: fakeFetch({ "yang?module=oven": OVEN }, calls),
      schemaSource: () => undefined,
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    expect(calls.some((c) => c.url.includes("yang?module=oven"))).toBe(true);
  });

  it("a throwing callback surfaces as a diagnostic, never a crash", async () => {
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      fetchImpl: fakeFetch({ "yang?module=oven": OVEN }, []),
      schemaSource: () => {
        throw new Error("host store offline");
      },
    });
    const set = await resolve(loader);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(false);
    expect(
      set.diagnostics.some((d) => /host store offline/.test(d.message)),
      JSON.stringify(set.diagnostics),
    ).toBe(true);
  });

  it("location still wins — the callback is never called", async () => {
    const calls: Call[] = [];
    let called = false;
    const library = {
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
    const loader = createRestconfModuleLoader({
      baseUrl: "http://server",
      libraryPayload: library,
      fetchImpl: (async (input: RequestInfo | URL): Promise<Response> => {
        const url = String(input);
        calls.push({ url });
        return {
          ok: true,
          status: 200,
          text: async () => OVEN,
        } as unknown as Response;
      }) as typeof fetch,
      schemaSource: () => {
        called = true;
        return OVEN;
      },
    });
    const set = await resolve(loader);
    expect(called).toBe(false);
    expect(set.modules.some((m) => m.argument === "oven")).toBe(true);
    expect(calls.some((c) => c.url.includes("oven.yang"))).toBe(true);
  });
});
