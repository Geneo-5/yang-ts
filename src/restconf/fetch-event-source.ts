/**
 * §205 — SSE over `fetch` streaming (RFC 8040 §6, W3C EventSource). A browser
 * `EventSource` cannot send an `Authorization` header and only forwards
 * cookies with `withCredentials`; this source reuses the client's header
 * source (static record or per-connection provider) and the host's
 * `AbortSignal`, parses the SSE frames itself, and resumes with
 * `Last-Event-ID` on reconnect. It drives its own capped-exponential
 * reconnect (mirroring the notification-stream wrapper) so it can stand on
 * its own — hosts that want the wrapper's lifecycle keep using `EventSource`.
 */
import type { RestconfHeaderSource } from "./client.js";
import type { RestconfReconnectOptions } from "./notifications.js";
import { createSseLifecycle } from "./sse-lifecycle.js";
import { createSseFrameParser } from "./sse-frames.js";

/** One decoded SSE frame: the accumulated `data` and the persistent stream `id`.
 * @public
 */
export interface FetchEventSourceMessage {
  /** The accumulated `data` of one frame (lines joined with a newline). */
  data: string;
  /** The persistent `id` of the stream (the last one the server sent). */
  id?: string;
}

/** Options for {@link createFetchEventSource} — URL, headers, credentials, signal, fetch injection and reconnect pacing.
 * @public
 */
export interface FetchEventSourceOptions {
  /** Stream URL (absolute). */
  url: string;
  /** Extra headers: static record or a per-connection provider (same source as `createRestconfClient`). */
  headers?: RestconfHeaderSource;
  /** Cookie/session credentials forwarded to fetch (e.g. `include`). */
  credentials?: RequestCredentials;
  /** Base cancellation signal; aborting stops the subscription. */
  signal?: AbortSignal;
  /** Fetch implementation; falls back to `globalThis.fetch` at call time. */
  fetchImpl?: typeof fetch;
  /** Reconnect pacing (capped exponential, same shape as the stream wrapper).
   * @public
   */
  reconnect?: RestconfReconnectOptions;
}

/** A fetch-based EventSource stand-in: `onopen`/`onmessage`/`onerror` handlers, `lastEventId` and an idempotent `close()`.
 * @public
 */
export interface FetchEventSource {
  /** Fires when the stream opens. */
  onopen: (() => void) | null;
  /** Fires per SSE frame with the accumulated message. */
  onmessage: ((message: FetchEventSourceMessage) => void) | null;
  /** Fires when the stream errors (transport failure, torn stream). */
  onerror: (() => void) | null;
  /** The last `id` the server sent (persists across frames without one). */
  readonly lastEventId: string | undefined;
  /** Stop the subscription (idempotent); later frames are ignored.
   * @public
   */
  close(): void;
}

/** Create a fetch-based EventSource — works where the native `EventSource` cannot (custom headers, credentials, abort).
 * @remarks
 * Creates an EventSource-compatible client over `fetch` (for environments without a native EventSource).
 *
 * @param options - URL, optional fetch injection, reconnect policy and cancellation signal.
 * @returns An EventSource-compatible client (`addEventListener`, `close`).
 *
 * @example
 * ```ts
 * const source = createFetchEventSource({ url: 'http://127.0.0.1:8081/restconf/monitoring/subscribed-notifications' });
 * ```
 *
 * @public
 */
export function createFetchEventSource(
  options: FetchEventSourceOptions,
): FetchEventSource {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const signal = options.signal;
  const lifecycle = createSseLifecycle({
    ...(options.reconnect?.delayMs !== undefined
      ? { delayMs: options.reconnect.delayMs }
      : {}),
    ...(options.reconnect?.maxDelayMs !== undefined
      ? { maxDelayMs: options.reconnect.maxDelayMs }
      : {}),
    ...(signal ? { signal } : {}),
  });
  const internal = new AbortController();
  let retryOverride: number | undefined;
  let lastId: string | undefined;
  let done = false;
  const parser = createSseFrameParser({
    onData: (data) => {
      const message: FetchEventSourceMessage = { data };
      if (lastId !== undefined) {
        message.id = lastId;
      }
      if (!lifecycle.closed) {
        source.onmessage?.(message);
      }
    },
    onId: (id) => {
      lastId = id;
    },
    onRetry: (ms) => {
      retryOverride = ms;
    },
  });

  lifecycle.attachSignal(() => internal.abort());

  const close = (): void => {
    if (done) {
      return;
    }
    done = true;
    lifecycle.close();
    try {
      internal.abort();
    } catch {
      /* already aborted */
    }
  };

  const resolveHeaders = async (): Promise<Record<string, string>> => {
    const source = options.headers;
    if (!source) {
      return {};
    }
    const resolved =
      typeof source === "function"
        ? await source({ method: "GET", path: options.url })
        : source;
    return resolved ?? {};
  };

  const scheduleReconnect = (): void => {
    if (lifecycle.closed) {
      return;
    }
    const wait = retryOverride ?? lifecycle.pacedWait();
    retryOverride = undefined;
    lifecycle.schedule(() => {
      void connect();
    }, wait);
  };

  const fetchResponse = async (
    impl: typeof fetch,
  ): Promise<Response | undefined> => {
    try {
      const hostHeaders = await resolveHeaders();
      const headers = new Headers({
        Accept: "text/event-stream",
        ...hostHeaders,
      });
      if (lastId !== undefined) {
        headers.set("Last-Event-ID", lastId);
      }
      return await impl(options.url, {
        headers,
        ...(options.credentials ? { credentials: options.credentials } : {}),
        signal: internal.signal,
        cache: "no-cache",
      });
    } catch {
      return undefined;
    }
  };

  const readStream = async (response: Response): Promise<void> => {
    source.onopen?.();
    try {
      const reader = response.body!.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) {
          break;
        }
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.push(decoder.decode());
    } catch {
      // fall through to the reconnect path — a torn stream is a failure
    }
  };

  const connect = async (): Promise<void> => {
    if (lifecycle.closed) {
      return;
    }
    if (!fetchImpl) {
      emitError();
      return;
    }
    const response = await fetchResponse(fetchImpl);
    if (response === undefined || !response.ok || !response.body) {
      emitError();
      scheduleReconnect();
      return;
    }
    await readStream(response);
    if (lifecycle.closed) {
      return;
    }
    emitError();
    scheduleReconnect();
  };

  const emitError = (): void => {
    if (!lifecycle.closed) {
      source.onerror?.();
    }
  };

  const source: FetchEventSource = {
    onopen: null,
    onmessage: null,
    onerror: null,
    get lastEventId() {
      return lastId;
    },
    close,
  };

  void connect();
  return source;
}
