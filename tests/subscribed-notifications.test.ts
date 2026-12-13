/**
 * 10.3.4.2 — discovery of the streams offered through ietf-subscribed-notifications
 * (RFC 8650 §3.2: the "streams" container of ietf-subscribed-notifications, NOT
 * ietf-restconf-monitoring) and the typed RPC errors of RFC 8650 §3.3 in
 * RestconfRequestError (error-app-tag identities of Table 1).
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  discoverSubscribedNotificationStreams,
  createRestconfClient,
  RestconfRequestError,
} from "../src/index.js";
import type { RestconfExecutableRequest } from "../src/index.js";

vi.spyOn(console, "warn").mockImplementation(() => undefined);
afterEach(() => vi.restoreAllMocks());

const STREAMS_BODY = {
  "ietf-subscribed-notifications:stream": [
    {
      name: "NETCONF",
      description: "All NETCONF event records",
      "replay-support": true,
      "replay-log-creation-time": "2026-12-01T00:00:00Z",
      "replay-log-aged-time": "2026-12-05T00:00:00Z",
    },
    { name: "vendor-events", description: "Vendor stream" },
  ],
};

interface Call {
  method: string;
  url: string;
}

function fakeFetch(
  body: unknown,
  status = 200,
  calls: Call[] = [],
): typeof fetch {
  return (async (
    input: RequestInfo | URL,
    init?: RequestInit,
  ): Promise<Response> => {
    const url = String(input);
    calls.push({ method: init?.method ?? "GET", url });
    if (status !== 200) {
      return {
        ok: false,
        status,
        statusText: "ERR",
        json: async () => ({}),
        text: async () => "",
      } as unknown as Response;
    }
    return {
      ok: true,
      status: 200,
      json: async () => body,
      text: async () => JSON.stringify(body),
    } as unknown as Response;
  }) as typeof fetch;
}

describe("discoverSubscribedNotificationStreams (10.3.4.2)", () => {
  it("GETs the streams container and parses typed rows", async () => {
    const calls: Call[] = [];
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      fetchImpl: fakeFetch(STREAMS_BODY, 200, calls),
    });
    expect(calls).toEqual([
      {
        method: "GET",
        url: "http://server/restconf/data/ietf-subscribed-notifications:streams/stream",
      },
    ]);
    expect(rows).toEqual([
      {
        name: "NETCONF",
        description: "All NETCONF event records",
        replaySupport: true,
        replayLogCreationTime: "2026-12-01T00:00:00Z",
        replayLogAgedTime: "2026-12-05T00:00:00Z",
      },
      { name: "vendor-events", description: "Vendor stream" },
    ]);
  });

  it("honours restconfRoot and tolerates a bare stream wrapper", async () => {
    const calls: Call[] = [];
    const bare = { stream: [{ name: "NETCONF" }] };
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      restconfRoot: "/top/restconf",
      fetchImpl: fakeFetch(bare, 200, calls),
    });
    expect(calls[0]!.url).toBe(
      "http://server/top/restconf/data/ietf-subscribed-notifications:streams/stream",
    );
    expect(rows).toEqual([{ name: "NETCONF" }]);
  });

  it("answers an empty list on a 404 (server offers no streams)", async () => {
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      fetchImpl: fakeFetch({}, 404),
    });
    expect(rows).toEqual([]);
  });

  it("throws on other non-OK responses and on an unreadable body", async () => {
    await expect(
      discoverSubscribedNotificationStreams({
        baseUrl: "http://server",
        fetchImpl: fakeFetch({}, 500),
      }),
    ).rejects.toThrow(/500/);
    await expect(
      discoverSubscribedNotificationStreams({
        baseUrl: "http://server",
        fetchImpl: (async (): Promise<Response> =>
          ({
            ok: true,
            status: 200,
            json: async () => {
              throw new Error("bad json");
            },
          }) as unknown as Response) as typeof fetch,
      }),
    ).rejects.toThrow();
  });
});

describe("typed subscription RPC errors (10.3.4.2)", () => {
  function clientWith(body: unknown, status: number) {
    return createRestconfClient({
      baseUrl: "http://server",
      fetchImpl: (async (): Promise<Response> =>
        ({
          ok: false,
          status,
          statusText: "ERR",
          json: async () => body,
          text: async () => JSON.stringify(body),
        }) as unknown as Response) as typeof fetch,
    });
  }
  const RPC = {
    method: "POST",
    path: "/restconf/operations/ietf-subscribed-notifications:establish-subscription",
    headers: {},
    body: {},
  } as unknown as RestconfExecutableRequest;

  function errorsBody(appTag: string, tag = "invalid-value") {
    return {
      "ietf-restconf:errors": {
        error: [
          {
            "error-type": "application",
            "error-tag": tag,
            "error-app-tag": appTag,
            "error-message": "nope",
          },
        ],
      },
    };
  }

  it("maps Table 1 identities onto subscriptionError and keeps errorAppTag verbatim", async () => {
    for (const [appTag, identity, status] of [
      [
        "ietf-subscribed-notifications:no-such-subscription",
        "no-such-subscription",
        404,
      ],
      [
        "ietf-subscribed-notifications:insufficient-resources",
        "insufficient-resources",
        409,
      ],
      [
        "ietf-subscribed-notifications:replay-unsupported",
        "replay-unsupported",
        501,
      ],
      [
        "ietf-subscribed-notifications:encoding-unsupported",
        "encoding-unsupported",
        400,
      ],
      [
        "ietf-subscribed-notifications:filter-unsupported",
        "filter-unsupported",
        400,
      ],
      [
        "ietf-subscribed-notifications:dscp-unavailable",
        "dscp-unavailable",
        400,
      ],
    ] as const) {
      const client = clientWith(errorsBody(appTag), status);
      const error = await client.send(RPC).then(
        () => undefined,
        (e) => e,
      );
      expect(error).toBeInstanceOf(RestconfRequestError);
      const typed = error as RestconfRequestError;
      expect(typed.subscriptionError, appTag).toBe(identity);
      expect(typed.errorAppTag, appTag).toBe(appTag);
      expect(typed.status).toBe(status);
    }
  });

  it("keeps an unknown app-tag verbatim with subscriptionError undefined", async () => {
    const client = clientWith(
      errorsBody("ietf-subscribed-notifications:vendor-thing"),
      400,
    );
    const error = (await client.send(RPC).then(
      () => undefined,
      (e) => e,
    )) as RestconfRequestError;
    expect(error.errorAppTag).toBe(
      "ietf-subscribed-notifications:vendor-thing",
    );
    expect(error.subscriptionError).toBeUndefined();
  });

  it("leaves both undefined when the body carries no app-tag", async () => {
    const client = clientWith(
      {
        "ietf-restconf:errors": {
          error: [
            {
              "error-type": "application",
              "error-tag": "invalid-value",
              "error-message": "nope",
            },
          ],
        },
      },
      400,
    );
    const error = (await client.send(RPC).then(
      () => undefined,
      (e) => e,
    )) as RestconfRequestError;
    expect(error.errorAppTag).toBeUndefined();
    expect(error.subscriptionError).toBeUndefined();
  });
});

describe("discoverSubscribedNotificationStreams — defensive arms", () => {
  it("unwraps { value: ... } leaves recursively", async () => {
    const body = {
      "ietf-subscribed-notifications:stream": [
        { name: { value: { value: "NETCONF" } } },
      ],
    };
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      fetchImpl: fakeFetch(body),
    });
    expect(rows).toEqual([{ name: "NETCONF" }]);
  });

  it("answers [] for a non-object payload", async () => {
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      fetchImpl: fakeFetch("nope"),
    });
    expect(rows).toEqual([]);
  });

  it("tolerates a single (non-array) stream row", async () => {
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      fetchImpl: fakeFetch({ stream: { name: "NETCONF" } }),
    });
    expect(rows).toEqual([{ name: "NETCONF" }]);
  });

  it("skips rows without a usable name", async () => {
    const body = {
      stream: [{ description: "no name" }, { name: "NETCONF" }],
    };
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      fetchImpl: fakeFetch(body),
    });
    expect(rows).toEqual([{ name: "NETCONF" }]);
  });

  it("falls back to globalThis.fetch when fetchImpl is absent", async () => {
    const original = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL): Promise<Response> => {
      calls.push(String(input));
      return {
        ok: true,
        status: 200,
        json: async () => ({ stream: [{ name: "NETCONF" }] }),
        text: async () => "",
      } as unknown as Response;
    }) as typeof fetch;
    try {
      const rows = await discoverSubscribedNotificationStreams({
        baseUrl: "http://server",
      });
      expect(rows).toEqual([{ name: "NETCONF" }]);
      expect(calls[0]).toContain(
        "/restconf/data/ietf-subscribed-notifications:streams/stream",
      );
    } finally {
      globalThis.fetch = original;
    }
  });

  it("throws when no fetch implementation is available", async () => {
    const original = globalThis.fetch;
    (globalThis as { fetch?: unknown }).fetch = undefined;
    try {
      await expect(
        discoverSubscribedNotificationStreams({ baseUrl: "http://server" }),
      ).rejects.toThrow(/No fetch implementation/);
    } finally {
      globalThis.fetch = original;
    }
  });

  it("honours an empty restconfRoot and rides the signal", async () => {
    const calls: Array<{ url: string; signal?: AbortSignal | null }> = [];
    const controller = new AbortController();
    const rows = await discoverSubscribedNotificationStreams({
      baseUrl: "http://server",
      restconfRoot: "",
      signal: controller.signal,
      fetchImpl: (async (
        input: RequestInfo | URL,
        init?: RequestInit,
      ): Promise<Response> => {
        calls.push(
          init?.signal !== undefined
            ? { url: String(input), signal: init.signal }
            : { url: String(input) },
        );
        return {
          ok: true,
          status: 200,
          json: async () => ({ stream: [{ name: "NETCONF" }] }),
          text: async () => "",
        } as unknown as Response;
      }) as typeof fetch,
    });
    expect(calls[0]!.url).toBe(
      "http://server/data/ietf-subscribed-notifications:streams/stream",
    );
    expect(calls[0]!.signal).toBe(controller.signal);
    expect(rows).toEqual([{ name: "NETCONF" }]);
  });
});
