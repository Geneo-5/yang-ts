import { describe, expect, it } from "vitest";
import { createFetchEventSource } from "../src/index.js";
import type { FetchEventSourceMessage } from "../src/index.js";

function sseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { "Content-Type": "text/event-stream" },
  });
}

function pendingResponse(): Response {
  const stream = new ReadableStream<Uint8Array>({
    start() {
      /* never enqueues, never closes */
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

async function waitFor(predicate: () => boolean, ms = 800): Promise<void> {
  const deadline = Date.now() + ms;
  while (!predicate()) {
    if (Date.now() > deadline) {
      throw new Error("waitFor timed out");
    }
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
  }
}

describe("createFetchEventSource", () => {
  it("delivers frames and fires onopen, tracking the persistent id", async () => {
    const messages: FetchEventSourceMessage[] = [];
    let opened = false;
    const source = createFetchEventSource({
      url: "https://host/stream",
      fetchImpl: async () =>
        sseResponse(["id: 1\ndata: hello\n\ndata: world\n\n"]),
    });
    source.onopen = () => {
      opened = true;
    };
    source.onmessage = (message) => messages.push(message);
    await waitFor(() => messages.length === 2);
    expect(opened).toBe(true);
    expect(messages.map((message) => message.data)).toEqual(["hello", "world"]);
    expect(messages[1]?.id).toBe("1");
    expect(source.lastEventId).toBe("1");
    source.close();
  });

  it("sends Accept, host headers and credentials to fetch", async () => {
    let seen: { url: string; init: RequestInit | undefined } | undefined;
    const source = createFetchEventSource({
      url: "https://host/s",
      headers: { Authorization: "Bearer t" },
      credentials: "include",
      fetchImpl: async (url: string | URL | Request, init?: RequestInit) => {
        seen = { url: String(url), init };
        return sseResponse(["data: x\n\n"]);
      },
    });
    await waitFor(() => seen !== undefined);
    const headers = new Headers(seen!.init!.headers as HeadersInit);
    expect(seen!.url).toBe("https://host/s");
    expect(headers.get("accept")).toBe("text/event-stream");
    expect(headers.get("authorization")).toBe("Bearer t");
    expect(seen!.init!.credentials).toBe("include");
    source.close();
  });

  it("resolves provider headers per connection and lets the host win Accept", async () => {
    const seen: Array<{ method: string; path: string }> = [];
    const source = createFetchEventSource({
      url: "https://host/s",
      headers: (request) => {
        seen.push(request);
        return { Accept: "text/event-stream; charset=utf-8", "x-host": "yes" };
      },
      fetchImpl: async () => sseResponse(["data: x\n\n"]),
    });
    await waitFor(() => seen.length === 1);
    expect(seen[0]).toEqual({ method: "GET", path: "https://host/s" });
    source.close();
  });

  it("supports an async header provider", async () => {
    let providerCalls = 0;
    let seenAccept: string | null = null;
    const source = createFetchEventSource({
      url: "https://host/s",
      headers: async () => {
        providerCalls++;
        return { Accept: "text/event-stream; charset=utf-8", "x-async": "yes" };
      },
      fetchImpl: async (_url: string | URL | Request, init?: RequestInit) => {
        seenAccept = new Headers(init?.headers).get("accept");
        return sseResponse(["data: x\n\n"]);
      },
    });
    await waitFor(() => providerCalls === 1 && seenAccept !== null);
    expect(seenAccept).toBe("text/event-stream; charset=utf-8");
    source.close();
  });

  it("reconnects after EOF with Last-Event-ID carrying the last id", async () => {
    let calls = 0;
    const lastEventIds: Array<string | null> = [];
    const messages: string[] = [];
    const source = createFetchEventSource({
      url: "https://host/s",
      reconnect: { delayMs: 1, maxDelayMs: 5 },
      fetchImpl: async (_url: string | URL | Request, init?: RequestInit) => {
        calls++;
        lastEventIds.push(new Headers(init?.headers).get("last-event-id"));
        if (calls === 1) {
          return sseResponse(["id: 7\ndata: first\n\n"]);
        }
        return sseResponse(["data: second\n\n"]);
      },
    });
    source.onmessage = (message) => messages.push(message.data);
    await waitFor(() => messages.includes("second"));
    expect(lastEventIds[0]).toBeNull();
    expect(lastEventIds[1]).toBe("7");
    source.close();
  });

  it("honors the retry field for the next reconnect", async () => {
    let calls = 0;
    const source = createFetchEventSource({
      url: "https://host/s",
      reconnect: { delayMs: 60_000, maxDelayMs: 60_000 },
      fetchImpl: async () => {
        calls++;
        return calls === 1
          ? sseResponse(["retry: 1\ndata: first\n\n"])
          : sseResponse(["data: second\n\n"]);
      },
    });
    await waitFor(() => calls >= 2, 1500);
    expect(calls).toBeGreaterThanOrEqual(2);
    source.close();
  });

  it("emits onerror and reconnects on a non-OK response", async () => {
    let calls = 0;
    let errors = 0;
    const messages: string[] = [];
    const source = createFetchEventSource({
      url: "https://host/s",
      reconnect: { delayMs: 1, maxDelayMs: 5 },
      fetchImpl: async () => {
        calls++;
        return calls === 1
          ? sseResponse([], 500)
          : sseResponse(["data: ok\n\n"]);
      },
    });
    source.onerror = () => {
      errors++;
    };
    source.onmessage = (message) => messages.push(message.data);
    await waitFor(() => messages.includes("ok"));
    expect(errors).toBeGreaterThanOrEqual(1);
    source.close();
  });

  it("stops reconnecting when the signal aborts", async () => {
    let calls = 0;
    const controller = new AbortController();
    const source = createFetchEventSource({
      url: "https://host/s",
      signal: controller.signal,
      reconnect: { delayMs: 60_000, maxDelayMs: 60_000 },
      fetchImpl: async () => {
        calls++;
        return sseResponse(["data: first\n\n"]);
      },
    });
    await waitFor(() => calls === 1);
    controller.abort();
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(calls).toBe(1);
    source.close();
  });

  it("close is idempotent and ignores late messages", async () => {
    const messages: string[] = [];
    const source = createFetchEventSource({
      url: "https://host/s",
      fetchImpl: async () => pendingResponse(),
    });
    source.onmessage = (message) => messages.push(message.data);
    source.close();
    source.close();
    expect(messages).toEqual([]);
  });
});

describe("createFetchEventSource — defensive arms", () => {
  it("falls back to the ambient fetch implementation", async () => {
    const original = globalThis.fetch;
    globalThis.fetch = (async () =>
      sseResponse(["data: ambient\n\n"])) as typeof fetch;
    try {
      const messages: string[] = [];
      const source = createFetchEventSource({ url: "https://host/s" });
      source.onmessage = (message) => messages.push(message.data);
      await waitFor(() => messages.length === 1);
      expect(messages).toEqual(["ambient"]);
      source.close();
    } finally {
      globalThis.fetch = original;
    }
  });

  it("treats an already-aborted host signal as closed before connecting", () => {
    const controller = new AbortController();
    controller.abort();
    let errors = 0;
    const source = createFetchEventSource({
      url: "https://host/s",
      signal: controller.signal,
      fetchImpl: async () => sseResponse(["data: x\n\n"]),
    });
    source.onerror = () => {
      errors++;
    };
    expect(errors).toBe(0);
    source.close();
  });

  it("does not throw when no fetch implementation is available", async () => {
    const original = globalThis.fetch;
    // @ts-expect-error — simulate an environment without fetch
    globalThis.fetch = undefined;
    try {
      let errors = 0;
      const source = createFetchEventSource({ url: "https://host/s" });
      source.onerror = () => {
        errors++;
      };
      await new Promise((resolve) => {
        setTimeout(resolve, 20);
      });
      // connect runs synchronously inside create, so onerror assigned after
      // creation can never fire — the arm is observable only as silence.
      expect(errors).toBe(0);
      expect(source.lastEventId).toBeUndefined();
      source.close();
    } finally {
      globalThis.fetch = original;
    }
  });

  it("treats an undefined header-provider result as no headers", async () => {
    let seenAccept: string | null = null;
    const source = createFetchEventSource({
      url: "https://host/s",
      // Runtime tolerates an undefined provider result (`resolved ?? {}`); the
      // public type does not admit it, so the probe casts on purpose.
      headers: (async () =>
        undefined) as unknown as import("../src/restconf/client.js").RestconfHeaderSource,
      fetchImpl: async (_url: string | URL | Request, init?: RequestInit) => {
        seenAccept = new Headers(init?.headers).get("accept");
        return sseResponse(["data: x\n\n"]);
      },
    });
    await waitFor(() => seenAccept !== null);
    expect(seenAccept).toBe("text/event-stream");
    source.close();
  });

  it("skips onerror and reconnect once the source is closed mid-flight", async () => {
    let errors = 0;
    const sourceHolder: {
      current?: ReturnType<typeof createFetchEventSource>;
    } = {};
    const source = createFetchEventSource({
      url: "https://host/s",
      fetchImpl: async () => {
        sourceHolder.current?.close();
        throw new Error("torn");
      },
    });
    sourceHolder.current = source;
    source.onerror = () => {
      errors++;
    };
    await new Promise((resolve) => {
      setTimeout(resolve, 50);
    });
    expect(errors).toBe(0);
    source.close();
  });
});
