"use client";

/**
 * 10.3.4.6 — `useRestconfSubscription(options)`: the dynamic-subscription
 * resource (10.3.4.4) as a React hook. One subscription per semantic option
 * set, torn down on unmount or option change (StrictMode double effects safe),
 * the four lifecycle states, a bounded buffer of raw notifications and of
 * RFC 8639 §2.7 state-change notifications, establish/GET failures surfaced as
 * text, and host-signal cleanup. The old subscription is dead the moment the
 * session is lost, so `subscriptionId`/`uri` clear on every re-establish and
 * come back on the next open.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createRestconfSubscription,
  type EstablishSubscriptionFilter,
  type RestconfSubscriptionState,
  type SubscriptionStateChangeNotification,
} from "../restconf/subscriptions.js";
import type {
  RestconfClient,
  RestconfHeaderSource,
} from "../restconf/client.js";

/** Options for {@link useRestconfSubscription}.
 * @public
 */
export interface UseRestconfSubscriptionOptions {
  /** Client used for establish-subscription and delete-subscription (identity — keep stable). */
  client: RestconfClient;
  /** Event stream to subscribe against. */
  stream: string;
  /** Filter applied to the stream; absent = no filter. */
  filter?: EstablishSubscriptionFilter | undefined;
  /** Replay request: event records at or after this time. */
  replayStartTime?: string | undefined;
  /** Time after which notification messages must not be sent. */
  stopTime?: string | undefined;
  /** Requested encoding identityref; absent = the RPC's own encoding. */
  encoding?: string | undefined;
  /** RESTCONF root for the RPCs; default `/restconf`. */
  restconfRoot?: string | undefined;
  /** Extra headers for the subscription GET: static record or per-connection provider. */
  headers?: RestconfHeaderSource | undefined;
  /** Cookie/session credentials forwarded to the subscription GET. */
  credentials?: RequestCredentials | undefined;
  /** Fetch implementation for the subscription GET; falls back to globalThis.fetch. */
  fetchImpl?: typeof fetch | undefined;
  /** How many recent notifications and state-change notifications to keep; default 50. Display concern — never re-opens the subscription. */
  bufferSize?: number | undefined;
  /** Reconnect pacing (capped exponential) for lost sessions. */
  reconnect?: { delayMs?: number; maxDelayMs?: number } | undefined;
  /** Host signal — aborting runs the full cleanup (GET abort + delete-subscription). */
  signal?: AbortSignal | undefined;
}

/** Lifecycle state plus buffered notifications and state changes.
 * @public
 */
export interface RestconfSubscriptionHookState {
  /** The four lifecycle states: connecting → open, reconnecting between lost sessions, closed once. */
  state: RestconfSubscriptionState;
  /** The last `bufferSize` raw notifications (`{ data }`), oldest first. */
  notifications: readonly { data: string }[];
  /** The last `bufferSize` application state-change notifications (RFC 8639 §2.7), oldest first. Never delivered via `notifications`. */
  stateChanges: readonly SubscriptionStateChangeNotification[];
  /** Establish/GET failure as text; cleared on the next open; undefined while healthy. */
  error: string | undefined;
  /** Current subscription identifier; undefined before the first establish and while a session is lost. */
  subscriptionId: number | undefined;
  /** Current subscription URI; undefined before the first establish and while a session is lost.
   * @public
   */
  uri: string | undefined;
}

function headersOption(
  headersIsProvider: boolean,
  headersKey: string | undefined,
  headers: RestconfHeaderSource | undefined,
) {
  if (headersIsProvider) {
    return { headers: headers as RestconfHeaderSource };
  }
  if (headersKey !== "null" && headersKey !== undefined) {
    return { headers: JSON.parse(headersKey) as Record<string, string> };
  }
  return {};
}

function reconnectOption(reconnectKey: string) {
  return reconnectKey !== "null"
    ? {
        reconnect: JSON.parse(reconnectKey) as {
          delayMs?: number;
          maxDelayMs?: number;
        },
      }
    : {};
}

function subscriptionOptions(
  client: RestconfClient,
  stream: string,
  filterKey: string,
  replayStartTime: string | undefined,
  stopTime: string | undefined,
  encoding: string | undefined,
  restconfRoot: string | undefined,
  headersIsProvider: boolean,
  headersKey: string | undefined,
  headers: RestconfHeaderSource | undefined,
  credentials: RequestCredentials | undefined,
  fetchImpl: typeof fetch | undefined,
  reconnectKey: string,
  signal: AbortSignal | undefined,
) {
  return {
    client,
    stream,
    ...(filterKey !== "null"
      ? { filter: JSON.parse(filterKey) as EstablishSubscriptionFilter }
      : {}),
    ...(replayStartTime !== undefined ? { replayStartTime } : {}),
    ...(stopTime !== undefined ? { stopTime } : {}),
    ...(encoding !== undefined ? { encoding } : {}),
    ...(restconfRoot !== undefined ? { restconfRoot } : {}),
    ...headersOption(headersIsProvider, headersKey, headers),
    ...(credentials !== undefined ? { credentials } : {}),
    ...(fetchImpl !== undefined ? { fetchImpl } : {}),
    ...reconnectOption(reconnectKey),
    ...(signal !== undefined ? { signal } : {}),
  };
}

/** Establish a RESTCONF subscription and buffer its notifications.
 *
 * @param options - `baseUrl`/`restconfRoot`/`filter`/`encoding`/`bufferSize`/`reconnect`/`query`/`fetchImpl`/`stream`/`createEventSource`/`signal`.
 * @returns Bounded notification buffer plus state-change buffer, subscription id/uri and a `close()`.
 *
 * @public
 */
export function useRestconfSubscription(
  options: UseRestconfSubscriptionOptions,
): RestconfSubscriptionHookState & { close: () => void } {
  const [state, setState] = useState<RestconfSubscriptionHookState>({
    state: "connecting",
    notifications: [],
    stateChanges: [],
    error: undefined,
    subscriptionId: undefined,
    uri: undefined,
  });
  // bufferSize is a display concern: read at push time through a ref, never an effect dep.
  const bufferSizeRef = useRef(options.bufferSize ?? 50);
  useEffect(() => {
    bufferSizeRef.current = options.bufferSize ?? 50;
  });
  const subscriptionRef = useRef<
    ReturnType<typeof createRestconfSubscription> | undefined
  >(undefined);
  // filter/reconnect ride serialized keys: fresh literals with identical
  // content must not re-open the subscription on every render. Headers ride a
  // serialized key when static, by identity when a provider.
  const filterKey = JSON.stringify(options.filter ?? null);
  const reconnectKey = JSON.stringify(options.reconnect ?? null);
  const headersIsProvider = typeof options.headers === "function";
  const headersKey = headersIsProvider
    ? undefined
    : JSON.stringify(options.headers ?? null);

  useEffect(() => {
    let cancelled = false;
    const subscription = createRestconfSubscription({
      ...subscriptionOptions(
        options.client,
        options.stream,
        filterKey,
        options.replayStartTime,
        options.stopTime,
        options.encoding,
        options.restconfRoot,
        headersIsProvider,
        headersKey,
        options.headers,
        options.credentials,
        options.fetchImpl,
        reconnectKey,
        options.signal,
      ),
      onNotification: (notification) => {
        if (cancelled) {
          return;
        }
        const limit = bufferSizeRef.current;
        setState((previous) => ({
          ...previous,
          notifications: [...previous.notifications, notification].slice(
            -limit,
          ),
        }));
      },
      onStateChangeNotification: (notification) => {
        if (cancelled) {
          return;
        }
        const limit = bufferSizeRef.current;
        setState((previous) => ({
          ...previous,
          stateChanges: [...previous.stateChanges, notification].slice(-limit),
        }));
      },
      onStateChange: (next) => {
        if (cancelled) {
          return;
        }
        if (next === "open") {
          setState((previous) => ({
            ...previous,
            state: next,
            error: undefined,
            subscriptionId: subscription.subscriptionId,
            uri: subscription.uri,
          }));
          return;
        }
        // connecting/reconnecting/closed: the old session is dead — clear the identity.
        setState((previous) => ({
          ...previous,
          state: next,
          subscriptionId: undefined,
          uri: undefined,
        }));
      },
      onError: (error) => {
        if (cancelled) {
          return;
        }
        setState((previous) => ({
          ...previous,
          error: error instanceof Error ? error.message : String(error),
        }));
      },
    });
    subscriptionRef.current = subscription;
    // ready is already caught internally by createRestconfSubscription; establish/GET
    // failures surface through onError, which is what the hook renders.
    return () => {
      cancelled = true;
      subscription.close();
      if (subscriptionRef.current === subscription) {
        subscriptionRef.current = undefined;
      }
    };
    // client/stream/replayStartTime/stopTime/encoding/restconfRoot/credentials/
    // fetchImpl/signal identify the subscription; filter/reconnect/headers ride
    // serialized keys; bufferSize rides a ref.
  }, [
    options.client,
    options.stream,
    options.replayStartTime,
    options.stopTime,
    options.encoding,
    options.restconfRoot,
    options.credentials,
    options.fetchImpl,
    options.signal,
    filterKey,
    reconnectKey,
    headersIsProvider,
    options.headers,
    headersKey,
  ]);

  const close = useCallback(() => {
    subscriptionRef.current?.close();
  }, []);

  return { ...state, close };
}
