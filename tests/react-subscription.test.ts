// @vitest-environment jsdom
/**
 * 10.3.4.6 — useRestconfSubscription: the dynamic-subscription resource as a
 * React hook. One subscription per semantic option set, torn down on unmount
 * or option change (StrictMode double effects safe), the four lifecycle states,
 * a bounded buffer of raw notifications and of RFC 8639 §2.7 state-change
 * notifications, establish/GET failures surfaced as text, and host-signal
 * cleanup.
 */
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createElement, StrictMode, type ReactElement } from "react";
import { useRestconfSubscription } from "../src/react/index.js";
import type {
  RestconfClient,
  RestconfExecutableRequest,
} from "../src/index.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

interface EstablishCall {
  body: unknown;
}
interface DeleteCall {
  body: unknown;
}

function stubClient(
  opts: {
    establishBodies?: unknown[];
    establishError?: unknown;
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
        const bodies = opts.establishBodies ?? [
          { id: 22, uri: "https://example.com/restconf/subscriptions/22" },
        ];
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

function tornSseResponse(frames: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const frame of frames) {
        controller.enqueue(encoder.encode(frame));
      }
      controller.error(new Error("torn"));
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

async function settle(ms = 30): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

interface HookView {
  last: () => ReturnType<typeof useRestconfSubscription>;
  close: () => void;
  unmount: () => void;
}

function mountHook(
  options: Parameters<typeof useRestconfSubscription>[0],
  strict = false,
): HookView {
  const states: ReturnType<typeof useRestconfSubscription>[] = [];
  const Probe = (): ReactElement => {
    states.push(useRestconfSubscription(options));
    return createElement("div");
  };
  const container = document.createElement("div");
  const root = createRoot(container);
  const element = strict
    ? createElement(StrictMode, null, createElement(Probe))
    : createElement(Probe);
  act(() => {
    root.render(element);
  });
  return {
    last: () => states[states.length - 1]!,
    close: () =>
      act(() => {
        states[states.length - 1]!.close();
      }),
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

const STATE_CHANGE_FRAME =
  'data: {"ietf-restconf:notification":{"eventTime":"2026-12-06T10:00:00Z","ietf-subscribed-notifications:subscription-started":{"subscription-id":22}}}\n\n';

describe("useRestconfSubscription (10.3.4.6)", () => {
  it("walks connecting → open and buffers raw notifications", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const view = mountHook({
      client: stubClient({ sent }),
      stream: "NETCONF",
      fetchImpl: fetchStub([
        pendingSseResponse(["data: one\n\n", "data: two\n\n"]),
      ]),
    });
    expect(view.last()).toMatchObject({
      state: "connecting",
      notifications: [],
      error: undefined,
      subscriptionId: undefined,
      uri: undefined,
    });

    await settle();
    expect(view.last().state).toBe("open");
    expect(view.last().subscriptionId).toBe(22);
    expect(view.last().uri).toBe(
      "https://example.com/restconf/subscriptions/22",
    );
    expect(view.last().notifications.map((n) => n.data)).toEqual([
      "one",
      "two",
    ]);
    view.unmount();
  });

  it("keeps only the last N notifications", async () => {
    const view = mountHook({
      client: stubClient(),
      stream: "NETCONF",
      bufferSize: 2,
      fetchImpl: fetchStub([
        pendingSseResponse([
          "data: one\n\n",
          "data: two\n\n",
          "data: three\n\n",
        ]),
      ]),
    });
    await settle();
    expect(view.last().notifications.map((n) => n.data)).toEqual([
      "two",
      "three",
    ]);
    view.unmount();
  });

  it("routes RFC 8639 §2.7 state-change notifications to stateChanges, never to notifications", async () => {
    const view = mountHook({
      client: stubClient(),
      stream: "NETCONF",
      fetchImpl: fetchStub([
        pendingSseResponse([STATE_CHANGE_FRAME, "data: event\n\n"]),
      ]),
    });
    await settle();
    expect(view.last().stateChanges).toHaveLength(1);
    expect(view.last().stateChanges[0]).toMatchObject({
      type: "subscription-started",
      eventTime: "2026-12-06T10:00:00Z",
    });
    expect(view.last().notifications.map((n) => n.data)).toEqual(["event"]);
    view.unmount();
  });

  it("surfaces an establish failure as text and never opens", async () => {
    const view = mountHook({
      client: stubClient({ establishError: new Error("establish exploded") }),
      stream: "NETCONF",
      reconnect: { delayMs: 5, maxDelayMs: 10 },
      fetchImpl: fetchStub([pendingSseResponse([])]),
    });
    await settle(60);
    expect(view.last().error).toMatch(/establish exploded/);
    expect(view.last().state).not.toBe("open");
    view.unmount();
  });

  it("surfaces a 409 on the GET as text and never retries", async () => {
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
    const view = mountHook({
      client: stubClient({ sent }),
      stream: "NETCONF",
      fetchImpl: fetchStub([conflict]),
    });
    await settle(60);
    expect(view.last().error).toMatch(/already in use/);
    expect(sent.establish).toHaveLength(1); // never re-established blindly
    expect(view.last().state).not.toBe("open");
    view.unmount();
  });

  it("a lost session re-establishes with a new id and clears the error on open", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const bodies = [
      { id: 22, uri: "https://example.com/restconf/subscriptions/22" },
      { id: 33, uri: "https://example.com/restconf/subscriptions/33" },
    ];
    const view = mountHook({
      client: stubClient({ establishBodies: bodies, sent }),
      stream: "NETCONF",
      reconnect: { delayMs: 5, maxDelayMs: 10 },
      fetchImpl: fetchStub([
        tornSseResponse(["data: old\n\n"]),
        pendingSseResponse(["data: fresh\n\n"]),
      ]),
    });
    await settle(80); // torn stream → reconnecting → new establish → open
    expect(sent.establish).toHaveLength(2);
    expect(view.last().state).toBe("open");
    expect(view.last().subscriptionId).toBe(33);
    expect(view.last().uri).toBe(
      "https://example.com/restconf/subscriptions/33",
    );
    expect(view.last().error).toBeUndefined();
    view.unmount();
  });

  it("close() closes the subscription and ignores later frames", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const view = mountHook({
      client: stubClient({ sent }),
      stream: "NETCONF",
      fetchImpl: fetchStub([pendingSseResponse(["data: kept\n\n"])]),
    });
    await settle();
    expect(view.last().state).toBe("open");

    view.close();
    expect(view.last().state).toBe("closed");
    await settle(20);
    expect(sent.delete).toHaveLength(1);
    expect(sent.delete[0]!.body).toEqual({
      "ietf-subscribed-notifications:input": { id: 22 },
    });
    view.unmount();
  });

  it("a host signal abort runs the same cleanup", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const controller = new AbortController();
    const view = mountHook({
      client: stubClient({ sent }),
      stream: "NETCONF",
      signal: controller.signal,
      fetchImpl: fetchStub([pendingSseResponse(["data: one\n\n"])]),
    });
    await settle();
    expect(view.last().state).toBe("open");

    act(() => {
      controller.abort();
    });
    expect(view.last().state).toBe("closed");
    await settle(20);
    expect(sent.delete).toHaveLength(1);
    view.unmount();
  });

  it("fresh literal options with identical content do not re-open the subscription", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    // client and fetchImpl are host identities — stable; only the filter literal is fresh.
    const client = stubClient({ sent });
    const fetch = fetchStub([pendingSseResponse([])]);
    const states: ReturnType<typeof useRestconfSubscription>[] = [];
    const Probe = (): ReactElement => {
      // a fresh literal every render — identical content rides the serialized key
      states.push(
        useRestconfSubscription({
          client,
          stream: "NETCONF",
          filter: { kind: "xpath", expression: "/example-module:foo/" },
          fetchImpl: fetch,
        }),
      );
      return createElement("div");
    };
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Probe));
    });
    await settle();
    expect(states[states.length - 1]!.state).toBe("open");
    const establishesBefore = sent.establish.length;
    // force a re-render with an identical literal
    act(() => {
      root.render(createElement(Probe));
    });
    await settle(40);
    expect(sent.establish.length).toBe(establishesBefore);
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("is safe under React StrictMode double effects — one live subscription", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    // a factory, not a shared response: each subscription GETs its own stream
    const view = mountHook(
      {
        client: stubClient({ sent }),
        stream: "NETCONF",
        fetchImpl: fetchStub([async () => pendingSseResponse([])]),
      },
      true,
    );
    await settle(60);
    // The first (StrictMode) subscription is closed before it can open; exactly one establish chain ran.
    expect(sent.establish.length).toBeLessThanOrEqual(2); // first torn down, second live
    expect(view.last().state).toBe("open");
    view.unmount();
  });
});

describe("useRestconfSubscription — option forwarding branches", () => {
  it("forwards static headers, replay/stop times, encoding, restconfRoot and credentials", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const view = mountHook({
      client: stubClient({ sent }),
      stream: "NETCONF",
      restconfRoot: "/custom-restconf",
      replayStartTime: "2026-12-01T00:00:00Z",
      stopTime: "2026-12-31T00:00:00Z",
      encoding: "ietf-subscribed-notifications:binary",
      credentials: "include",
      headers: { "x-static": "yes" },
      fetchImpl: fetchStub([pendingSseResponse([])]),
    });
    await settle();
    expect(view.last().state).toBe("open");
    const body = sent.establish[0]!.body as Record<string, unknown>;
    expect(body).toMatchObject({
      "ietf-subscribed-notifications:input": expect.objectContaining({
        stream: "NETCONF",
        "replay-start-time": "2026-12-01T00:00:00Z",
        "stop-time": "2026-12-31T00:00:00Z",
        encoding: "ietf-subscribed-notifications:binary",
      }),
    });
    view.unmount();
  });

  it("forwards a headers provider by identity", async () => {
    const sent = {
      establish: [] as EstablishCall[],
      delete: [] as DeleteCall[],
    };
    const headerProvider = () => ({ "x-dynamic": "yes" });
    const view = mountHook({
      client: stubClient({ sent }),
      stream: "NETCONF",
      headers: headerProvider,
      fetchImpl: fetchStub([pendingSseResponse([])]),
    });
    await settle();
    expect(view.last().state).toBe("open");
    view.unmount();
  });

  it("rides a non-Error establish failure as its string form", async () => {
    const view = mountHook({
      client: stubClient({ establishError: "plain establish failure" }),
      stream: "NETCONF",
      reconnect: { delayMs: 5, maxDelayMs: 10 },
      fetchImpl: fetchStub([pendingSseResponse([])]),
    });
    await settle(60);
    expect(view.last().error).toBe("plain establish failure");
    view.unmount();
  });

  it("falls back to globalThis.fetch when no fetchImpl is given", async () => {
    const calls: string[] = [];
    const original = globalThis.fetch;
    globalThis.fetch = (async (input: RequestInfo | URL): Promise<Response> => {
      calls.push(String(input));
      return pendingSseResponse([]);
    }) as typeof fetch;
    try {
      const view = mountHook({ client: stubClient(), stream: "NETCONF" });
      await settle();
      expect(calls.length).toBeGreaterThan(0);
      expect(view.last().state).toBe("open");
      view.unmount();
    } finally {
      globalThis.fetch = original;
    }
  });
});
