"use client";

/**
 * 10.4.6 — `useRestconfNotifications(options)`: the §204 notification stream as
 * a React hook. One stream per semantic option set, torn down on unmount or
 * option change (StrictMode double effects safe), the four stream states and a
 * bounded buffer of the last N notifications. Discovery failures surface as
 * text — never as an unhandled rejection.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import {
  createRestconfNotificationStream,
  type RestconfNotificationStream,
  type RestconfNotificationStreamOptions,
  type RestconfStreamState,
} from "../restconf/notifications.js";

export interface UseRestconfNotificationsOptions extends Omit<
  RestconfNotificationStreamOptions,
  "onNotification" | "onStateChange" | "signal"
> {
  /** How many recent notifications to keep; default 50. Display concern — never re-opens the stream. */
  bufferSize?: number | undefined;
  /** Host signal — aborting closes the stream. */
  signal?: AbortSignal | undefined;
}

export interface RestconfNotificationsState {
  /** The four stream states: connecting → open, reconnecting between retries, closed once. */
  state: RestconfStreamState;
  /** The last `bufferSize` raw notifications (`{ data }`), oldest first. */
  notifications: readonly { data: string }[];
  /** Discovery/EventSource failure as text; undefined while healthy. */
  error: string | undefined;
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

function queryOption(queryKey: string) {
  return queryKey !== "null"
    ? {
        query: JSON.parse(queryKey) as {
          startTime?: string;
          stopTime?: string;
          filter?: string;
        },
      }
    : {};
}

function notificationStreamOptions(
  options: UseRestconfNotificationsOptions,
  queryKey: string,
  reconnectKey: string,
) {
  return {
    baseUrl: options.baseUrl,
    ...(options.restconfRoot !== undefined
      ? { restconfRoot: options.restconfRoot }
      : {}),
    ...(options.fetchImpl !== undefined
      ? { fetchImpl: options.fetchImpl }
      : {}),
    ...(options.stream !== undefined ? { stream: options.stream } : {}),
    ...(options.encoding !== undefined ? { encoding: options.encoding } : {}),
    ...(options.createEventSource !== undefined
      ? { createEventSource: options.createEventSource }
      : {}),
    ...reconnectOption(reconnectKey),
    ...queryOption(queryKey),
    ...(options.withCredentials !== undefined
      ? { withCredentials: options.withCredentials }
      : {}),
    ...(options.signal !== undefined ? { signal: options.signal } : {}),
  };
}

export function useRestconfNotifications(
  options: UseRestconfNotificationsOptions,
): RestconfNotificationsState & { close: () => void } {
  const [state, setState] = useState<RestconfNotificationsState>({
    state: "connecting",
    notifications: [],
    error: undefined,
  });
  // bufferSize is a display concern: read at push time through a ref, never an effect dep.
  const bufferSizeRef = useRef(options.bufferSize ?? 50);
  useEffect(() => {
    bufferSizeRef.current = options.bufferSize ?? 50;
  });
  const streamRef = useRef<RestconfNotificationStream | undefined>(undefined);
  // Query and reconnect ride serialized keys: fresh literals with identical
  // content must not re-open the stream on every render.
  const queryKey = JSON.stringify(options.query ?? null);
  const reconnectKey = JSON.stringify(options.reconnect ?? null);

  useEffect(() => {
    let cancelled = false;
    // Query validation runs synchronously inside stream creation; ride it as
    // text like every other discovery failure instead of crashing the tree.
    let stream: RestconfNotificationStream;
    try {
      stream = createRestconfNotificationStream({
        ...notificationStreamOptions(options, queryKey, reconnectKey),
        onStateChange: (next) => {
          if (!cancelled) {
            setState((previous) => ({ ...previous, state: next }));
          }
        },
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
      });
    } catch (error) {
      if (!cancelled) {
        setState((previous) => ({
          ...previous,
          error: error instanceof Error ? error.message : String(error),
        }));
      }
      return () => {
        cancelled = true;
      };
    }
    streamRef.current = stream;
    stream.ready.catch((error: unknown) => {
      if (cancelled) {
        return;
      }
      setState((previous) => ({
        ...previous,
        error: error instanceof Error ? error.message : String(error),
      }));
    });
    return () => {
      cancelled = true;
      stream.close();
      if (streamRef.current === stream) {
        streamRef.current = undefined;
      }
    };
    // baseUrl/root/stream/encoding/signal identify the stream; fetchImpl and
    // createEventSource are host identities; query/reconnect ride serialized keys.
  }, [
    options.baseUrl,
    options.restconfRoot,
    options.stream,
    options.encoding,
    options.fetchImpl,
    options.createEventSource,
    options.withCredentials,
    options.signal,
    queryKey,
    reconnectKey,
  ]);

  const close = useCallback(() => {
    streamRef.current?.close();
  }, []);

  return { ...state, close };
}
