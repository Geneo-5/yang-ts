/**
 * 10.1.2 — one meaning for `baseUrl` and the RESTCONF root. `baseUrl` is the
 * server origin everywhere; `restconfRoot` (default `/restconf`) is an option
 * of the loader and the notification stream. A loader `baseUrl` that already
 * ends with the default root keeps working (deprecated, one-time note).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createRestconfClient,
  createRestconfModuleLoader,
  createRestconfNotificationStream,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { createRestconfGetRequest } from "../src/index.js";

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
  library: unknown,
  schemaSources: Record<string, string | undefined>,
  calls: Call[],
) {
  const impl = async (url: string | URL): Promise<Response> => {
    const urlText = String(url);
    calls.push({ url: urlText });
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

const LIBRARY = {
  "ietf-yang-library:modules-state": {
    module: [
      {
        name: "oven",
        revision: "2020-01-01",
        "conformance-type": "implement",
        location: "https://host/schemas/oven.yang",
      },
    ],
  },
};

afterEach(() => vi.restoreAllMocks());

describe("one meaning for baseUrl and the RESTCONF root (10.1.2)", () => {
  it("loader: origin baseUrl + non-default root builds library and schema URLs on that root", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host",
      restconfRoot: "/api/restconf",
      fetchImpl: fakeFetch(LIBRARY, { "schemas/oven": OVEN }, calls),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      calls.some(
        (call) =>
          call.url ===
          "https://host/api/restconf/data/ietf-yang-library:modules-state",
      ),
    ).toBe(true);
  });

  it("loader: a baseUrl ending with the default root keeps working (deprecated, warns once)", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      fetchImpl: fakeFetch(LIBRARY, { "schemas/oven": OVEN }, calls),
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
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0]![0]).toMatch(/deprecat/i);
  });

  it("loader: an explicit restconfRoot is never stripped from baseUrl", async () => {
    const calls: Call[] = [];
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host/restconf",
      restconfRoot: "/api/restconf",
      fetchImpl: fakeFetch(LIBRARY, { "schemas/oven": OVEN }, calls),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      calls.some(
        (call) =>
          call.url ===
          "https://host/restconf/api/restconf/data/ietf-yang-library:modules-state",
      ),
    ).toBe(true);
  });

  it("loader: schema fallback follows the server root in the new form", async () => {
    const calls: Call[] = [];
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "oven",
            revision: "2020-01-01",
            "conformance-type": "implement",
          },
        ],
      },
    };
    const loader = createRestconfModuleLoader({
      baseUrl: "https://host",
      restconfRoot: "/api/restconf",
      fetchImpl: fakeFetch(library, { "yang?module=oven": OVEN }, calls),
    });
    const set = await resolveModuleSet([parseYang(BREAD)], loader);
    expect(set.diagnostics).toEqual([]);
    expect(
      calls.some(
        (call) =>
          call.url === "https://host/yang?module=oven&revision=2020-01-01",
      ),
    ).toBe(true);
  });

  it("stream: non-default root discovers under that root", async () => {
    const discoveryUrls: string[] = [];
    const fetchImpl = (async (url: string | URL): Promise<Response> => {
      discoveryUrls.push(String(url));
      return {
        ok: true,
        status: 200,
        json: async () => ({
          "ietf-restconf-monitoring:restconf-state": {
            streams: {
              stream: [
                {
                  name: "NETCONF",
                  access: [
                    { encoding: "json", location: "/streams/netconf-json" },
                  ],
                },
              ],
            },
          },
        }),
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const subscription = createRestconfNotificationStream({
      baseUrl: "https://host",
      restconfRoot: "/api/restconf",
      fetchImpl,
      createEventSource: () =>
        ({
          close() {
            /* noop */
          },
        }) as unknown as EventSource,
    });
    await subscription.ready;
    expect(discoveryUrls).toEqual([
      "https://host/api/restconf/data/ietf-restconf-monitoring:restconf-state/streams/stream=NETCONF",
    ]);
    subscription.close();
  });

  it("client: a builder path carrying a non-default root reaches the origin unchanged", async () => {
    const urls: string[] = [];
    const fetchImpl = (async (url: string | URL): Promise<Response> => {
      urls.push(String(url));
      return {
        ok: true,
        status: 200,
        headers: new Headers(),
        json: async () => ({}),
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const client = createRestconfClient({ baseUrl: "https://host", fetchImpl });
    await client.send(createRestconfGetRequest([], "/api/restconf"));
    expect(urls).toEqual(["https://host/api/restconf/data"]);
  });
});
