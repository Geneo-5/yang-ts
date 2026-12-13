// @vitest-environment jsdom
/**
 * 10.4.6 — useRestconfNotifications: lifecycle with cleanup (StrictMode double
 * effect safe), the four stream states and a bounded buffer of the last N
 * notifications. Discovery failures surface as text, never as an unhandled
 * rejection.
 */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createElement, StrictMode, type ReactElement } from "react";
import { useRestconfNotifications } from "../src/react/index.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

class FakeEventSource {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSED = 2;
  static instances: FakeEventSource[] = [];

  readonly url: string;
  readyState: number = FakeEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  private closed = false;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  close(): void {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }

  get isClosed(): boolean {
    return this.closed;
  }

  fail(): void {
    this.readyState = FakeEventSource.CLOSED;
    this.onerror?.();
  }
}

const DISCOVERED = {
  "ietf-restconf-monitoring:restconf-state": {
    streams: {
      stream: [
        {
          name: "NETCONF",
          access: [
            { encoding: "json", location: "/restconf/streams/netconf-json" },
          ],
        },
      ],
    },
  },
};

const discovery = (async (): Promise<Response> =>
  ({
    ok: true,
    status: 200,
    json: async () => DISCOVERED,
  }) as unknown as Response) as unknown as typeof fetch;

const failingDiscovery = (async (): Promise<Response> =>
  ({
    ok: false,
    status: 500,
    json: async () => ({}),
  }) as unknown as Response) as unknown as typeof fetch;

const createEventSource = (url: string): EventSource =>
  new FakeEventSource(url) as unknown as EventSource;

async function settle(ms = 30): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

interface HookView {
  last: () => ReturnType<typeof useRestconfNotifications>;
  close: () => void;
  unmount: () => void;
}

function mountHook(
  options: Parameters<typeof useRestconfNotifications>[0],
  strict = false,
): HookView {
  const states: ReturnType<typeof useRestconfNotifications>[] = [];
  const Probe = (): ReactElement => {
    states.push(useRestconfNotifications(options));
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

describe("useRestconfNotifications (10.4.6)", () => {
  it("walks connecting → open and buffers notifications", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
    });
    expect(view.last()).toMatchObject({
      state: "connecting",
      notifications: [],
      error: undefined,
    });

    await settle();
    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    expect(view.last().state).toBe("open");

    act(() => {
      FakeEventSource.instances[0]!.onmessage?.({ data: "first" });
    });
    act(() => {
      FakeEventSource.instances[0]!.onmessage?.({ data: "second" });
    });
    expect(view.last().notifications.map((n) => n.data)).toEqual([
      "first",
      "second",
    ]);
    view.unmount();
  });

  it("keeps only the last N notifications", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
      bufferSize: 2,
    });
    await settle();
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    for (const data of ["one", "two", "three"]) {
      act(() => {
        FakeEventSource.instances[0]!.onmessage?.({ data });
      });
    }
    expect(view.last().notifications.map((n) => n.data)).toEqual([
      "two",
      "three",
    ]);
    view.unmount();
  });

  it("is safe under React StrictMode double effects — one live source, one discovery chain", async () => {
    FakeEventSource.instances = [];
    const fetchSpy = vi.fn(discovery);
    const view = mountHook(
      {
        baseUrl: "https://host",
        fetchImpl: fetchSpy as unknown as typeof fetch,
        createEventSource,
      },
      true,
    );
    await settle(60);
    // The first (StrictMode) stream is closed before it can open; exactly one source exists.
    expect(FakeEventSource.instances).toHaveLength(1);
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    expect(view.last().state).toBe("open");
    view.unmount();
  });

  it("walks open → reconnecting → open across a torn stream", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
      reconnect: { delayMs: 5, maxDelayMs: 10 },
    });
    await settle();
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    expect(view.last().state).toBe("open");

    act(() => {
      FakeEventSource.instances[0]!.fail();
    });
    expect(view.last().state).toBe("reconnecting");
    await settle(40);
    expect(FakeEventSource.instances.length).toBeGreaterThanOrEqual(2);
    act(() => {
      FakeEventSource.instances[
        FakeEventSource.instances.length - 1
      ]!.onopen?.();
    });
    expect(view.last().state).toBe("open");
    view.unmount();
  });

  it("close() closes the stream and ignores later messages", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
    });
    await settle();
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    act(() => {
      FakeEventSource.instances[0]!.onmessage?.({ data: "kept" });
    });

    view.close();
    expect(view.last().state).toBe("closed");
    act(() => {
      FakeEventSource.instances[0]!.onmessage?.({ data: "dropped" });
    });
    expect(view.last().notifications.map((n) => n.data)).toEqual(["kept"]);
    view.unmount();
  });

  it("a host signal abort closes the stream", async () => {
    FakeEventSource.instances = [];
    const controller = new AbortController();
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
      signal: controller.signal,
    });
    await settle();
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    expect(view.last().state).toBe("open");

    act(() => {
      controller.abort();
    });
    expect(view.last().state).toBe("closed");
    view.unmount();
  });

  it("surfaces a discovery failure as text, never an unhandled rejection", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: failingDiscovery,
      createEventSource,
    });
    await settle(60);
    expect(view.last().error).toMatch(/500/);
    expect(view.last().state).toBe("connecting");
    expect(FakeEventSource.instances).toHaveLength(0);
    view.unmount();
  });
});

describe("useRestconfNotifications — host option arms", () => {
  it("rides restconfRoot, stream name, query and encoding into the discovery and source", async () => {
    FakeEventSource.instances = [];
    const calls: string[] = [];
    const otherDiscovery = (async (): Promise<Response> =>
      ({
        ok: true,
        status: 200,
        json: async () => ({
          "ietf-restconf-monitoring:restconf-state": {
            streams: {
              stream: [
                {
                  name: "OTHER",
                  access: [
                    {
                      encoding: "json",
                      location: "/restconf/streams/other-json",
                    },
                  ],
                },
              ],
            },
          },
        }),
      }) as unknown as Response) as unknown as typeof fetch;
    const fetchSpy = (async (url: string | URL): Promise<Response> => {
      calls.push(String(url));
      return otherDiscovery(url as never);
    }) as unknown as typeof fetch;
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: fetchSpy,
      createEventSource,
      restconfRoot: "/custom",
      stream: "OTHER",
      encoding: "json",
      query: { startTime: "2026-01-01T00:00:00Z", filter: "keep" },
      bufferSize: 5,
    });
    await settle();
    expect(
      calls.some((call) =>
        call.includes(
          "/custom/data/ietf-restconf-monitoring:restconf-state/streams/stream=OTHER",
        ),
      ),
    ).toBe(true);
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    const url = FakeEventSource.instances[0]!.url;
    expect(url).toContain("start-time=2026-01-01T00%3A00%3A00Z");
    expect(url).toContain("filter=keep");
    act(() => {
      FakeEventSource.instances[0]!.onmessage?.({ data: "rides" });
    });
    expect(view.last().notifications.map((n) => n.data)).toEqual(["rides"]);
    view.unmount();
  });

  it("rides an xml encoding into the discovery filter and surfaces the miss as text", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
      encoding: "xml",
    });
    await settle(60);
    // DISCOVERED announces json access only — the xml miss surfaces as text.
    expect(view.last().error).toMatch(/xml/);
    expect(FakeEventSource.instances).toHaveLength(0);
    view.unmount();
  });

  it("rides withCredentials into the default EventSource factory", async () => {
    FakeEventSource.instances = [];
    const original = globalThis.EventSource;
    const inits: ({ withCredentials?: boolean } | undefined)[] = [];
    class StubEventSource {
      readyState = 0;
      onopen: (() => void) | null = null;
      onerror: (() => void) | null = null;
      onmessage: ((event: { data: string }) => void) | null = null;
      constructor(_url: string, init?: { withCredentials?: boolean }) {
        inits.push(init);
      }
      close(): void {
        this.readyState = 2;
      }
    }
    (globalThis as { EventSource?: unknown }).EventSource = StubEventSource;
    try {
      const view = mountHook({
        baseUrl: "https://host",
        fetchImpl: discovery,
        withCredentials: true,
      });
      await settle();
      expect(inits).toEqual([{ withCredentials: true }]);
      view.unmount();
    } finally {
      (globalThis as { EventSource?: unknown }).EventSource = original;
    }
  });

  it("re-reads bufferSize at push time across a rerender", async () => {
    FakeEventSource.instances = [];
    let options: Parameters<typeof useRestconfNotifications>[0] = {
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
      bufferSize: 2,
    };
    const states: ReturnType<typeof useRestconfNotifications>[] = [];
    const Probe = (): ReactElement => {
      states.push(useRestconfNotifications(options));
      return createElement("div");
    };
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Probe));
    });
    await settle();
    act(() => {
      FakeEventSource.instances[0]!.onopen?.();
    });
    for (const data of ["a", "b", "c"]) {
      act(() => {
        FakeEventSource.instances[0]!.onmessage?.({ data });
      });
    }
    expect(states[states.length - 1]!.notifications.map((n) => n.data)).toEqual(
      ["b", "c"],
    );

    options = {
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
      bufferSize: 1,
    };
    act(() => {
      root.render(createElement(Probe));
    });
    act(() => {
      FakeEventSource.instances[0]!.onmessage?.({ data: "d" });
    });
    expect(states[states.length - 1]!.notifications.map((n) => n.data)).toEqual(
      ["d"],
    );
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("close after unmount is a no-op", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
    });
    await settle();
    const close = view.last().close;
    view.unmount();
    expect(() =>
      act(() => {
        close();
      }),
    ).not.toThrow();
  });
});

describe("useRestconfNotifications — cancelled and non-Error arms", () => {
  it("ignores a ready rejection that lands after unmount", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: failingDiscovery,
      createEventSource,
    });
    view.unmount();
    await settle(60);
    expect(FakeEventSource.instances).toHaveLength(0);
  });

  it("rides a non-Error abort reason as text", async () => {
    FakeEventSource.instances = [];
    const controller = new AbortController();
    controller.abort("aborted-by-host");
    const view = mountHook({
      baseUrl: "https://host",
      fetchImpl: discovery,
      createEventSource,
      signal: controller.signal,
    });
    await settle(60);
    expect(view.last().error).toBe("aborted-by-host");
    view.unmount();
  });
});

describe("useRestconfNotifications — synchronous validation rides as text", () => {
  it("rides an invalid query as error text instead of crashing the tree", async () => {
    FakeEventSource.instances = [];
    const view = mountHook({
      baseUrl: "https://host",
      query: { startTime: "not-a-time" },
    });
    await settle(60);
    expect(view.last().error).toMatch(/start-time/);
    expect(view.last().state).toBe("connecting");
    expect(FakeEventSource.instances).toHaveLength(0);
    view.unmount();
  });
});
