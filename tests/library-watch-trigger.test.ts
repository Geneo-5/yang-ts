/**
 * 10.2.4.3 — the notification trigger of watchYangLibrary: subscribe through
 * 10.3.1 to the NETCONF stream, filter on the library notifications and
 * re-read the id at once; polling keeps working with the trigger disabled.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { watchYangLibrary } from "../src/index.js";
import type { RestconfClient } from "../src/index.js";

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  readonly url: string;
  onopen: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((event: { data: string }) => void) | null = null;
  private closed = false;
  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }
  close(): void { this.closed = true; }
  get isClosed(): boolean { return this.closed; }
}

const DISCOVERED = {
  "ietf-restconf-monitoring:restconf-state": {
    streams: {
      stream: [{
        name: "NETCONF",
        access: [{ encoding: "json", location: "/restconf/streams/netconf-json" }],
      }],
    },
  },
};

const discoveryFetch = (async (): Promise<Response> => ({
  ok: true, status: 200, json: async () => DISCOVERED,
} as unknown as Response)) as unknown as typeof fetch;

const CONTENT_ID_ROUTE = "/restconf/data/ietf-yang-library:yang-library/content-id";

function notificationPayload(name: string, extra: Record<string, unknown> = {}): string {
  return JSON.stringify({
    "ietf-restconf:notification": {
      eventTime: "2026-12-06T10:00:00Z",
      [`ietf-yang-library:${name}`]: { contentId: "ignored", ...extra },
    },
  });
}

function watchRoutes(ids: string[]) {
  let index = 0;
  const seen: string[] = [];
  const client = {
    send: async (request: { path: string }) => {
      seen.push(request.path);
      const id = ids[Math.min(index, ids.length - 1)]!;
      index += 1;
      return {
        status: 200,
        headers: { get: () => null },
        json: async () => ({ "ietf-yang-library:content-id": id }),
      };
    },
  } as unknown as RestconfClient;
  return { client, seen };
}

describe("watchYangLibrary notification trigger (10.2.4.3)", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    FakeEventSource.instances = [];
  });
  afterEach(() => vi.useRealTimers());

  function startWatch(ids: string[], changes: Array<{ previous: string; current: string }>, extra: Record<string, unknown> = {}) {
    const { client, seen } = watchRoutes(ids);
    const stop = watchYangLibrary(client, {
      intervalMs: 60_000,
      libraryResource: "ietf-yang-library:yang-library",
      onChange: c => changes.push(c),
      trigger: { baseUrl: "https://host", fetchImpl: discoveryFetch, createEventSource: url => new FakeEventSource(url) as unknown as EventSource },
      ...extra,
    });
    return { stop, seen };
  }

  it("re-reads the id at once when a library notification arrives", async () => {
    const changes: Array<{ previous: string; current: string }> = [];
    const { stop, seen } = startWatch(["v1", "v2"], changes);
    await vi.advanceTimersByTimeAsync(0);           // baseline poll
    expect(seen).toEqual([CONTENT_ID_ROUTE]);
    await vi.advanceTimersByTimeAsync(0);           // discovery + source open
    expect(FakeEventSource.instances).toHaveLength(1);
    FakeEventSource.instances[0]!.onmessage?.({ data: notificationPayload("yang-library-update") });
    await vi.advanceTimersByTimeAsync(0);           // trigger re-read
    expect(seen).toEqual([CONTENT_ID_ROUTE, CONTENT_ID_ROUTE]);
    expect(changes).toEqual([{ previous: "v1", current: "v2", flavour: "yang-library" }]);
    stop();
  });

  it("ignores notifications that are not library notifications", async () => {
    const changes: Array<{ previous: string; current: string }> = [];
    const { stop, seen } = startWatch(["v1", "v2"], changes);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    FakeEventSource.instances[0]!.onmessage?.({ data: notificationPayload("interface-up") });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([CONTENT_ID_ROUTE]);
    expect(changes).toEqual([]);
    stop();
  });

  it("never trusts the payload: a matching notification with an unchanged id reports nothing", async () => {
    const changes: Array<{ previous: string; current: string }> = [];
    const { stop, seen } = startWatch(["v1", "v1"], changes);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    FakeEventSource.instances[0]!.onmessage?.({ data: notificationPayload("yang-library-change") });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([CONTENT_ID_ROUTE, CONTENT_ID_ROUTE]);   // re-read happened
    expect(changes).toEqual([]);                                   // but nothing changed
    stop();
  });

  it("degrades to polling silently when stream discovery fails", async () => {
    const failingDiscovery = (async (): Promise<Response> => { throw new Error("no stream"); }) as unknown as typeof fetch;
    const changes: Array<{ previous: string; current: string }> = [];
    const { client, seen } = watchRoutes(["v1", "v2"]);
    const stop = watchYangLibrary(client, {
      intervalMs: 1000,
      libraryResource: "ietf-yang-library:yang-library",
      onChange: c => changes.push(c),
      trigger: { baseUrl: "https://host", fetchImpl: failingDiscovery, createEventSource: url => new FakeEventSource(url) as unknown as EventSource },
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([CONTENT_ID_ROUTE]);
    await vi.advanceTimersByTimeAsync(1000);        // next poll: difference reported
    expect(changes).toEqual([{ previous: "v1", current: "v2", flavour: "yang-library" }]);
    stop();
  });

  it("issues no stream when the trigger is disabled", async () => {
    const { client } = watchRoutes(["v1", "v2"]);
    const disabled = watchYangLibrary(client, {
      intervalMs: 1000,
      libraryResource: "ietf-yang-library:yang-library",
      onChange: () => void 0,
      trigger: false,
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeEventSource.instances).toHaveLength(0);
    disabled();
  });

  it("closes the stream on stop", async () => {
    const changes: Array<{ previous: string; current: string }> = [];
    const { stop } = startWatch(["v1"], changes);
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(0);
    expect(FakeEventSource.instances).toHaveLength(1);
    stop();
    expect(FakeEventSource.instances[0]!.isClosed).toBe(true);
  });
});
