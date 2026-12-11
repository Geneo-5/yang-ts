/**
 * 10.3.4.4 — createRestconfSubscription: establish (10.3.4.3), then ONE GET on
 * the returned uri through the shared SSE layer; close() aborts the GET and
 * calls delete-subscription; a lost session means a NEW establish-subscription;
 * a 409 on the GET surfaces as a typed error and is never retried blindly.
 */
import { describe, expect, it } from "vitest";
import {
  createRestconfSubscription,
  SubscriptionUriInUseError,
  RestconfRequestError,
} from "../src/index.js";
import type {
  RestconfClient,
  RestconfExecutableRequest,
} from "../src/index.js";

interface EstablishCall {
  body: unknown;
}
interface DeleteCall {
  body: unknown;
}

function establishBody(
  id = 22,
  uri = "https://example.com/restconf/subscriptions/22",
) {
  return { id, uri };
}

function stubClient(
  opts: {
    establishBodies?: unknown[];
    establishError?: unknown;
    deleteError?: unknown;
    sent?: { establish: EstablishCall[]; delete: DeleteCall[] };
  } = {},
): RestconfClient {
  const establish = opts.sent?.establish ?? [];
  const del = opts.sent?.delete ?? [];
  let establishIndex = 0;
  return {
    send: async (request: RestconfExecutableRequest) => {
      const path = request.path;
      if (path.includes(":establish-subscription")) {
        establish.push({ body: request.body });
        if (opts.establishError) {
          throw opts.establishError;
        }
        const bodies = opts.establishBodies ?? [establishBody()];
        const body = bodies[Math.min(establishIndex, bodies.length - 1)];
        establishIndex++;
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => body,
        };
      }
      if (path.includes(":delete-subscription")) {
        del.push({ body: request.body });
        if (opts.deleteError) {
          throw opts.deleteError;
        }
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => ({}),
        };
      }
      throw new Error(`unexpected request: ${path}`);
    },
  };
}

function pendingSseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      // never closes — the subscription stays open
    },
  });
  return {
    ok: true,
    status: 200,
    body: stream,
    headers: new Headers(),
  } as unknown as Response;
}

function sseResponse(frames: string[], torn = false): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      if (torn) {
        controller.error(new Error("torn"));
      } else {
        controller.close();
      }
    },
  });
  return {
    ok: true,
    status: 200,
    body: stream,
    headers: new Headers(),
  } as unknown as Response;
}

function fetchStub(
  responses: Array<Response | (() => Promise<Response>)>,
  calls: string[] = [],
): typeof fetch {
  let index = 0;
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    calls.push(url);
    const next = responses[Math.min(index, responses.length - 1)]!;
    index++;
    return typeof next === "function" ? next() : next;
  }) as typeof fetch;
}

const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

describe("createRestconfSubscription (10.3.4.4)", () => {
  it("establishes, GETs the uri and delivers frames; states go connecting → open", async () => {
    const states: string[] = [];
    const notifications: string[] = [];
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const subscription = createRestconfSubscription({
      client: stubClient({ sent }),
      stream: "NETCONF",
      fetchImpl: fetchStub([
        pendingSseResponse(["data: one\n\n", "data: two\n\n"]),
      ]),
      onNotification: ({ data }) => notifications.push(data),
      onStateChange: (s) => states.push(s),
    });
    await subscription.ready;
    await tick();
    expect(states).toEqual(["connecting", "open"]);
    expect(notifications).toEqual(["one", "two"]);
    expect(sent.establish).toHaveLength(1);
    expect(subscription.subscriptionId).toBe(22);
    expect(subscription.uri).toBe(
      "https://example.com/restconf/subscriptions/22",
    );
    subscription.close();
  });

  it("close() aborts the GET and calls delete-subscription with the id (idempotent)", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const subscription = createRestconfSubscription({
      client: stubClient({ sent }),
      stream: "NETCONF",
      fetchImpl: fetchStub([pendingSseResponse(["data: one\n\n"])]),
    });
    await subscription.ready;
    subscription.close();
    subscription.close();
    await tick();
    expect(sent.delete).toHaveLength(1);
    expect(sent.delete[0]!.body).toEqual({
      "ietf-subscribed-notifications:input": { id: 22 },
    });
  });

  it("host signal abort runs the same cleanup", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const controller = new AbortController();
    const subscription = createRestconfSubscription({
      client: stubClient({ sent }),
      stream: "NETCONF",
      fetchImpl: fetchStub([pendingSseResponse(["data: one\n\n"])]),
      signal: controller.signal,
    });
    await subscription.ready;
    controller.abort();
    await tick();
    expect(sent.delete).toHaveLength(1);
    subscription.close();
  });

  it("a lost session means a NEW establish-subscription and a GET on the new uri", async () => {
    const states: string[] = [];
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const notifications: string[] = [];
    const subscription = createRestconfSubscription({
      client: stubClient({
        sent,
        establishBodies: [
          establishBody(22, "https://example.com/subs/22"),
          establishBody(23, "https://example.com/subs/23"),
        ],
      }),
      stream: "NETCONF",
      reconnect: { delayMs: 1, maxDelayMs: 2 },
      fetchImpl: fetchStub([
        sseResponse(["data: first\n\n"], true), // torn
        pendingSseResponse(["data: second\n\n"]),
      ]),
      onNotification: ({ data }) => notifications.push(data),
      onStateChange: (s) => states.push(s),
    });
    await subscription.ready;
    await new Promise((r) => setTimeout(r, 30));
    expect(sent.establish).toHaveLength(2);
    // the torn stream discards its unread chunk — only the re-established stream delivers
    expect(notifications).toEqual(["second"]);
    expect(states).toContain("reconnecting");
    expect(subscription.subscriptionId).toBe(23);
    expect(subscription.uri).toBe("https://example.com/subs/23");
    subscription.close();
  });

  it("a 409 on the GET surfaces as SubscriptionUriInUseError and is never retried", async () => {
    const errors: unknown[] = [];
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const conflict = {
      ok: false,
      status: 409,
      body: null,
      headers: new Headers(),
    } as unknown as Response;
    const subscription = createRestconfSubscription({
      client: stubClient({ sent }),
      stream: "NETCONF",
      reconnect: { delayMs: 1, maxDelayMs: 2 },
      fetchImpl: fetchStub([conflict]),
      onError: (e) => errors.push(e),
    });
    await expect(subscription.ready).rejects.toBeInstanceOf(
      SubscriptionUriInUseError,
    );
    await new Promise((r) => setTimeout(r, 20));
    expect(errors).toHaveLength(1);
    expect((errors[0] as SubscriptionUriInUseError).uri).toBe(
      "https://example.com/restconf/subscriptions/22",
    );
    expect(sent.establish).toHaveLength(1); // never re-established
    subscription.close();
  });

  it("an establish failure surfaces via onError, rejects ready and sends no GET", async () => {
    const errors: unknown[] = [];
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const fetchCalls: string[] = [];
    const subscription = createRestconfSubscription({
      client: stubClient({
        sent,
        establishError: new RestconfRequestError(501, "nope", {
          errorAppTag: "ietf-subscribed-notifications:replay-unsupported",
        }),
      }),
      stream: "NETCONF",
      reconnect: { delayMs: 50, maxDelayMs: 50 },
      fetchImpl: fetchStub([sseResponse([])], fetchCalls),
      onError: (e) => errors.push(e),
    });
    await expect(subscription.ready).rejects.toThrow(/nope/);
    await tick();
    expect(errors).toHaveLength(1);
    expect(fetchCalls).toHaveLength(0);
    subscription.close();
  });

  it("delete failures other than no-such-subscription go to onError; no-such-subscription is silent", async () => {
    const errors: unknown[] = [];
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const subscription = createRestconfSubscription({
      client: stubClient({
        sent,
        deleteError: new RestconfRequestError(500, "boom"),
      }),
      stream: "NETCONF",
      fetchImpl: fetchStub([pendingSseResponse(["data: x\n\n"])]),
      onError: (e) => errors.push(e),
    });
    await subscription.ready;
    subscription.close();
    await tick();
    expect(errors).toHaveLength(1);

    const silent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const subscription2 = createRestconfSubscription({
      client: stubClient({
        sent: silent,
        deleteError: new RestconfRequestError(404, "gone", {
          errorAppTag: "ietf-subscribed-notifications:no-such-subscription",
        }),
      }),
      stream: "NETCONF",
      fetchImpl: fetchStub([pendingSseResponse(["data: x\n\n"])]),
      onError: (e) => errors.push(e),
    });
    await subscription2.ready;
    subscription2.close();
    await tick();
    expect(errors).toHaveLength(1); // unchanged — 404 is idempotent success
  });

  it("ready resolves when close() happens before the first open", async () => {
    const subscription = createRestconfSubscription({
      client: stubClient(),
      stream: "NETCONF",
      fetchImpl: (async (): Promise<Response> =>
        new Promise(() => undefined)) as typeof fetch, // never answers
    });
    subscription.close();
    await expect(subscription.ready).resolves.toBeUndefined();
  });
});
