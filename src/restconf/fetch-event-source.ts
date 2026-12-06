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

export interface FetchEventSourceMessage {
  /** The accumulated `data` of one frame (lines joined with a newline). */
  data: string;
  /** The persistent `id` of the stream (the last one the server sent). */
  id?: string;
}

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
  /** Reconnect pacing (capped exponential, same shape as the stream wrapper). */
  reconnect?: RestconfReconnectOptions;
}

export interface FetchEventSource {
  onopen: (() => void) | null;
  onmessage: ((message: FetchEventSourceMessage) => void) | null;
  onerror: (() => void) | null;
  /** The last `id` the server sent (persists across frames without one). */
  readonly lastEventId: string | undefined;
  /** Stop the subscription (idempotent); later frames are ignored. */
  close(): void;
}

export function createFetchEventSource(options: FetchEventSourceOptions): FetchEventSource {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  const signal = options.signal;
  const lifecycle = createSseLifecycle({ ...(options.reconnect?.delayMs !== undefined ? { delayMs: options.reconnect.delayMs } : {}), ...(options.reconnect?.maxDelayMs !== undefined ? { maxDelayMs: options.reconnect.maxDelayMs } : {}), ...(signal ? { signal } : {}) });
  const internal = new AbortController();
  let retryOverride: number | undefined;
  let lastId: string | undefined;
  let buffer = "";
  let done = false;

  lifecycle.attachSignal(() => internal.abort());

  const close = (): void => {
    if (done) return;
    done = true;
    lifecycle.close();
    try { internal.abort(); } catch { /* already aborted */ }
  };

  const resolveHeaders = async (): Promise<Record<string, string>> => {
    const source = options.headers;
    if (!source) return {};
    const resolved = typeof source === "function" ? await source({ method: "GET", path: options.url }) : source;
    return resolved ?? {};
  };

  const dispatchFrame = (raw: string): void => {
    const dataLines: string[] = [];
    let retry: number | undefined;
    let frameId: string | undefined;
    for (const line of raw.split(/\r?\n/)) {
      if (line === "" || line.startsWith(":")) continue;
      const colon = line.indexOf(":");
      const field = colon === -1 ? line : line.slice(0, colon);
      let value = colon === -1 ? "" : line.slice(colon + 1);
      if (value.startsWith(" ")) value = value.slice(1);
      if (field === "data") dataLines.push(value);
      else if (field === "id") frameId = value;
      else if (field === "retry") {
        const parsed = Number.parseInt(value, 10);
        if (Number.isFinite(parsed) && parsed >= 0) retry = parsed;
      }
    }
    if (frameId !== undefined) lastId = frameId;
    if (retry !== undefined) retryOverride = retry;
    if (dataLines.length === 0) return;
    const message: FetchEventSourceMessage = { data: dataLines.join("\n") };
    if (lastId !== undefined) message.id = lastId;
    if (!lifecycle.closed) source.onmessage?.(message);
  };

  const processChunk = (text: string): void => {
    buffer += text;
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";
    for (const frame of parts) dispatchFrame(frame);
  };

  const scheduleReconnect = (): void => {
    if (lifecycle.closed) return;
    const wait = retryOverride ?? lifecycle.pacedWait();
    retryOverride = undefined;
    lifecycle.schedule(() => { void connect(); }, wait);
  };

  const connect = async (): Promise<void> => {
    if (lifecycle.closed) return;
    if (!fetchImpl) { emitError(); return; }
    let response: Response;
    try {
      const hostHeaders = await resolveHeaders();
      const headers = new Headers({ Accept: "text/event-stream", ...hostHeaders });
      if (lastId !== undefined) headers.set("Last-Event-ID", lastId);
      response = await fetchImpl(options.url, {
        headers,
        ...(options.credentials ? { credentials: options.credentials } : {}),
        signal: internal.signal,
        cache: "no-cache",
      });
    } catch {
      emitError();
      scheduleReconnect();
      return;
    }
    if (!response.ok || !response.body) {
      emitError();
      scheduleReconnect();
      return;
    }
    source.onopen?.();
    try {
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        processChunk(decoder.decode(value, { stream: true }));
      }
      processChunk(decoder.decode());
    } catch {
      // fall through to the reconnect path — a torn stream is a failure
    }
    if (lifecycle.closed) return;
    emitError();
    scheduleReconnect();
  };

  const emitError = (): void => { if (!lifecycle.closed) source.onerror?.(); };

  const source: FetchEventSource = {
    onopen: null,
    onmessage: null,
    onerror: null,
    get lastEventId() { return lastId; },
    close,
  };

  void connect();
  return source;
}
