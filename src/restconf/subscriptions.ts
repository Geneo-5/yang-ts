/**
 * §10.3.4.2 — discovery of the event streams offered by a server through the
 * `ietf-subscribed-notifications` operational datastore (RFC 8650 §3.2: the
 * `streams` container of ietf-subscribed-notifications, NOT
 * ietf-restconf-monitoring — support is not required). The rows describe
 * what the server can establish, never what is established: establishing a
 * subscription is a separate RPC (10.3.4.3).
 */

/** One stream offered by the server (RFC 8639 §4 — leaves of the `stream` list).
 * @public
 */
export interface SubscribedNotificationStream {
  /** Stream name (list key). */
  name: string;
  /** Human-readable description, when the server carries one. */
  description?: string;
  /** Server offers replay support (leaf present and not `false`). */
  replaySupport?: boolean;
  /** Replay log creation time (RFC 3339-ish), when the server carries one. */
  replayLogCreationTime?: string;
  /** Replay log aged time (RFC 3339-ish), when the server carries one. */
  replayLogAgedTime?: string;
}

/** Options for {@link discoverSubscribedNotificationStreams} — origin, RESTCONF root, fetch and XML parser.
 * @public
 */
export interface DiscoverSubscribedNotificationStreamsOptions {
  /** Server origin, e.g. `https://host`. */
  baseUrl: string;
  /** RESTCONF root appended to the origin; default `/restconf`. */
  restconfRoot?: string;
  /** Fetch implementation; defaults to `globalThis.fetch` at call time. */
  fetchImpl?: typeof fetch;
  /** Abort signal forwarded to the discovery request. */
  signal?: AbortSignal;
}

import { createSseLifecycle } from "./sse-lifecycle.js";
import { createSseFrameParser } from "./sse-frames.js";
import { RestconfRequestError } from "./client.js";
import { parseRestconfNotification } from "./notifications.js";

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

function textOf(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) {
    return value;
  }
  if (value && typeof value === "object" && "value" in value) {
    return textOf((value as { value: unknown }).value);
  }
  return undefined;
}

function rowsOf(payload: unknown): Record<string, unknown>[] {
  const record =
    payload && typeof payload === "object"
      ? (payload as Record<string, unknown>)
      : {};
  for (const key of ["ietf-subscribed-notifications:stream", "stream"]) {
    const value = record[key];
    if (value === undefined) {
      continue;
    }
    const list = Array.isArray(value) ? value : [value];
    return list.filter(
      (row): row is Record<string, unknown> =>
        row !== null && typeof row === "object",
    );
  }
  return [];
}

/**
 * GET `{root}/data/ietf-subscribed-notifications:streams/stream` and answer
 * the typed stream rows. A 404 answers `[]` (the server offers no streams);
 * any other non-OK response or an unreadable body throws. Rows without a
 * string `name` are skipped.
 * @public
 */
function streamRowFor(
  row: Record<string, unknown>,
): SubscribedNotificationStream | undefined {
  const name = textOf(row["name"]);
  if (!name) {
    return undefined;
  }
  const out: SubscribedNotificationStream = { name };
  const description = textOf(row["description"]);
  if (description) {
    out.description = description;
  }
  if ("replay-support" in row && row["replay-support"] !== false) {
    out.replaySupport = true;
  }
  const creation = textOf(row["replay-log-creation-time"]);
  if (creation) {
    out.replayLogCreationTime = creation;
  }
  const aged = textOf(row["replay-log-aged-time"]);
  if (aged) {
    out.replayLogAgedTime = aged;
  }
  return out;
}

/** Discover the event streams a server offers (RFC 8639 §4) — leaves of the `stream` list, with honest empty verdicts.
 * @param options - Base URL, fetch injection and other discovery options.
 * @returns The offered event streams (honest empty verdicts when none).
 *
 * @public
 */
export async function discoverSubscribedNotificationStreams(
  options: DiscoverSubscribedNotificationStreamsOptions,
): Promise<SubscribedNotificationStream[]> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (!fetchImpl) {
    throw new Error(
      "No fetch implementation available: pass fetchImpl in DiscoverSubscribedNotificationStreamsOptions",
    );
  }
  const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
  const url = joinUrl(
    options.baseUrl,
    `${root ? `/${root}` : ""}/data/ietf-subscribed-notifications:streams/stream`,
  );
  const response = await fetchImpl(url, {
    headers: { Accept: "application/yang-data+json" },
    ...(options.signal ? { signal: options.signal } : {}),
  });
  if (response.status === 404) {
    return [];
  }
  if (!response.ok) {
    throw new Error(
      `Subscribed-notification stream discovery failed: ${response.status} for ${url}`,
    );
  }
  const payload = await response.json();
  const rows: SubscribedNotificationStream[] = [];
  for (const row of rowsOf(payload)) {
    const out = streamRowFor(row);
    if (out) {
      rows.push(out);
    }
  }
  return rows;
}

/** Filter forms of RFC 8639 §2.4.2 (within-subscription or by reference).
 * @public
 */
export type EstablishSubscriptionFilter =
  | { kind: "xpath"; expression: string }
  | { kind: "subtree"; spec: unknown }
  | { kind: "reference"; name: string };

/** Options for {@link establishRestconfSubscription} — stream, filter, replay/stop times, encoding and RESTCONF root.
 * @public
 */
export interface EstablishSubscriptionOptions {
  /** Event stream to subscribe against (leafref to `/sn:streams/sn:stream/sn:name`). */
  stream: string;
  /** Filter applied to the stream; absent = no filter. */
  filter?: EstablishSubscriptionFilter;
  /** Replay request: event records at or after this time (must be in the past). */
  replayStartTime?: string;
  /** Time after which notification messages must not be sent. */
  stopTime?: string;
  /** Requested encoding identityref (e.g. `encode-json`); absent = the RPC's own encoding. */
  encoding?: string;
  /** RESTCONF root appended to the client's origin; default `/restconf`.
   * @public
   */
  restconfRoot?: string;
}

/** The publisher's answer to establish-subscription: id, URI and any revised replay start time.
 * @public
 */
export interface EstablishedSubscription {
  /** Subscription identifier (subscription-id, uint32). */
  id: number;
  /** Location of the subscription on the publisher (inet:uri). */
  uri: string;
  /** Revised replay start time, when the publisher revised the requested one. */
  replayStartTimeRevision?: string;
}

function filterLeaves(
  filter: EstablishSubscriptionFilter,
  caller: string,
): Record<string, unknown> {
  switch (filter.kind) {
    case "xpath":
      if (!filter.expression) {
        throw new Error(`${caller}: xpath filter expression must not be empty`);
      }
      return { "stream-xpath-filter": filter.expression };
    case "subtree":
      if (filter.spec === undefined) {
        throw new Error(`${caller}: subtree filter spec must not be undefined`);
      }
      return { "stream-subtree-filter": filter.spec };
    case "reference":
      if (!filter.name) {
        throw new Error(`${caller}: reference filter name must not be empty`);
      }
      return { "stream-filter-name": filter.name };
  }
}

function outputOf(payload: unknown): Record<string, unknown> | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    return undefined;
  }
  const record = payload as Record<string, unknown>;
  for (const key of ["ietf-subscribed-notifications:output", "output"]) {
    const wrapper = record[key];
    if (wrapper && typeof wrapper === "object" && !Array.isArray(wrapper)) {
      return wrapper as Record<string, unknown>;
    }
  }
  return record;
}

/**
 * POST `{root}/operations/ietf-subscribed-notifications:establish-subscription`
 * (RFC 8650 §3.4, RFC 8639 §2.4.2) and read back the subscription `id` and
 * `uri` from the HTTP 200 output — never a 204. The input is flattened per
 * RFC 8639 Figure 2 / RFC 8650 A.1.1 (`stream`, filter leaf, `replay-start-time`,
 * `stop-time`, `encoding` inside `ietf-subscribed-notifications:input`). The
 * output is tolerated bare (`{ id, uri }`, as in RFC 8650 A.1.1) or wrapped in
 * `ietf-subscribed-notifications:output`. A missing `id` or `uri` throws.
 * @public
 */
function subscriptionInput(
  options: EstablishSubscriptionOptions,
): Record<string, unknown> {
  const input: Record<string, unknown> = { stream: options.stream };
  if (options.filter) {
    Object.assign(
      input,
      filterLeaves(options.filter, "establishRestconfSubscription"),
    );
  }
  if (options.replayStartTime) {
    input["replay-start-time"] = options.replayStartTime;
  }
  if (options.stopTime) {
    input["stop-time"] = options.stopTime;
  }
  if (options.encoding) {
    input["encoding"] = options.encoding;
  }
  return input;
}

function establishedFromOutput(
  output: Record<string, unknown>,
): EstablishedSubscription {
  const id = output["id"];
  if (typeof id !== "number" || !Number.isFinite(id)) {
    throw new Error(
      "establishRestconfSubscription: the RPC output carries no numeric id",
    );
  }
  const uri = textOf(output["uri"]);
  if (!uri) {
    throw new Error(
      "establishRestconfSubscription: the RPC output carries no uri",
    );
  }
  const revision = textOf(output["replay-start-time-revision"]);
  return revision
    ? { id, uri, replayStartTimeRevision: revision }
    : { id, uri };
}

/** Establish a subscription against a stream (RFC 8639 §2.4) — filter, replay and stop-time honored, typed errors propagated unchanged.
 * @param client - The RESTCONF client used to send the establish RPC.
 * @param options - Stream, filter, replay and stop-time options.
 * @returns The established subscription (id, URI, optional replay revision).
 *
 * @public
 */
export async function establishRestconfSubscription(
  client: {
    send(
      request: import("./client.js").RestconfExecutableRequest,
    ): Promise<{ status: number; json(): Promise<unknown> }>;
  },
  options: EstablishSubscriptionOptions,
): Promise<EstablishedSubscription> {
  if (!options.stream) {
    throw new Error("establishRestconfSubscription: stream must not be empty");
  }
  const input = subscriptionInput(options);
  const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
  const response = await client.send({
    method: "POST",
    path: `${root ? `/${root}` : ""}/operations/ietf-subscribed-notifications:establish-subscription`,
    headers: {
      "Content-Type": "application/yang-data+json",
      Accept: "application/yang-data+json",
    },
    body: { "ietf-subscribed-notifications:input": input },
  });
  const output = outputOf(await response.json());
  if (!output) {
    throw new Error(
      "establishRestconfSubscription: the RPC returned no readable output",
    );
  }
  return establishedFromOutput(output);
}

/** Structural client used by the subscription RPCs (establish/modify/delete).
 * @public
 */
export type SubscriptionRpcClient = {
  send(
    request: import("./client.js").RestconfExecutableRequest,
  ): Promise<{ status: number; json(): Promise<unknown> }>;
};

/** Options for {@link modifyRestconfSubscription} — subscription id, filter and stop time.
 * @public
 */
export interface ModifySubscriptionOptions {
  /** Subscription identifier to modify (subscription-id, uint32). */
  id: number;
  /** Filter applied to the stream; absent = left unchanged by the publisher.
   * @public
   */
  filter?: EstablishSubscriptionFilter;
  /** New stop time; absent = unchanged. */
  stopTime?: string;
  /** RESTCONF root appended to the client's origin; default `/restconf`. */
  restconfRoot?: string;
}

/** Options for {@link deleteRestconfSubscription} — subscription id and RESTCONF root.
 * @public
 */
export interface DeleteSubscriptionOptions {
  /** Subscription identifier to delete (subscription-id, uint32). */
  id: number;
  /** RESTCONF root appended to the client's origin; default `/restconf`.
   * @public
   */
  restconfRoot?: string;
}

function subscriptionRpcPath(root: string, name: string): string {
  return `${root ? `/${root}` : ""}/operations/ietf-subscribed-notifications:${name}`;
}

function requireSubscriptionId(caller: string, id: number): void {
  if (!Number.isInteger(id) || id < 0) {
    throw new Error(`${caller}: id must be a non-negative integer`);
  }
}

/**
 * §10.3.4.5 — POST `{root}/operations/ietf-subscribed-notifications:modify-subscription`
 * (RFC 8639 §2.4.3, Figure 4). The input is flattened like establish (`id` plus the
 * optional filter leaf and `stop-time` directly inside `ietf-subscribed-notifications:input`,
 * no target wrapper — modify carries no stream leaf). There is no output statement; a
 * rejection leaves the subscription unchanged and propagates the typed RPC error unchanged.
 * @param client - The RESTCONF client used to send the modify RPC.
 * @param options - Subscription id plus optional filter and stop-time.
 * @returns Resolves when the subscription is modified.
 *
 * @public
 */
export async function modifyRestconfSubscription(
  client: SubscriptionRpcClient,
  options: ModifySubscriptionOptions,
): Promise<void> {
  requireSubscriptionId("modifyRestconfSubscription", options.id);
  const input: Record<string, unknown> = { id: options.id };
  if (options.filter) {
    Object.assign(
      input,
      filterLeaves(options.filter, "modifyRestconfSubscription"),
    );
  }
  if (options.stopTime) {
    input["stop-time"] = options.stopTime;
  }
  const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
  await client.send({
    method: "POST",
    path: subscriptionRpcPath(root, "modify-subscription"),
    headers: {
      "Content-Type": "application/yang-data+json",
      Accept: "application/yang-data+json",
    },
    body: { "ietf-subscribed-notifications:input": input },
  });
}

/**
 * §10.3.4.5 — POST `{root}/operations/ietf-subscribed-notifications:delete-subscription`
 * (RFC 8639 §4). The input carries only the mandatory `id` leaf; there is no output
 * statement. Errors propagate unchanged — the caller decides (`close()` swallows only
 * an idempotent `no-such-subscription`).
 * @param client - The RESTCONF client used to send the delete RPC.
 * @param options - Subscription id and optional RESTCONF root.
 * @returns Resolves when the subscription is deleted (or already gone).
 *
 * @public
 */
export async function deleteRestconfSubscription(
  client: SubscriptionRpcClient,
  options: DeleteSubscriptionOptions,
): Promise<void> {
  requireSubscriptionId("deleteRestconfSubscription", options.id);
  const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
  await client.send({
    method: "POST",
    path: subscriptionRpcPath(root, "delete-subscription"),
    headers: {
      "Content-Type": "application/yang-data+json",
      Accept: "application/yang-data+json",
    },
    body: { "ietf-subscribed-notifications:input": { id: options.id } },
  });
}

/** Application state-change notification names of RFC 8639 §2.7 (delivered in their own SSE messages).
 * @public
 */
export const SUBSCRIPTION_STATE_CHANGE_TYPES = [
  "subscription-started",
  "subscription-modified",
  "subscription-terminated",
  "subscription-suspended",
  "subscription-resumed",
  "subscription-completed",
  "replay-completed",
] as const;

/** Application state-change notification identities of RFC 8639 §2.7 — delivered in their own SSE messages.
 * @public
 */
export type SubscriptionStateChangeType =
  (typeof SUBSCRIPTION_STATE_CHANGE_TYPES)[number];

/** An application state-change notification surfaced by `createRestconfSubscription`.
 * @public
 */
export interface SubscriptionStateChangeNotification {
  /** The state-change kind, derived from the module-qualified payload member. */
  type: SubscriptionStateChangeType;
  /** Event time carried by the wrapper. */
  eventTime: string;
  /** The decoded payload (bare member names).
   * @public
   */
  data: Record<string, unknown>;
}

function stateChangeTypeOf(
  bodyKey: string,
): SubscriptionStateChangeType | undefined {
  const colon = bodyKey.indexOf(":");
  if (colon < 0 || colon >= bodyKey.length - 1) {
    return undefined;
  }
  const name = bodyKey.slice(colon + 1);
  return (SUBSCRIPTION_STATE_CHANGE_TYPES as readonly string[]).includes(name)
    ? (name as SubscriptionStateChangeType)
    : undefined;
}

/** Lifecycle states of a subscription GET (same vocabulary as the notification stream).
 * @public
 */
export type RestconfSubscriptionState =
  "connecting" | "open" | "reconnecting" | "closed";

/** Thrown/surfaced when the publisher answers a subscription GET with 409 (RFC 8650 §3.4: another GET is active on the same URI). Never retried.
 * @public
 */
export class SubscriptionUriInUseError extends Error {
  /**
   * Thrown when the publisher answers a subscription GET with 409.
   *
   * @param uri - Subscription URI the publisher refused.
   */
  constructor(
    /** Subscription URI the publisher refused. */
    readonly uri: string,
  ) {
    super(`Subscription URI is already in use: ${uri}`);
    this.name = "SubscriptionUriInUseError";
  }
}

/** Options for {@link createRestconfSubscription} — client, stream, filter, replay/stop times, encoding and handlers.
 * @public
 */
export interface RestconfSubscriptionOptions {
  /** Client used for establish-subscription and delete-subscription. */
  client: import("./client.js").RestconfClient;
  /** Event stream to subscribe against. */
  stream: string;
  /** Filter applied to the stream; absent = no filter. */
  filter?: EstablishSubscriptionFilter;
  /** Replay request: event records at or after this time. */
  replayStartTime?: string;
  /** Time after which notification messages must not be sent. */
  stopTime?: string;
  /** Requested encoding identityref; absent = the RPC's own encoding. */
  encoding?: string;
  /** RESTCONF root for the RPCs; default `/restconf`. */
  restconfRoot?: string;
  /** Extra headers for the subscription GET: static record or per-connection provider. */
  headers?: import("./client.js").RestconfHeaderSource;
  /** Cookie/session credentials forwarded to the subscription GET. */
  credentials?: RequestCredentials;
  /** Fetch implementation for the subscription GET; falls back to `globalThis.fetch`. */
  fetchImpl?: typeof fetch;
  /** One callback per SSE frame; the payload stays the raw `data` text. */
  onNotification?: (notification: { data: string }) => void;
  /** Application state-change notifications (RFC 8639 §2.7) surfaced separately from raw event records; never delivered via `onNotification`.
   * @public
   */
  onStateChangeNotification?: (
    notification: SubscriptionStateChangeNotification,
  ) => void;
  /** Lifecycle states: connecting → open, reconnecting between lost sessions, closed once. */
  onStateChange?: (state: RestconfSubscriptionState) => void;
  /** Errors surfaced here: establish failures, 409 conflicts, delete failures (except an idempotent no-such-subscription). */
  onError?: (error: unknown) => void;
  /** Aborting runs the full cleanup (GET abort + delete-subscription). */
  signal?: AbortSignal;
  /** Reconnect pacing (capped exponential) for lost sessions. */
  reconnect?: { delayMs?: number; maxDelayMs?: number };
}

/** A live subscription: `ready`, current id/URI and an idempotent `close()`.
 * @public
 */
export interface RestconfSubscription {
  /** Resolves on the first open; rejects on an establish/GET failure of the first attempt; resolves on close before the first open. */
  readonly ready: Promise<void>;
  /** Current subscription identifier; undefined before the first establish. */
  readonly subscriptionId: number | undefined;
  /** Current subscription URI; undefined before the first establish. */
  readonly uri: string | undefined;
  /** Stop the subscription (idempotent): aborts the GET and calls delete-subscription.
   * @public
   */
  close(): void;
}

/**
 * §10.3.4.4 — a dynamic subscription: establish (10.3.4.3), then ONE GET on
 * the returned URI through the shared SSE layer (pacing + frame parsing, not
 * the transport). A lost session — transport failure, torn stream, or a 404 —
 * means a NEW establish-subscription (a dynamic subscription ends with its
 * transport session); every attempt goes through the paced scheduler. A 409 on
 * the GET surfaces as `SubscriptionUriInUseError` and is never retried.
 * `close()` aborts the GET and calls delete-subscription; a `no-such-subscription`
 * answer counts as success (the publisher may already have dropped it), any
 * other delete error goes to `onError`.
 * @param options - Client, stream, filter, replay/stop times, encoding and handlers.
 * @returns A subscription handle (ready, subscriptionId, uri, close).
 *
 * @public
 */
export function createRestconfSubscription(
  options: RestconfSubscriptionOptions,
): RestconfSubscription {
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
  const parser = createSseFrameParser({
    onData: (data) => {
      if (lifecycle.closed) {
        return;
      }
      let notification;
      try {
        notification = parseRestconfNotification(data);
      } catch {
        notification = undefined;
      }
      if (notification) {
        const type = stateChangeTypeOf(notification.notification);
        if (type) {
          options.onStateChangeNotification?.({
            type,
            eventTime: notification.eventTime,
            data: notification.data,
          });
          return;
        }
      }
      options.onNotification?.({ data });
    },
  });

  let done = false;
  let everOpened = false;
  let currentId: number | undefined;
  let currentUri: string | undefined;
  let readySettled = false;
  let readyResolve!: () => void;
  let readyReject!: (error: unknown) => void;
  const ready = new Promise<void>((resolve, reject) => {
    readyResolve = resolve;
    readyReject = reject;
  });
  // ready is returned to the host; a rejection nobody awaits must not crash the process.
  ready.catch(() => undefined);

  const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
  const rpcPath = (name: string): string =>
    `${root ? `/${root}` : ""}/operations/ietf-subscribed-notifications:${name}`;

  const emit = (state: RestconfSubscriptionState): void => {
    options.onStateChange?.(state);
  };

  const surface = (error: unknown): void => {
    options.onError?.(error);
  };

  const settleReady = (error?: unknown): void => {
    if (readySettled) {
      return;
    }
    readySettled = true;
    if (error === undefined) {
      readyResolve();
    } else {
      readyReject(error);
    }
  };

  const deleteSubscription = async (id: number): Promise<void> => {
    try {
      await options.client.send({
        method: "POST",
        path: rpcPath("delete-subscription"),
        headers: {
          "Content-Type": "application/yang-data+json",
          Accept: "application/yang-data+json",
        },
        body: { "ietf-subscribed-notifications:input": { id } },
      });
    } catch (error) {
      if (
        error instanceof RestconfRequestError &&
        error.subscriptionError === "no-such-subscription"
      ) {
        return;
      }
      surface(error);
    }
  };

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
    settleReady();
    emit("closed");
    const id = currentId;
    if (id !== undefined) {
      void deleteSubscription(id);
    }
  };

  lifecycle.attachSignal(() => close());

  const resolveHeaders = async (): Promise<Record<string, string>> => {
    const source = options.headers;
    if (!source) {
      return {};
    }
    const resolved =
      typeof source === "function"
        ? await source({ method: "GET", path: currentUri ?? "" })
        : source;
    return resolved ?? {};
  };

  const readFrames = async (response: Response): Promise<void> => {
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    for (;;) {
      const { done: streamDone, value } = await reader.read();
      if (streamDone) {
        break;
      }
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
  };

  const establishInput = (): EstablishSubscriptionOptions => ({
    stream: options.stream,
    ...(options.filter ? { filter: options.filter } : {}),
    ...(options.replayStartTime
      ? { replayStartTime: options.replayStartTime }
      : {}),
    ...(options.stopTime ? { stopTime: options.stopTime } : {}),
    ...(options.encoding ? { encoding: options.encoding } : {}),
    ...(options.restconfRoot ? { restconfRoot: options.restconfRoot } : {}),
  });
  const fetchSubscriptionResponse = async (
    established: EstablishedSubscription,
  ): Promise<Response> => {
    const hostHeaders = await resolveHeaders();
    return fetchImpl!(established.uri, {
      headers: new Headers({ Accept: "text/event-stream", ...hostHeaders }),
      ...(options.credentials ? { credentials: options.credentials } : {}),
      signal: internal.signal,
      cache: "no-cache",
    });
  };
  const lostSessionVerdict = (
    response: Response,
    established: EstablishedSubscription,
  ): boolean => {
    if (response.status === 409) {
      const error = new SubscriptionUriInUseError(established.uri);
      surface(error);
      if (!everOpened) {
        settleReady(error);
      }
      return true; // never retried blindly
    }
    if (!response.ok || !response.body) {
      if (response.status === 404) {
        // the publisher dropped the subscription — a lost session
        emit("reconnecting");
        scheduleRetry();
        return true;
      }
      const error = new Error(
        `Subscription GET failed: ${response.status} for ${established.uri}`,
      );
      surface(error);
      if (!everOpened) {
        settleReady(error);
      }
      return true; // other non-OK: surfaced, not retried
    }
    return false;
  };
  const connect = async (): Promise<void> => {
    if (lifecycle.closed) {
      return;
    }
    emit("connecting");
    let established;
    try {
      established = await establishRestconfSubscription(
        options.client,
        establishInput(),
      );
    } catch (error) {
      surface(error);
      if (!everOpened) {
        settleReady(error);
      }
      scheduleRetry();
      return;
    }
    currentId = established.id;
    currentUri = established.uri;
    if (!fetchImpl) {
      surface(
        new Error(
          "No fetch implementation available: pass fetchImpl in RestconfSubscriptionOptions",
        ),
      );
      scheduleRetry();
      return;
    }
    let response: Response;
    try {
      response = await fetchSubscriptionResponse(established);
    } catch {
      // transport failure — the session is lost
      emit("reconnecting");
      scheduleRetry();
      return;
    }
    if (lostSessionVerdict(response, established)) {
      return;
    }
    everOpened = true;
    emit("open");
    settleReady();
    try {
      await readFrames(response);
    } catch {
      // torn stream — fall through to the lost-session path
    }
    if (lifecycle.closed) {
      return;
    }
    emit("reconnecting");
    scheduleRetry();
  };

  const scheduleRetry = (): void => {
    if (lifecycle.closed) {
      return;
    }
    lifecycle.schedule(() => {
      void connect();
    });
  };

  void connect();

  return {
    get ready() {
      return ready;
    },
    get subscriptionId() {
      return currentId;
    },
    get uri() {
      return currentUri;
    },
    close,
  };
}
