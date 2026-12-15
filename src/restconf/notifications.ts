import { childOf } from "../yang/parser.js";
import type {
  CompiledOperation,
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../yang/compiler.js";
import { createSseLifecycle } from "./sse-lifecycle.js";
import { yangJsonToDocument } from "./yang-json.js";
import {
  validateDataTree,
  type ValidationIssue,
} from "../validation/validate-instance.js";

/**
 * §204 — RESTCONF notification streams over EventSource (RFC 8040 §6). The
 * stream location is discovered from `ietf-restconf-monitoring:restconf-state`
 * (with or without the module prefix), an `EventSource` implementation the
 * host provides (or the browser global) subscribes, and the wrapper keeps a
 * capped exponential reconnect running until `close()` (or the signal)
 * releases it. SSE payload decoding stays with the host: notifications are
 * handed over raw (`{ data }`).
 * @public
 */
export type RestconfStreamState =
  "connecting" | "open" | "reconnecting" | "closed";

/**
 * Backoff tuning for notification-stream re-subscription: first wait and
 * ceiling.
 * @public
 */
export interface RestconfReconnectOptions {
  /** First wait before re-subscribing; default 500 ms. */
  delayMs?: number;
  /** Ceiling for the doubling wait; default 30 s. */
  maxDelayMs?: number;
}

/** Stream query parameters (RFC 8040 §4.8, §6.3.1 — MAY-supported by the server).
 * @public
 */
export interface RestconfStreamQuery {
  /** Replay buffer start time (RFC 3339-ish; must parse). */
  startTime?: string;
  /** Replay buffer stop time (RFC 3339-ish; must parse). */
  stopTime?: string;
  /** Boolean notification filter; server-specific syntax, only checked non-empty. */
  filter?: string;
}

/**
 * Options for `createRestconfNotificationStream`: origin, RESTCONF
 * root, discovery fetch, stream/encoding selection, EventSource factory and
 * message callback.
 * @public
 */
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
  /** Forwarded to the default browser `EventSource` factory (cookie sessions); hosts providing `createEventSource` control it themselves. */
  withCredentials?: boolean;
}

function buildStreamQuery(query: RestconfStreamQuery | undefined): string {
  if (!query) {
    return "";
  }
  const parts: string[] = [];
  for (const [wire, value, kind] of [
    ["start-time", query.startTime, "time"],
    ["stop-time", query.stopTime, "time"],
    ["filter", query.filter, "text"],
  ] as const) {
    if (value === undefined) {
      continue;
    }
    if (typeof value !== "string" || value.trim() === "") {
      throw new Error(`Stream query '${wire}' must be a non-empty string`);
    }
    if (kind === "time" && Number.isNaN(Date.parse(value))) {
      throw new Error(
        `Stream query '${wire}' is not a parseable time: '${value}'`,
      );
    }
    parts.push(`${wire}=${encodeURIComponent(value)}`);
  }
  return parts.join("&");
}

/** Machine-readable identities of notification-parse failures — invalid JSON, missing/ambiguous wrapper, bad event time or body, unknown notification.
 * @public
 */
export type RestconfNotificationErrorCode =
  | "invalid-json"
  | "missing-wrapper"
  | "missing-event-time"
  | "invalid-event-time"
  | "missing-body"
  | "ambiguous-body"
  | "invalid-body-name"
  | "invalid-body-value"
  | "missing-document"
  | "unknown-notification"
  | "invalid-body";

/** Thrown by {@link parseRestconfNotification} when the payload cannot be decoded into a notification — carries the machine-readable code and, for schema failures, the validation issues.
 * @public
 */
export class RestconfNotificationError extends Error {
  /**
   * Thrown when a notification payload cannot be decoded.
   *
   * @param message - Human-readable failure message.
   * @param code - Machine-readable failure identity.
   * @param issues - Validation issues, when the failure came from body validation.
   */
  constructor(
    /** Human-readable failure message. */
    message: string,
    /** Machine-readable failure identity. */
    readonly code: RestconfNotificationErrorCode,
    /** Validation issues, when the failure came from body validation. */
    readonly issues?: readonly ValidationIssue[],
  ) {
    super(message);
    this.name = "RestconfNotificationError";
  }
}

/** A decoded notification: its event time, module-qualified name and payload.
 * @public
 */
export interface RestconfNotification {
  /** The event time carried by the wrapper (RFC 8040 §6.4). */
  eventTime: string;
  /** Module-qualified notification name, e.g. "example-mod:event". */
  notification: string;
  /** The decoded payload (RFC 7951 member values, bare member names).
   * @public
   */
  data: Record<string, unknown>;
}

/** Options for {@link parseRestconfNotification} — an optional compiled schema to validate the body against.
 * @public
 */
export interface ParseRestconfNotificationOptions {
  /** Compiled schema; when given, the body is validated against the matching notification. */
  schema?: CompiledYangSchema;
  /** Almost-empty Document used for the validation conversion; required with `schema`. */
  document?: Document;
}

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * A throwaway single-root view of one compiled notification, so the body can
 * travel the engine's RFC 7951 → XML → validate pipeline unchanged. The root
 * is synthetic (notifications are operations, not data roots); it carries no
 * statements of its own — only the notification's compiled data nodes.
 */
function syntheticNotificationRoot(
  operation: CompiledOperation,
  schema: CompiledYangSchema,
): CompiledSchemaNode {
  const module = schema.modules.find(
    (candidate) => candidate.argument === operation.module,
  );
  const namespace = (module && childOf(module, "namespace")?.argument) ?? "";
  return {
    kind: "container",
    name: operation.name,
    module: operation.module,
    namespace,
    declaredIn: operation.module,
    path: `/${operation.name}`,
    config: false,
    keys: [],
    typedefChain: [],
    typedefChainModules: [],
    must: [],
    whenConstraints: [],
    whenHolders: [],
    ifFeatures: [],
    featureRequirements: [],
    properties: {},
    deviations: [],
    source: operation.source,
    children: operation.data,
  };
}

/**
 * Decode one SSE notification payload (RFC 8040 §6.4): the JSON form carries
 * an `ietf-restconf:notification` wrapper holding `eventTime` and exactly one
 * module-qualified payload member. Accepts the raw SSE `data` text or an
 * already-parsed object. With `options.schema`, the payload is decoded into an
 * XML document and validated against the compiled notification — a failure
 * throws `RestconfNotificationError` with code `invalid-body` and the engine's
 * issues attached. Decode alone never throws for unknown shapes beyond the
 * structural checks above.
 * @public
 */
function parsePayload(
  data: string | Record<string, unknown>,
): Record<string, unknown> {
  let parsed: unknown = data;
  if (typeof data === "string") {
    try {
      parsed = JSON.parse(data);
    } catch {
      throw new RestconfNotificationError(
        "Notification payload is not valid JSON",
        "invalid-json",
      );
    }
  }
  if (!isPlainObject(parsed)) {
    throw new RestconfNotificationError(
      "Notification payload must be an object",
      "missing-wrapper",
    );
  }
  return parsed;
}

function findWrapperKey(parsed: Record<string, unknown>): string {
  const wrapperKey =
    parsed["ietf-restconf:notification"] !== undefined
      ? "ietf-restconf:notification"
      : parsed["notification"] !== undefined
        ? "notification"
        : undefined;
  if (wrapperKey === undefined) {
    throw new RestconfNotificationError(
      "Notification payload carries no 'ietf-restconf:notification' wrapper",
      "missing-wrapper",
    );
  }
  return wrapperKey;
}

function extractEventTime(wrapper: Record<string, unknown>): string {
  const eventTime = wrapper["eventTime"];
  if (typeof eventTime !== "string" || eventTime.trim() === "") {
    throw new RestconfNotificationError(
      "Notification is missing a usable eventTime",
      "missing-event-time",
    );
  }
  if (Number.isNaN(Date.parse(eventTime))) {
    throw new RestconfNotificationError(
      `Notification eventTime is not a parseable time: '${eventTime}'`,
      "invalid-event-time",
    );
  }
  return eventTime;
}

function singleBodyKey(wrapper: Record<string, unknown>): string {
  const bodyKeys = Object.keys(wrapper).filter((key) => key !== "eventTime");
  if (bodyKeys.length === 0) {
    throw new RestconfNotificationError(
      "Notification carries no payload member",
      "missing-body",
    );
  }
  if (bodyKeys.length > 1) {
    throw new RestconfNotificationError(
      `Notification carries ${bodyKeys.length} payload members (expected exactly one): ${bodyKeys.join(", ")}`,
      "ambiguous-body",
    );
  }
  return bodyKeys[0]!;
}

function splitBodyKey(bodyKey: string): {
  moduleName: string;
  notificationName: string;
} {
  const colon = bodyKey.indexOf(":");
  const moduleName = colon > 0 ? bodyKey.slice(0, colon) : "";
  const notificationName =
    colon > 0 && colon < bodyKey.length - 1 ? bodyKey.slice(colon + 1) : "";
  if (!moduleName || !notificationName) {
    throw new RestconfNotificationError(
      `Payload member '${bodyKey}' is not module-qualified (<module>:<name>)`,
      "invalid-body-name",
    );
  }
  return { moduleName, notificationName };
}

function extractBody(
  wrapper: Record<string, unknown>,
  bodyKey: string,
): Record<string, unknown> {
  const body = wrapper[bodyKey];
  if (!isPlainObject(body)) {
    throw new RestconfNotificationError(
      `Payload member '${bodyKey}' must be an object`,
      "invalid-body-value",
    );
  }
  return body;
}

function validateBody(
  schema: CompiledYangSchema,
  targetDocument: Document,
  moduleName: string,
  notificationName: string,
  bodyKey: string,
  body: Record<string, unknown>,
): void {
  const operation = schema.operations.find(
    (candidate) =>
      candidate.kind === "notification" &&
      candidate.module === moduleName &&
      candidate.name === notificationName,
  );
  if (!operation) {
    throw new RestconfNotificationError(
      `Schema defines no notification '${bodyKey}'`,
      "unknown-notification",
    );
  }
  const derived = {
    ...schema,
    roots: [syntheticNotificationRoot(operation, schema)],
  };
  let document: Document;
  try {
    document = yangJsonToDocument(
      derived,
      { [notificationName]: body },
      { document: targetDocument },
    );
  } catch (error) {
    throw new RestconfNotificationError(
      `Notification body cannot be decoded: ${(error as Error).message}`,
      "invalid-body",
    );
  }
  const result = validateDataTree(derived, document);
  if (result.status !== "valid") {
    throw new RestconfNotificationError(
      `Notification body violates the schema: ${result.issues.map((issue) => `${issue.code} (${issue.path})`).join("; ")}`,
      "invalid-body",
      result.issues,
    );
  }
}

/** Decode a raw notification payload into its event time, qualified name and payload — validating against the schema when one is supplied. Throws {@link RestconfNotificationError}.
 * @param data - The raw notification payload (JSON string or parsed object).
 * @param options - Optional schema to validate against and other decode options.
 * @returns The decoded notification (event time, qualified name, payload).
 *
 * @public
 */
export function parseRestconfNotification(
  data: string | Record<string, unknown>,
  options: ParseRestconfNotificationOptions = {},
): RestconfNotification {
  const parsed = parsePayload(data);
  const wrapperKey = findWrapperKey(parsed);
  const wrapper = parsed[wrapperKey];
  if (!isPlainObject(wrapper)) {
    throw new RestconfNotificationError(
      "Notification wrapper must be an object",
      "missing-wrapper",
    );
  }
  const eventTime = extractEventTime(wrapper);
  const bodyKey = singleBodyKey(wrapper);
  const { moduleName, notificationName } = splitBodyKey(bodyKey);
  const body = extractBody(wrapper, bodyKey);
  if (options.schema) {
    if (!options.document) {
      throw new RestconfNotificationError(
        "A document is required to validate the body against the schema",
        "missing-document",
      );
    }
    validateBody(
      options.schema,
      options.document,
      moduleName,
      notificationName,
      bodyKey,
      body,
    );
  }
  return { eventTime, notification: bodyKey, data: body };
}

/**
 * Handle of a discovered notification stream: readiness, the discovered URL
 * and an idempotent `close()`.
 * @public
 */
export interface RestconfNotificationStream {
  /** Resolves on the first `open`, rejects on discovery/EventSource failure. */
  readonly ready: Promise<void>;
  /** The discovered stream URL; undefined until discovery completed. */
  readonly streamUrl: string | undefined;
  /** Stop the subscription (idempotent); later errors/messages are ignored.
   * @public
   */
  close(): void;
}

interface StreamAccess {
  encoding?: unknown;
  location?: unknown;
}

function streamStateOf(
  wrapper: Record<string, unknown>,
): Record<string, unknown> | undefined {
  return (wrapper["ietf-restconf-monitoring:restconf-state"] ??
    wrapper["restconf-state"] ??
    wrapper) as Record<string, unknown> | undefined;
}

function streamRowsOf(state: Record<string, unknown> | undefined): unknown[] {
  const streams = state?.["streams"] as Record<string, unknown> | undefined;
  const list = streams?.["stream"];
  return Array.isArray(list) ? list : list !== undefined ? [list] : [];
}

function locationInRow(
  row: unknown,
  streamName: string,
  encoding: string,
): string | undefined {
  if (!row || typeof row !== "object") {
    return undefined;
  }
  const record = row as Record<string, unknown>;
  if (record["name"] !== streamName) {
    return undefined;
  }
  const access = record["access"];
  const entries: StreamAccess[] = Array.isArray(access)
    ? access
    : access !== undefined
      ? [access]
      : [];
  for (const entry of entries) {
    if (entry?.encoding === encoding && typeof entry.location === "string") {
      return entry.location;
    }
  }
  return undefined;
}

function findStreamLocation(
  payload: unknown,
  streamName: string,
  encoding: string,
): string | undefined {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }
  const wrapper = payload as Record<string, unknown>;
  const rows = streamRowsOf(streamStateOf(wrapper));
  for (const row of rows) {
    const location = locationInRow(row, streamName, encoding);
    if (location !== undefined) {
      return location;
    }
  }
  return undefined;
}

function assertNotAborted(signal: AbortSignal | undefined): void {
  if (signal?.aborted) {
    throw (
      signal.reason ??
      new DOMException(
        "Notification stream closed before opening",
        "AbortError",
      )
    );
  }
}

function streamDiscoveryUrl(
  baseUrl: string,
  root: string,
  streamName: string,
): string {
  return joinUrl(
    baseUrl,
    `${root ? `/${root}` : ""}/data/ietf-restconf-monitoring:restconf-state/streams/stream=${encodeURIComponent(streamName)}`,
  );
}

function finalStreamUrl(
  location: string,
  baseUrl: string,
  streamQuery: string,
): string {
  const base = /^[\w+.-]+:\/\//.test(location)
    ? location
    : joinUrl(baseUrl, location);
  return streamQuery
    ? `${base}${base.includes("?") ? "&" : "?"}${streamQuery}`
    : base;
}

function defaultMakeSource(
  options: RestconfNotificationStreamOptions,
): (url: string) => EventSource {
  return (candidate: string): EventSource => {
    if (typeof globalThis.EventSource !== "function") {
      throw new Error(
        "No EventSource implementation available: pass createEventSource or run in a browser",
      );
    }
    return options.withCredentials
      ? new globalThis.EventSource(candidate, { withCredentials: true })
      : new globalThis.EventSource(candidate);
  };
}

const joinUrl = (base: string, path: string): string =>
  `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;

/** Open an SSE notification stream against a RESTCONF server — discovery, connection and teardown, with reconnect and query support.
 * @remarks
 * Opens a subscribed-notifications stream against a RESTCONF endpoint.
 *
 * @param options - Base URL, stream selection, reconnect policy and cancellation signal.
 * @returns The notification stream (events, errors, teardown).
 *
 * @example
 * ```ts
 * const stream = createRestconfNotificationStream({ baseUrl: 'http://127.0.0.1:8081' });
 * ```
 *
 * @public
 */
export function createRestconfNotificationStream(
  options: RestconfNotificationStreamOptions,
): RestconfNotificationStream {
  const streamQuery = buildStreamQuery(options.query);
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

  let current: EventSource | undefined;
  let resolvedUrl: string | undefined;
  let done = false;

  const emit = (state: RestconfStreamState): void => {
    options.onStateChange?.(state);
  };

  const close = (): void => {
    if (done) {
      return;
    }
    done = true;
    lifecycle.close();
    try {
      current?.close();
    } catch {
      // a wrapper that fails on close must not break the cleanup
    }
    current = undefined;
    emit("closed");
  };

  const openForever = (
    makeSource: (url: string) => EventSource,
    url: string,
  ): void => {
    const open = (): void => {
      if (lifecycle.closed) {
        return;
      }
      current = makeSource(url);
      current.onopen = () => {
        lifecycle.resetAttempts();
        emit("open");
      };
      current.onerror = () => {
        if (lifecycle.closed) {
          return;
        }
        if (current) {
          try {
            current.close();
          } catch {
            // ignore double-close from the implementation
          }
        }
        emit("reconnecting");
        lifecycle.schedule(open);
      };
      current.onmessage = (event: MessageEvent): void => {
        if (!lifecycle.closed) {
          options.onNotification?.({ data: String(event.data) });
        }
      };
    };
    open();
  };

  const ready = (async (): Promise<void> => {
    if (!fetchImpl) {
      throw new Error(
        "No fetch implementation available: pass fetchImpl in RestconfNotificationStreamOptions",
      );
    }
    assertNotAborted(signal);
    lifecycle.attachSignal(() => close());
    const streamName = options.stream ?? "NETCONF";
    const encoding = options.encoding ?? "json";
    const root = (options.restconfRoot ?? "/restconf").replace(
      /^\/+|\/+$/g,
      "",
    );
    const discoveryUrl = streamDiscoveryUrl(options.baseUrl, root, streamName);
    const response = await fetchImpl(discoveryUrl, {
      headers: { Accept: "application/yang-data+json" },
      ...(signal ? { signal } : {}),
    });
    if (!response.ok) {
      throw new Error(
        `Notification stream discovery failed: ${response.status} for ${discoveryUrl}`,
      );
    }
    const location = findStreamLocation(
      await response.json(),
      streamName,
      encoding,
    );
    if (!location) {
      throw new Error(
        `The server announces no '${streamName}' stream access with ${encoding} encoding`,
      );
    }
    resolvedUrl = finalStreamUrl(location, options.baseUrl, streamQuery);
    const makeSource = options.createEventSource ?? defaultMakeSource(options);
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
