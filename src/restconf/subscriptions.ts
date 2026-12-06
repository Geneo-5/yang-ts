/**
 * §10.3.4.2 — discovery of the event streams offered by a server through the
 * `ietf-subscribed-notifications` operational datastore (RFC 8650 §3.2: the
 * `streams` container of ietf-subscribed-notifications, NOT
 * ietf-restconf-monitoring — support is not required). The rows describe
 * what the server can establish, never what is established: establishing a
 * subscription is a separate RPC (10.3.4.3).
 */

/** One stream offered by the server (RFC 8639 §4 — leaves of the `stream` list). */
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

function joinUrl(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

function textOf(value: unknown): string | undefined {
  if (typeof value === "string" && value.length > 0) return value;
  if (value && typeof value === "object" && "value" in value) return textOf((value as { value: unknown }).value);
  return undefined;
}

function rowsOf(payload: unknown): Record<string, unknown>[] {
  const record = payload && typeof payload === "object" ? payload as Record<string, unknown> : {};
  for (const key of ["ietf-subscribed-notifications:stream", "stream"]) {
    const value = record[key];
    if (value === undefined) continue;
    const list = Array.isArray(value) ? value : [value];
    return list.filter((row): row is Record<string, unknown> => row !== null && typeof row === "object");
  }
  return [];
}

/**
 * GET `{root}/data/ietf-subscribed-notifications:streams/stream` and answer
 * the typed stream rows. A 404 answers `[]` (the server offers no streams);
 * any other non-OK response or an unreadable body throws. Rows without a
 * string `name` are skipped.
 */
export async function discoverSubscribedNotificationStreams(
  options: DiscoverSubscribedNotificationStreamsOptions,
): Promise<SubscribedNotificationStream[]> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (!fetchImpl) throw new Error("No fetch implementation available: pass fetchImpl in DiscoverSubscribedNotificationStreamsOptions");
  const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
  const url = joinUrl(options.baseUrl, `${root ? `/${root}` : ""}/data/ietf-subscribed-notifications:streams/stream`);
  const response = await fetchImpl(url, {
    headers: { Accept: "application/yang-data+json" },
    ...(options.signal ? { signal: options.signal } : {}),
  });
  if (response.status === 404) return [];
  if (!response.ok) throw new Error(`Subscribed-notification stream discovery failed: ${response.status} for ${url}`);
  const payload = await response.json();
  const rows: SubscribedNotificationStream[] = [];
  for (const row of rowsOf(payload)) {
    const name = textOf(row["name"]);
    if (!name) continue;
    const out: SubscribedNotificationStream = { name };
    const description = textOf(row["description"]);
    if (description) out.description = description;
    if ("replay-support" in row && row["replay-support"] !== false) out.replaySupport = true;
    const creation = textOf(row["replay-log-creation-time"]);
    if (creation) out.replayLogCreationTime = creation;
    const aged = textOf(row["replay-log-aged-time"]);
    if (aged) out.replayLogAgedTime = aged;
    rows.push(out);
  }
  return rows;
}

/** Filter forms of RFC 8639 §2.4.2 (within-subscription or by reference). */
export type EstablishSubscriptionFilter =
  | { kind: "xpath"; expression: string }
  | { kind: "subtree"; spec: unknown }
  | { kind: "reference"; name: string };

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
  /** RESTCONF root appended to the client's origin; default `/restconf`. */
  restconfRoot?: string;
}

export interface EstablishedSubscription {
  /** Subscription identifier (subscription-id, uint32). */
  id: number;
  /** Location of the subscription on the publisher (inet:uri). */
  uri: string;
  /** Revised replay start time, when the publisher revised the requested one. */
  replayStartTimeRevision?: string;
}

function filterLeaves(filter: EstablishSubscriptionFilter): Record<string, unknown> {
  switch (filter.kind) {
    case "xpath":
      if (!filter.expression) throw new Error("establishRestconfSubscription: xpath filter expression must not be empty");
      return { "stream-xpath-filter": filter.expression };
    case "subtree":
      if (filter.spec === undefined) throw new Error("establishRestconfSubscription: subtree filter spec must not be undefined");
      return { "stream-subtree-filter": filter.spec };
    case "reference":
      if (!filter.name) throw new Error("establishRestconfSubscription: reference filter name must not be empty");
      return { "stream-filter-name": filter.name };
  }
}

function outputOf(payload: unknown): Record<string, unknown> | undefined {
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return undefined;
  const record = payload as Record<string, unknown>;
  for (const key of ["ietf-subscribed-notifications:output", "output"]) {
    const wrapper = record[key];
    if (wrapper && typeof wrapper === "object" && !Array.isArray(wrapper)) return wrapper as Record<string, unknown>;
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
 */
export async function establishRestconfSubscription(
  client: { send(request: import("./client.js").RestconfExecutableRequest): Promise<{ status: number; json(): Promise<unknown> }> },
  options: EstablishSubscriptionOptions,
): Promise<EstablishedSubscription> {
  if (!options.stream) throw new Error("establishRestconfSubscription: stream must not be empty");
  const input: Record<string, unknown> = { stream: options.stream };
  if (options.filter) Object.assign(input, filterLeaves(options.filter));
  if (options.replayStartTime) input["replay-start-time"] = options.replayStartTime;
  if (options.stopTime) input["stop-time"] = options.stopTime;
  if (options.encoding) input["encoding"] = options.encoding;
  const root = (options.restconfRoot ?? "/restconf").replace(/^\/+|\/+$/g, "");
  const response = await client.send({
    method: "POST",
    path: `${root ? `/${root}` : ""}/operations/ietf-subscribed-notifications:establish-subscription`,
    headers: { "Content-Type": "application/yang-data+json", Accept: "application/yang-data+json" },
    body: { "ietf-subscribed-notifications:input": input },
  });
  const output = outputOf(await response.json());
  if (!output) throw new Error("establishRestconfSubscription: the RPC returned no readable output");
  const id = output["id"];
  if (typeof id !== "number" || !Number.isFinite(id)) throw new Error("establishRestconfSubscription: the RPC output carries no numeric id");
  const uri = textOf(output["uri"]);
  if (!uri) throw new Error("establishRestconfSubscription: the RPC output carries no uri");
  const revision = textOf(output["replay-start-time-revision"]);
  return revision ? { id, uri, replayStartTimeRevision: revision } : { id, uri };
}
