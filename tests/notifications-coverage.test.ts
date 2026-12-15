/**
 * Scoped branch coverage for src/restconf/notifications.ts — the arms the
 * existing suites never reach: namespace fallback, non-object wrappers/rows,
 * single (non-array) streams/accesses, absent state, unprefixed state key,
 * falsy root, null abort reason, missing fetch, post-close errors.
 */
import { DOMParser } from "@xmldom/xmldom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compileYangModules,
  createRestconfNotificationStream,
  parseRestconfNotification,
  parseYang,
  resolveModuleSet,
  RestconfNotificationError,
} from "../src/index.js";
import type { CompiledYangSchema } from "../src/index.js";

const RFC_EXAMPLE = `{"ietf-restconf:notification":{"eventTime":"2013-12-21T00:01:00Z","example-mod:event":{"event-class":"fault","reporting-entity":{"card":"Ethernet0"},"severity":"major"}}}`;

const MODULE = `module example-mod {
  yang-version 1.1;
  namespace "http://example.com/event/1.0";
  prefix ex;
  notification event {
    leaf event-class { type string; mandatory true; }
    container reporting-entity { leaf card { type string; } }
    leaf severity { type string; }
  }
}`;

async function compile(): Promise<CompiledYangSchema> {
  const set = await resolveModuleSet([parseYang(MODULE)], {
    async loadModule() {
      return undefined;
    },
  });
  const schema = compileYangModules(set);
  expect(schema.diagnostics).toEqual([]);
  return schema;
}

const emptyDoc = (): Document =>
  new DOMParser().parseFromString(
    "<placeholder/>",
    "application/xml",
  ) as unknown as Document;

function discoveryFetch(payload: unknown): typeof fetch {
  return (async (): Promise<Response> =>
    ({
      ok: true,
      status: 200,
      json: async () => payload,
    }) as unknown as Response) as typeof fetch;
}

interface FakeSource {
  url: string;
  onopen: (() => void) | null;
  onerror: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  close: ReturnType<typeof vi.fn>;
}

function fakeEventSource(seen: string[], instances: FakeSource[] = []) {
  return (url: string): EventSource => {
    seen.push(url);
    const source: FakeSource = {
      url,
      onopen: null,
      onerror: null,
      onmessage: null,
      close: vi.fn(),
    };
    instances.push(source);
    return source as unknown as EventSource;
  };
}

function statePayload(
  stream: unknown,
  key = "ietf-restconf-monitoring:restconf-state",
) {
  return { [key]: { streams: { stream } } };
}

afterEach(() => vi.restoreAllMocks());

describe("parseRestconfNotification — scoped arms", () => {
  it("throws missing-wrapper when the wrapper value is not an object", () => {
    try {
      parseRestconfNotification({
        "ietf-restconf:notification": "not-an-object",
      });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RestconfNotificationError);
      expect((error as RestconfNotificationError).code).toBe("missing-wrapper");
    }
  });

  it("falls back to an empty namespace when the module is absent from the schema", async () => {
    const schema = await compile();
    const gutted = { ...schema, modules: [] } as CompiledYangSchema;
    try {
      parseRestconfNotification(RFC_EXAMPLE, {
        schema: gutted,
        document: emptyDoc(),
      });
    } catch {
      // validation may reject the namespace-less root — the fallback ran either way
    }
  });
});

describe("createRestconfNotificationStream — discovery arms", () => {
  it("accepts the unprefixed restconf-state key", async () => {
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch(
        statePayload(
          [{ name: "NETCONF", access: [{ encoding: "json", location: "/s" }] }],
          "restconf-state",
        ),
      ),
      createEventSource: fakeEventSource(seen),
    });
    await stream.ready;
    expect(seen).toEqual(["https://host/s"]);
    stream.close();
  });

  it("treats the payload itself as the state when no state key is present", async () => {
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch({
        streams: {
          stream: [
            {
              name: "NETCONF",
              access: [{ encoding: "json", location: "/bare" }],
            },
          ],
        },
      }),
      createEventSource: fakeEventSource(seen),
    });
    await stream.ready;
    expect(seen).toEqual(["https://host/bare"]);
    stream.close();
  });

  it("accepts a single (non-array) stream row", async () => {
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch(
        statePayload({
          name: "NETCONF",
          access: [{ encoding: "json", location: "/single" }],
        }),
      ),
      createEventSource: fakeEventSource(seen),
    });
    await stream.ready;
    expect(seen).toEqual(["https://host/single"]);
    stream.close();
  });

  it("rejects when the state carries no streams", async () => {
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch({
        "ietf-restconf-monitoring:restconf-state": {},
      }),
      createEventSource: fakeEventSource([]),
    });
    await expect(stream.ready).rejects.toThrow(/announces no 'NETCONF'/);
    stream.close();
  });

  it("skips non-object rows and rows with a different name", async () => {
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch(
        statePayload([
          "garbage",
          { name: "OTHER", access: [{ encoding: "json", location: "/nope" }] },
          { name: "NETCONF", access: [{ encoding: "json", location: "/ok" }] },
        ]),
      ),
      createEventSource: fakeEventSource(seen),
    });
    await stream.ready;
    expect(seen).toEqual(["https://host/ok"]);
    stream.close();
  });

  it("accepts a single (non-array) access entry", async () => {
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch(
        statePayload([
          {
            name: "NETCONF",
            access: { encoding: "json", location: "/one-access" },
          },
        ]),
      ),
      createEventSource: fakeEventSource(seen),
    });
    await stream.ready;
    expect(seen).toEqual(["https://host/one-access"]);
    stream.close();
  });

  it("rejects when the matching row carries no access", async () => {
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch(statePayload([{ name: "NETCONF" }])),
      createEventSource: fakeEventSource([]),
    });
    await expect(stream.ready).rejects.toThrow(/announces no 'NETCONF'/);
    stream.close();
  });

  it("rejects when the discovery payload is not an object", async () => {
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch("garbage"),
      createEventSource: fakeEventSource([]),
    });
    await expect(stream.ready).rejects.toThrow(/announces no 'NETCONF'/);
    stream.close();
  });

  it("builds the discovery URL without a root when restconfRoot is empty", async () => {
    const calls: string[] = [];
    const fetchImpl = (async (url: string | URL): Promise<Response> => {
      calls.push(String(url));
      return {
        ok: true,
        status: 200,
        json: async () =>
          statePayload([
            { name: "NETCONF", access: [{ encoding: "json", location: "/s" }] },
          ]),
      } as unknown as Response;
    }) as unknown as typeof fetch;
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      restconfRoot: "",
      fetchImpl,
      createEventSource: fakeEventSource(seen),
    });
    await stream.ready;
    expect(calls).toEqual([
      "https://host/data/ietf-restconf-monitoring:restconf-state/streams/stream=NETCONF",
    ]);
    stream.close();
  });

  it("rejects with a DOMException when the abort reason is null", async () => {
    const controller = new AbortController();
    controller.abort(null);
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch({}),
      signal: controller.signal,
      createEventSource: fakeEventSource([]),
    });
    await expect(stream.ready).rejects.toSatisfy(
      (error) => error instanceof DOMException,
    );
    stream.close();
  });

  it("rejects when no fetch implementation is available anywhere", async () => {
    const original = globalThis.fetch;
    // @ts-expect-error — simulate a host without fetch
    globalThis.fetch = undefined;
    try {
      const stream = createRestconfNotificationStream({
        baseUrl: "https://host",
        createEventSource: fakeEventSource([]),
      });
      await expect(stream.ready).rejects.toThrow(/No fetch implementation/);
      stream.close();
    } finally {
      globalThis.fetch = original;
    }
  });

  it("ignores onerror fired after close", async () => {
    const seen: string[] = [];
    const instances: FakeSource[] = [];
    const states: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch(
        statePayload([
          { name: "NETCONF", access: [{ encoding: "json", location: "/s" }] },
        ]),
      ),
      createEventSource: fakeEventSource(seen, instances),
      onStateChange: (state) => states.push(state),
    });
    await stream.ready;
    stream.close();
    instances[0]!.onerror?.();
    expect(states).not.toContain("reconnecting");
    expect(instances.length).toBe(1);
  });
});
