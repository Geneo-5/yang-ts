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
