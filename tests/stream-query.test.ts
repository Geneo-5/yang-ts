/**
 * 10.3.1 — stream parameters: a `query` option (start-time, stop-time, filter)
 * appended to the discovered stream location (RFC 8040 §4.8, §6.3.1).
 */
import { describe, expect, it, vi } from "vitest";
import { createRestconfNotificationStream } from "../src/index.js";

function discoveryFetch(location: string): typeof fetch {
  return (async (): Promise<Response> =>
    ({
      ok: true,
      status: 200,
      json: async () => ({
        "ietf-restconf-monitoring:restconf-state": {
          streams: {
            stream: [
              { name: "NETCONF", access: [{ encoding: "json", location }] },
            ],
          },
        },
      }),
    }) as unknown as Response) as typeof fetch;
}

function fakeEventSource(seen: string[]) {
  return (url: string): EventSource => {
    seen.push(url);
    return {
      onopen: null,
      onerror: null,
      onmessage: null,
      close: vi.fn(),
    } as unknown as EventSource;
  };
}

describe("stream query parameters (10.3.1)", () => {
  it("appends start-time, stop-time and filter to the discovered location", async () => {
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch("https://host/streams/NETCONF"),
      createEventSource: fakeEventSource(seen),
      query: {
        startTime: "2026-01-01T00:00:00Z",
        stopTime: "2026-06-01T00:00:00Z",
        filter: "severity >= critical",
      },
    });
    await stream.ready;
    expect(seen).toEqual([
      "https://host/streams/NETCONF?start-time=2026-01-01T00%3A00%3A00Z&stop-time=2026-06-01T00%3A00%3A00Z&filter=severity%20%3E%3D%20critical",
    ]);
    stream.close();
  });

  it("joins an existing query with & and leaves the URL untouched without a query", async () => {
    const seen: string[] = [];
    const stream = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch("https://host/streams/NETCONF?replay=true"),
      createEventSource: fakeEventSource(seen),
      query: { filter: "a b" },
    });
    await stream.ready;
    expect(seen[0]).toContain("replay=true&filter=a%20b");
    stream.close();

    const seen2: string[] = [];
    const plain = createRestconfNotificationStream({
      baseUrl: "https://host",
      fetchImpl: discoveryFetch("https://host/streams/NETCONF"),
      createEventSource: fakeEventSource(seen2),
    });
    await plain.ready;
    expect(seen2).toEqual(["https://host/streams/NETCONF"]);
    plain.close();
  });

  it("validates synchronously: empty values and unparseable times throw at call time", () => {
    const base = {
      baseUrl: "https://host",
      fetchImpl: discoveryFetch("https://host/s"),
      createEventSource: fakeEventSource([]),
    };
    expect(() =>
      createRestconfNotificationStream({
        ...base,
        query: { startTime: "not-a-date" },
      }),
    ).toThrow(/start-time/);
    expect(() =>
      createRestconfNotificationStream({ ...base, query: { stopTime: "" } }),
    ).toThrow(/stop-time/);
    expect(() =>
      createRestconfNotificationStream({ ...base, query: { filter: "  " } }),
    ).toThrow(/filter/);
  });
});
