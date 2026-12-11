/**
 * 10.2.4 — schema-change detection: readYangLibraryId reads the RFC 8525
 * content-id / RFC 7895 module-set-id through the client; watchYangLibrary
 * polls, establishes a baseline silently, reports later differences and
 * routes failed polls to onError without ever reporting them as changes.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { readYangLibraryId, watchYangLibrary } from "../src/index.js";
import type { RestconfClient } from "../src/index.js";

interface FakeReply {
  status?: number;
  body?: unknown;
}

function fakeClient(
  routes: Record<string, FakeReply>,
  seen: string[],
): RestconfClient {
  return {
    send: async (request: { path: string }) => {
      seen.push(request.path);
      const reply = routes[request.path];
      if (!reply) {
        const error = new Error("HTTP 404") as Error & { status?: number };
        error.status = 404;
        throw error;
      }
      if ((reply.status ?? 200) >= 400) {
        const error = new Error(`HTTP ${reply.status ?? 0}`) as Error & {
          status?: number;
        };
        if (reply.status !== undefined) {
          error.status = reply.status;
        }
        throw error;
      }
      return {
        status: reply.status ?? 200,
        headers: { get: () => null },
        json: async () => reply.body,
      };
    },
  } as unknown as RestconfClient;
}

const VERSION_ROUTE = "/restconf/yang-library-version";
const CONTENT_ID_ROUTE =
  "/restconf/data/ietf-yang-library:yang-library/content-id";
const MODULE_SET_ID_ROUTE =
  "/restconf/data/ietf-yang-library:modules-state/module-set-id";

describe("readYangLibraryId (10.2.4.1)", () => {
  it("reads the RFC 8525 content-id under yang-library", async () => {
    const seen: string[] = [];
    const client = fakeClient(
      {
        [CONTENT_ID_ROUTE]: {
          body: { "ietf-yang-library:content-id": "abc123" },
        },
      },
      seen,
    );
    const result = await readYangLibraryId(client, {
      libraryResource: "ietf-yang-library:yang-library",
    });
    expect(result).toEqual({ id: "abc123", flavour: "yang-library" });
    expect(seen).toEqual([CONTENT_ID_ROUTE]);
  });

  it("reads the RFC 7895 module-set-id under modules-state", async () => {
    const seen: string[] = [];
    const client = fakeClient(
      {
        [MODULE_SET_ID_ROUTE]: {
          body: { "ietf-yang-library:module-set-id": ["set-9"] },
        },
      },
      seen,
    );
    const result = await readYangLibraryId(client, {
      libraryResource: "ietf-yang-library:modules-state",
    });
    expect(result).toEqual({ id: "set-9", flavour: "modules-state" });
    expect(seen).toEqual([MODULE_SET_ID_ROUTE]);
  });

  it("detects the flavour with 'auto' and reads the matching leaf", async () => {
    const seen: string[] = [];
    const client = fakeClient(
      {
        [VERSION_ROUTE]: {
          body: { "ietf-restconf:yang-library-version": "2019-01-04" },
        },
        [CONTENT_ID_ROUTE]: {
          body: { "ietf-yang-library:content-id": "auto-8525" },
        },
      },
      seen,
    );
    const result = await readYangLibraryId(client, { libraryResource: "auto" });
    expect(result).toEqual({ id: "auto-8525", flavour: "yang-library" });
    expect(seen).toEqual([VERSION_ROUTE, CONTENT_ID_ROUTE]);
  });

  it("detects via 'auto': 404 falls back, a missing leaf throws, an unknown resource throws", async () => {
    const notFound = fakeClient(
      {
        [MODULE_SET_ID_ROUTE]: {
          body: { "ietf-yang-library:module-set-id": "pre-nmad" },
        },
      },
      [],
    );
    const fallback = await readYangLibraryId(notFound, {
      libraryResource: "auto",
    });
    expect(fallback).toEqual({ id: "pre-nmad", flavour: "modules-state" });

    const missingLeaf = fakeClient(
      { [VERSION_ROUTE]: { body: { unexpected: true } } },
      [],
    );
    await expect(
      readYangLibraryId(missingLeaf, { libraryResource: "auto" }),
    ).rejects.toThrow(/yang-library-version/);

    const unknown = fakeClient({}, []);
    await expect(
      readYangLibraryId(unknown, {
        libraryResource: "ietf-yang-library:bogus",
      }),
    ).rejects.toThrow(/Unsupported libraryResource/);
  });

  it("throws when the leaf is missing", async () => {
    const client = fakeClient(
      { [CONTENT_ID_ROUTE]: { body: { unexpected: true } } },
      [],
    );
    await expect(
      readYangLibraryId(client, {
        libraryResource: "ietf-yang-library:yang-library",
      }),
    ).rejects.toThrow(/content-id/);
  });
});

describe("watchYangLibrary (10.2.4.2)", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  function watchRoutes(ids: string[]) {
    // each poll pops the next id; routes answer by current index via a closure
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

  it("establishes the baseline silently, then reports later differences", async () => {
    const { client } = watchRoutes(["v1", "v1", "v2"]);
    const changes: Array<{
      previous: string;
      current: string;
      flavour: string;
    }> = [];
    const stop = watchYangLibrary(client, {
      intervalMs: 1000,
      libraryResource: "ietf-yang-library:yang-library",
      onChange: (c) => changes.push(c),
    });
    await vi.advanceTimersByTimeAsync(0); // first poll: baseline, no change
    expect(changes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000); // same id: no change
    expect(changes).toEqual([]);
    await vi.advanceTimersByTimeAsync(1000); // different id: reported
    expect(changes).toEqual([
      { previous: "v1", current: "v2", flavour: "yang-library" },
    ]);
    stop();
  });

  it("honours initialId by reporting a difference on the first poll", async () => {
    const { client } = watchRoutes(["v2"]);
    const changes: Array<{ previous: string; current: string }> = [];
    const stop = watchYangLibrary(client, {
      intervalMs: 1000,
      libraryResource: "ietf-yang-library:yang-library",
      initialId: "v1",
      onChange: (c) => changes.push(c),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(changes).toEqual([
      { previous: "v1", current: "v2", flavour: "yang-library" },
    ]);
    stop();
  });

  it("routes a failed poll to onError and keeps the baseline", async () => {
    let poll = 0;
    const errors: unknown[] = [];
    const changes: unknown[] = [];
    const client = {
      send: async () => {
        poll += 1;
        if (poll === 2) {
          throw new Error("HTTP 500");
        }
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => ({
            "ietf-yang-library:content-id": poll === 1 ? "v1" : "v3",
          }),
        };
      },
    } as unknown as RestconfClient;
    const stop = watchYangLibrary(client, {
      intervalMs: 1000,
      libraryResource: "ietf-yang-library:yang-library",
      onChange: (c) => changes.push(c),
      onError: (e) => errors.push(e),
    });
    await vi.advanceTimersByTimeAsync(0); // baseline v1
    await vi.advanceTimersByTimeAsync(1000); // failed poll → onError
    await vi.advanceTimersByTimeAsync(1000); // v3 → change from v1
    expect(errors).toHaveLength(1);
    expect(changes).toEqual([
      { previous: "v1", current: "v3", flavour: "yang-library" },
    ]);
    stop();
  });

  it("stops polling on abort and clamps the interval to at least 1000 ms", async () => {
    const { client, seen } = watchRoutes(["v1", "v2"]);
    const controller = new AbortController();
    const changes: unknown[] = [];
    watchYangLibrary(client, {
      intervalMs: 1,
      libraryResource: "ietf-yang-library:yang-library",
      signal: controller.signal,
      onChange: (c) => changes.push(c),
    });
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(999);
    expect(seen.length).toBe(1); // clamped: nothing fires before 1000 ms
    await vi.advanceTimersByTimeAsync(1);
    expect(seen.length).toBe(2);
    controller.abort();
    const before = seen.length;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(seen.length).toBe(before);
  });
});

describe("readYangLibraryId gap arms", () => {
  it("throws when the payload is not an object", async () => {
    for (const body of [["x"], "str", 42]) {
      const client = fakeClient({ [CONTENT_ID_ROUTE]: { body } }, []);
      await expect(
        readYangLibraryId(client, {
          libraryResource: "ietf-yang-library:yang-library",
        }),
      ).rejects.toThrow(/content-id/);
    }
  });

  it("rethrows a non-404 detection failure", async () => {
    const client = fakeClient(
      { [VERSION_ROUTE]: { status: 500, body: {} } },
      [],
    );
    await expect(
      readYangLibraryId(client, { libraryResource: "auto" }),
    ).rejects.toThrow(/HTTP 500/);
  });
});

describe("watchYangLibrary gap arms", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("clamps the default interval and polls on the clamped schedule", async () => {
    let index = 0;
    const ids = ["v1", "v2"];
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
    const changes: unknown[] = [];
    const stop = watchYangLibrary(client, {
      libraryResource: "ietf-yang-library:yang-library",
      onChange: (c) => changes.push(c),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(59_999);
    expect(seen).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(seen).toHaveLength(2);
    expect(changes).toEqual([
      { previous: "v1", current: "v2", flavour: "yang-library" },
    ]);
    stop();
  });

  it("detects the flavour with 'auto' during polling", async () => {
    let index = 0;
    const ids = ["v1", "v2"];
    const seen: string[] = [];
    const client = {
      send: async (request: { path: string }) => {
        seen.push(request.path);
        if (request.path === VERSION_ROUTE) {
          return {
            status: 200,
            headers: { get: () => null },
            json: async () => ({
              "ietf-restconf:yang-library-version": "2019-01-04",
            }),
          };
        }
        const id = ids[Math.min(index, ids.length - 1)]!;
        index += 1;
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => ({ "ietf-yang-library:content-id": id }),
        };
      },
    } as unknown as RestconfClient;
    const changes: unknown[] = [];
    const stop = watchYangLibrary(client, {
      intervalMs: 1000,
      onChange: (c) => changes.push(c),
    });
    await vi.advanceTimersByTimeAsync(0);
    expect(seen).toEqual([VERSION_ROUTE, CONTENT_ID_ROUTE]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(changes).toEqual([
      { previous: "v1", current: "v2", flavour: "yang-library" },
    ]);
    stop();
  });
});
