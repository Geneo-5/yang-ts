/**
 * §204 — RESTCONF notification streams over EventSource (RFC 8040 §6). The
 * stream location is discovered from `ietf-restconf-monitoring:restconf-state`
 * (with or without the module prefix), an `EventSource` implementation the
 * host provides (or the browser global) subscribes, and the wrapper keeps a
 * capped exponential reconnect running until `close()` (or the signal)
 * releases it. SSE payload decoding stays with the host: notifications are
 * handed over raw (`{ data }`).
 */
export type RestconfStreamState = "connecting" | "open" | "reconnecting" | "closed";

export interface RestconfReconnectOptions {
  /** First wait before re-subscribing; default 500 ms. */
  delayMs?: number;
  /** Ceiling for the doubling wait; default 30 s. */
  maxDelayMs?: number;
}

/** Stream query parameters (RFC 8040 §4.8, §6.3.1 — MAY-supported by the server). */
export interface RestconfStreamQuery {
  /** Replay buffer start time (RFC 3339-ish; must parse). */
  startTime?: string;
  /** Replay buffer stop time (RFC 3339-ish; must parse). */
  stopTime?: string;
  /** Boolean notification filter; server-specific syntax, only checked non-empty. */
  filter?: string;
}

export interface RestconfNotificationStreamOptions {
  /** Origin of the server, e.g. `https://host`. */
  baseUrl: string;
  /** RESTCONF root appended to the origin for discovery; default `/restconf`. */
  restconfRoot?: string;
  /** Fetch implementation used for the stream discovery; falls back to `globalThis.fetch` at call time. */
  fetchImpl?: typeof fetch;
  /** Stream name from `ietf-restconf-monitoring`; default `NETCONF`. */
  stream?: string;
  /** Requested encoding of the stream access entry; default `json`. */
  encoding?: "xml" | "json";
  /** EventSource factory; defaults to the browser global when present. */
  createEventSource?: (url: string) => EventSource;
  /** One callback per SSE message; the payload stays the raw `data` text. */
  onNotification?: (notification: { data: string }) => void;
  /** Lifecycle states: connecting → open, reconnecting between retries, closed once. */
  onStateChange?: (state: RestconfStreamState) => void;
  /** Aborting stops the subscription and closes the source. */
  signal?: AbortSignal;
  /** Reconnect pacing (capped exponential). */
  reconnect?: RestconfReconnectOptions;
  /** Appended to the discovered stream location; validated synchronously. */
  query?: RestconfStreamQuery;
}

function buildStreamQuery(query: RestconfStreamQuery | undefined): string {
  if (!query) return "";
  const parts: string[] = [];
  for (const [wire, value, kind] of [
    ["start-time", query.startTime, "time"],
    ["stop-time", query.stopTime, "time"],
    ["filter", query.filter, "text"],
  ] as const) {
    if (value === undefined) continue;
    if (typeof value !== "string" || value.trim() === "") throw new Error(`Stream query '${wire}' must be a non-empty string`);
    if (kind === "time" && Number.isNaN(Date.parse(value))) throw new Error(`Stream query '${wire}' is not a parseable time: '${value}'`);
    parts.push(`${wire}=${encodeURIComponent(value)}`);
  }
  return parts.join("&");
}

export interface RestconfNotificationStream {
  /** Resolves on the first `open`, rejects on discovery/EventSource failure. */
  readonly ready: Promise<void>;
  /** The discovered stream URL; undefined until discovery completed. */
  readonly streamUrl: string | undefined;
  /** Stop the subscription (idempotent); later errors/messages are ignored. */
  close(): void;
}

interface StreamAccess {
  encoding?: unknown;
  location?: unknown;
}

function findStreamLocation(payload: unknown, streamName: string, encoding: string): string | undefined {
  if (!payload || typeof payload !== "object") return undefined;
  const wrapper = payload as Record<string, unknown>;
  const state = (wrapper["ietf-restconf-monitoring:restconf-state"] ?? wrapper["restconf-state"] ?? wrapper) as
    Record<string, unknown> | undefined;
  const streams = state?.["streams"] as Record<string, unknown> | undefined;
  const list = streams?.["stream"];
  const rows = Array.isArray(list) ? list : list !== undefined ? [list] : [];
  for (const row of rows) {
    if (!row || typeof row !== "object") continue;
    const record = row as Record<string, unknown>;
    if (record["name"] !== streamName) continue;
    const access = record["access"];
    const entries: StreamAccess[] = Array.isArray(access) ? access : access !== undefined ? [access] : [];
    for (const entry of entries) {
      if (entry?.encoding === encoding && typeof entry.location === "string") return entry.location;
    }
  }
  return undefined;
}

const joinUrl = (base: string, path: string): string => `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;

export function createRestconfNotificationStream(options: RestconfNotificationStreamOptions): RestconfNotificationStream {
  const streamQuery = buildStreamQuery(options.query);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const reconnectDelay = options.reconnect?.delayMs ?? 500;
  const maxDelay = options.reconnect?.maxDelayMs ?? 30_000;
  const signal = options.signal;

  let closed = false;
  let attempts = 0;
  let current: EventSource | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abortListener: (() => void) | undefined;
  let resolvedUrl: string | undefined;

  const emit = (state: RestconfStreamState): void => {
    options.onStateChange?.(state);
  };

  const close = (): void => {
    if (closed) return;
    closed = true;
    if (timer !== undefined) clearTimeout(timer);
    if (abortListener && signal) signal.removeEventListener("abort", abortListener);
    try {
      current?.close();
    } catch {
      // a wrapper that fails on close must not break the cleanup
    }
    current = undefined;
    emit("closed");
  };

  const openForever = (makeSource: (url: string) => EventSource, url: string): void => {
    const open = (): void => {
      if (closed) return;
      current = makeSource(url);
      current.onopen = () => {
        attempts = 0;
        emit("open");
      };
      current.onerror = () => {
        if (closed) return;
        if (current) {
          try {
            current.close();
          } catch {
            // ignore double-close from the implementation
          }
        }
        emit("reconnecting");
        timer = setTimeout(open, Math.min(maxDelay, reconnectDelay * 2 ** attempts));
        attempts++;
      };
      current.onmessage = (event: MessageEvent): void => {
        if (!closed) options.onNotification?.({ data: String(event.data) });
      };
    };
    open();
  };

  const ready = (async (): Promise<void> => {
    if (!fetchImpl) throw new Error("No fetch implementation available: pass fetchImpl in RestconfNotificationStreamOptions");
    if (signal?.aborted) throw signal.reason ?? new DOMException("Notification stream closed before opening", "AbortError");
    if (abortListener === undefined && signal) {
      abortListener = () => close();
      signal.addEventListener("abort", abortListener, { once: true });
    }
    const streamName = options.stream ?? "NETCONF";
    const encoding = options.encoding ?? "json";
    const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
    const discoveryUrl = joinUrl(
      options.baseUrl,
      `${root ? `/${root}` : ""}/data/ietf-restconf-monitoring:restconf-state/streams/stream=${encodeURIComponent(streamName)}`,
    );
    const response = await fetchImpl(discoveryUrl, {
      headers: { Accept: "application/yang-data+json" },
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
      throw new Error(`Notification stream discovery failed: ${response.status} for ${discoveryUrl}`);
    }
    const location = findStreamLocation(await response.json(), streamName, encoding);
    if (!location) {
      throw new Error(`The server announces no '${streamName}' stream access with ${encoding} encoding`);
    }
    const base = /^[\w+.-]+:\/\//.test(location) ? location : joinUrl(options.baseUrl, location);
    resolvedUrl = streamQuery ? `${base}${base.includes("?") ? "&" : "?"}${streamQuery}` : base;
    const makeSource = options.createEventSource ?? ((candidate: string): EventSource => {
      if (typeof globalThis.EventSource !== "function") {
        throw new Error("No EventSource implementation available: pass createEventSource or run in a browser");
      }
      return new globalThis.EventSource(candidate);
    });
    emit("connecting");
    openForever(makeSource, resolvedUrl);
  })();

  return {
    get ready(): Promise<void> {
      return ready;
    },
    get streamUrl(): string | undefined {
      return resolvedUrl;
    },
    close,
  };
}
