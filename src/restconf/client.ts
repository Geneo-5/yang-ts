/**
 * §199–§203 — RESTCONF client: executes the requests the builders in
 * `paths.ts` produce through an injectable fetch. The library never touches a
 * global at import time: `fetchImpl` is required unless `globalThis.fetch`
 * already exists at the moment `createRestconfClient` is called.
 *
 * §200 (auth): static extra headers or a per-request header provider (bearer
 * tokens and the like live in the host application — prefer in-memory state;
 * cookie sessions via `credentials`).
 *
 * §201 (responses): success returns status + header lookup + lazy JSON;
 * `ietf-restconf:errors` bodies (RFC 8040 §7) map to `RestconfRequestError`
 * with the RFC fields kept verbatim; non-RESTCONF error bodies still yield a
 * typed error carrying the status. `ETag`/`Last-Modified`/`Location` reach
 * the caller through the header lookup so it can send `If-Match`/
 * `If-Unmodified-Since` (409/412 arrive as typed errors), and 204 yields an
 * undefined JSON body.
 */
import type { RestconfDataRequest, RestconfRpcRequest } from "./paths.js";

/** A request either builder produces (data CRUD/HEAD or RPC POST).
 * @public
 */
export type RestconfExecutableRequest =
  RestconfDataRequest | RestconfRpcRequest;

/** Extra headers: static record or a per-request provider callback.
 * @public
 */
export type RestconfHeaderSource =
  | Readonly<Record<string, string>>
  | ((request: {
      method: string;
      path: string;
    }) =>
      | Readonly<Record<string, string>>
      | Promise<Readonly<Record<string, string>>>);

/**
 * Options for `createRestconfClient`: origin, fetch implementation,
 * extra headers and credentials.
 * @public
 */
export interface RestconfClientOptions {
  /**
   * Origin of the server, e.g. `https://host`. Request paths produced by the
   * builders carry the RESTCONF root themselves (`/restconf/…` or whatever
   * root the builders were called with) — there is deliberately no root
   * option here, so origin and root can never disagree.
   */
  baseUrl: string;
  /** Fetch implementation; required when `globalThis.fetch` is absent. */
  fetchImpl?: typeof fetch;
  /** Extra headers sent with every request (static record or provider). */
  headers?: RestconfHeaderSource;
  /** Cookie/session credentials forwarded to fetch (e.g. `include`). */
  credentials?: RequestCredentials;
  /** Base cancellation signal for every request of this client. */
  signal?: AbortSignal;
  /**
   * §203: retry policy. `attempts` is the total number of tries (1 = off,
   * the default) and applies to idempotent methods only (GET/HEAD), on
   * transport failures, per-call timeouts and 5xx responses; cancellation
   * and 4xx never retry. `backoffMs` doubles after each failed try.
   * @public
   */
  retry?: RestconfRetryOptions;
}

/** Retry policy for sends: total tries and a doubling base wait.
 * @public
 */
export interface RestconfRetryOptions {
  /** Total tries; default 1 (no retry). */
  attempts?: number;
  /** Base wait between tries, doubling each time; default 0.
   * @public
   */
  backoffMs?: number;
}

/** Minimal header lookup the caller uses for `Location`/`ETag`/`Last-Modified`.
 * @public
 */
export interface RestconfClientResponse {
  /** HTTP status of the response. */
  readonly status: number;
  /** Minimal header lookup (Location/ETag/Last-Modified). */
  headers: { get(name: string): string | null };
  /** Parsed JSON body; `undefined` for 204 (and bodies the server left empty).
   * @public
   */
  json(): Promise<unknown>;
}

/** RFC 8650 §3.3 Table 1 — general subscription error identities (event streams, first cut).
 * @public
 */
export type SubscribedNotificationError =
  | "dscp-unavailable"
  | "encoding-unsupported"
  | "filter-unsupported"
  | "insufficient-resources"
  | "no-such-subscription"
  | "replay-unsupported";

const SUBSCRIPTION_ERROR_IDS: ReadonlySet<string> = new Set([
  "dscp-unavailable",
  "encoding-unsupported",
  "filter-unsupported",
  "insufficient-resources",
  "no-such-subscription",
  "replay-unsupported",
]);

/** Derive the typed identity from an RFC 8650 §3.3 `error-app-tag` (`<module>:<identity>`).
 * @public
 */
function subscriptionErrorOf(
  appTag: string | undefined,
): SubscribedNotificationError | undefined {
  if (!appTag) {
    return undefined;
  }
  const match = /^ietf-subscribed-notifications:(.+)$/.exec(appTag);
  if (!match) {
    return undefined;
  }
  const identity = match[1]!;
  return SUBSCRIPTION_ERROR_IDS.has(identity)
    ? (identity as SubscribedNotificationError)
    : undefined;
}

/** Per-call sending overrides: conditional headers (`If-Match`, …), a signal replacing the base one, and a timeout (§203).
 * @public
 */
export interface RestconfSendOptions {
  /** Extra per-call headers. */
  headers?: Readonly<Record<string, string>>;
  /** Per-call abort signal. */
  signal?: AbortSignal;
  /** Per-call request timeout in milliseconds; exceeding it rejects with a `TimeoutError` (and retries idempotent requests while attempts remain). */
  timeoutMs?: number;
}

/** The RESTCONF client: execute builder-produced requests through an injected fetch.
 * @public
 */
export interface RestconfClient {
  /** Execute one builder-produced request through the injected fetch.
   * @public
   */
  send(
    request: RestconfExecutableRequest,
    extras?: RestconfSendOptions,
  ): Promise<RestconfClientResponse>;
}

/**
 * §205: a request that never got an HTTP response (browser `TypeError` —
 * CORS, DNS, offline). Because browsers hide the status and headers of
 * blocked responses, the message carries the checklist hint instead of the
 * generic "Failed to fetch"; the original error stays reachable as `cause`.
 * @public
 */
export class RestconfNetworkError extends Error {
  /**
   * Thrown when the browser fails to reach the RESTCONF endpoint.
   *
   * @param cause - Original browser error (CORS/DNS/offline).
   */
  constructor(cause: unknown) {
    super(
      "RESTCONF request failed without an HTTP response — the browser hides the real status. " +
        "Check CORS: the server must send Access-Control-Allow-Origin for this origin, list the " +
        "method and the Accept/Content-Type headers in Access-Control-Allow-Methods/-Headers, and " +
        "answer any OPTIONS preflight; also verify the URL and the network.",
    );
    this.name = "RestconfNetworkError";
    this.cause = cause;
  }
}

/**
 * A request that failed (non-2xx). When the body carried an RFC 8040 §7
 * `ietf-restconf:errors` payload, the first error entry's fields populate
 * `errorType`/`errorTag`/`errorPath` and `errorMessages` lists every entry's
 * message; other bodies keep only the status and the raw complaint.
 
 * @public
 */
export class RestconfRequestError extends Error {
  /** HTTP status of the failed response. */
  readonly status: number;
  /** RFC 8040 §7 error-type (undefined when absent). */
  readonly errorType: string | undefined;
  /** RFC 8040 §7 error-tag (undefined when absent). */
  readonly errorTag: string | undefined;
  /** RFC 8040 §7 error-path (undefined when absent). */
  readonly errorPath: string | undefined;
  /** RFC 8040 §7 error-app-tag (undefined when absent). */
  readonly errorAppTag: string | undefined;
  /** RFC 8650 §3.3 typed identity when the `error-app-tag` is a Table 1 subscription identity. */
  readonly subscriptionError: SubscribedNotificationError | undefined;
  /** Every entry's error-message from the RFC 8040 §7 payload (empty otherwise). */
  readonly errorMessages: readonly string[];

  constructor(
    status: number,
    message: string,
    details: {
      errorType?: string | undefined;
      errorTag?: string | undefined;
      errorPath?: string | undefined;
      errorAppTag?: string | undefined;
      errorMessages?: readonly string[] | undefined;
    } = {},
  ) {
    super(message);
    this.name = "RestconfRequestError";
    this.status = status;
    this.errorType = details.errorType;
    this.errorTag = details.errorTag;
    this.errorPath = details.errorPath;
    this.errorAppTag = details.errorAppTag;
    this.subscriptionError = subscriptionErrorOf(details.errorAppTag);
    this.errorMessages = details.errorMessages ?? [];
  }
}

/**
 * 10.4.9.6 — a 400 `invalid-value` (RFC 8040 §4.8) on a listing read: the
 * server does not support the `fields` parameter, an optional capability
 * (§5.1). Typed separately from the generic request error so the hook can
 * report "listing unsupported" instead of a request failure; `parameter`
 * names the rejected query parameter.
 * @public
 */
export class RestconfListingUnsupportedError extends RestconfRequestError {
  /** Name of the rejected query parameter. */
  readonly parameter: string;

  constructor(
    status: number,
    parameter: string,
    details: {
      errorType?: string | undefined;
      errorTag?: string | undefined;
      errorPath?: string | undefined;
      errorAppTag?: string | undefined;
      errorMessages?: readonly string[] | undefined;
    } = {},
  ) {
    super(
      status,
      `RESTCONF listing read rejected '${parameter}' — an optional capability (RFC 8040 §5.1)`,
      details,
    );
    this.name = "RestconfListingUnsupportedError";
    this.parameter = parameter;
  }
}

interface RawRpcError {
  "error-type"?: unknown;
  "error-tag"?: unknown;
  "error-path"?: unknown;
  "error-app-tag"?: unknown;
  "error-message"?: unknown;
}

const textOf = (value: unknown): string | undefined => {
  if (typeof value === "string") {
    return value;
  }
  if (
    value &&
    typeof value === "object" &&
    typeof (value as Record<string, unknown>)["#text"] === "string"
  ) {
    return (value as Record<string, string>)["#text"];
  }
  return undefined;
};

const ERROR_KEYS = ["ietf-restconf:errors", "errors"];
const errorPlaceholders: readonly string[] = [];

async function typedError(
  response: { status: number; statusText: string },
  body: unknown,
): Promise<RestconfRequestError> {
  const payload =
    body && typeof body === "object" && !Array.isArray(body)
      ? (body as Record<string, unknown>)
      : undefined;
  const wrapper = payload
    ? (ERROR_KEYS.map((key) => payload[key]).find(
        (entry) => entry && typeof entry === "object",
      ) as Record<string, unknown> | undefined)
    : undefined;
  const list =
    wrapper && Array.isArray(wrapper.error)
      ? (wrapper.error as RawRpcError[])
      : [];
  const first = list[0];
  if (!first) {
    return new RestconfRequestError(
      response.status,
      `RESTCONF request failed with ${response.status} ${response.statusText}`,
    );
  }
  const messages = list
    .map((entry) => textOf(entry["error-message"]))
    .filter(
      (message): message is string => message !== undefined && message !== "",
    );
  return new RestconfRequestError(
    response.status,
    `RESTCONF request failed with ${response.status} (${textOf(first["error-tag"]) ?? response.statusText})`,
    {
      errorType: textOf(first["error-type"]),
      errorTag: textOf(first["error-tag"]),
      errorPath: textOf(first["error-path"]),
      errorAppTag: textOf(first["error-app-tag"]),
      ...(messages.length > 0
        ? { errorMessages: messages }
        : { errorMessages: errorPlaceholders }),
    },
  );
}

/** 10.4.9.6 — upgrade a tagged listing read's 400 invalid-value into the typed listing-unsupported error.
 * @public
 */
function listingUnsupportedError(
  request: RestconfExecutableRequest,
  status: number,
  error: RestconfRequestError,
): RestconfListingUnsupportedError | undefined {
  const listing = "listing" in request ? request.listing : undefined;
  if (!listing || status !== 400 || error.errorTag !== "invalid-value") {
    return undefined;
  }
  return new RestconfListingUnsupportedError(status, listing.parameter, {
    errorType: error.errorType,
    errorTag: error.errorTag,
    errorPath: error.errorPath,
    errorAppTag: error.errorAppTag,
    errorMessages: error.errorMessages,
  });
}

/**
 * Create the client. `baseUrl` is the server origin (or any base the
 * request-builder paths attach to); a request `path` must be usable as a
 * root-relative suffix.
 * @remarks
 * Creates a RESTCONF client bound to a base URL. Pass `fetchImpl` for tests.
 *
 * @param options - Base URL, optional fetch injection, retry policy and cancellation signal.
 * @returns A RESTCONF client bound to the base URL.
 *
 * @example
 * ```ts
 * const client = createRestconfClient({ baseUrl: 'http://127.0.0.1:8081/restconf' });
 * ```
 *
 * @public
 */
export function createRestconfClient(
  options: RestconfClientOptions,
): RestconfClient {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  if (!fetchImpl) {
    throw new Error(
      "No fetch implementation available: pass fetchImpl in RestconfClientOptions",
    );
  }
  const base = options.baseUrl.replace(/\/+$/, "");
  const closure = options.signal;
  const headerSource = options.headers;
  const retryAttempts = Math.max(1, options.retry?.attempts ?? 1);
  const retryBackoff = Math.max(0, options.retry?.backoffMs ?? 0);
  const wait = (ms: number): Promise<void> =>
    new Promise((resolve) => {
      setTimeout(resolve, ms);
    });

  return {
    async send(
      request: RestconfExecutableRequest,
      extras: RestconfSendOptions = {},
    ): Promise<RestconfClientResponse> {
      const idempotent = request.method === "GET" || request.method === "HEAD";
      const maxAttempts = idempotent ? retryAttempts : 1;
      const finishSignal = extras.signal ?? closure;
      const headers = await mergeSendHeaders(request, headerSource, extras);
      const url = `${base}${request.path}`;

      let attempt = 1;
      for (;;) {
        const timeout = setupRequestTimeout(extras, finishSignal);
        try {
          const response = await fetchRequest(
            fetchImpl,
            url,
            request,
            headers,
            options.credentials,
            timeout.signal,
          );
          // §203: idempotent 5xx calls retry while attempts remain.
          const handled = await respondToResponse(
            response,
            request,
            idempotent,
            attempt,
            maxAttempts,
            retryBackoff,
            wait,
          );
          if (handled === null) {
            attempt++;
            continue;
          }
          return handled;
        } catch (error) {
          const verdict = await classifySendFailure(error, {
            finishSignal,
            timedOut: timeout.timedOut.value,
            idempotent,
            attempt,
            maxAttempts,
            retryBackoff,
            wait,
          });
          if (verdict === "retry") {
            attempt++;
            continue;
          }
        } finally {
          timeout.cleanup();
        }
      }
    },
  };
}

async function fetchRequest(
  fetchImpl: NonNullable<RestconfClientOptions["fetchImpl"]>,
  url: string,
  request: RestconfExecutableRequest,
  headers: Record<string, string>,
  credentials: RestconfClientOptions["credentials"],
  signal: AbortSignal | undefined,
): Promise<Response> {
  return fetchImpl(url, {
    method: request.method,
    headers,
    ...(request.body === undefined
      ? {}
      : { body: JSON.stringify(request.body) }),
    ...(credentials ? { credentials } : {}),
    ...(signal ? { signal } : {}),
  });
}

async function mergeSendHeaders(
  request: RestconfExecutableRequest,
  headerSource: RestconfClientOptions["headers"],
  extras: RestconfSendOptions,
): Promise<Record<string, string>> {
  const extra =
    typeof headerSource === "function"
      ? await headerSource({ method: request.method, path: request.path })
      : headerSource;
  return {
    ...request.headers,
    ...(extra ?? {}),
    ...extras.headers,
  };
}

interface RequestTimeout {
  signal: AbortSignal | undefined;
  timedOut: { value: boolean };
  cleanup: () => void;
}

function setupRequestTimeout(
  extras: RestconfSendOptions,
  finishSignal: AbortSignal | undefined,
): RequestTimeout {
  if (extras.timeoutMs === undefined) {
    return {
      signal: finishSignal,
      timedOut: { value: false },
      cleanup: () => undefined,
    };
  }
  const controller = new AbortController();
  let forwardCallerAbort: (() => void) | undefined;
  if (finishSignal) {
    forwardCallerAbort = () => controller.abort(finishSignal.reason);
    finishSignal.addEventListener("abort", forwardCallerAbort, { once: true });
  }
  const timedOut = { value: false };
  const timer = setTimeout(() => {
    timedOut.value = true;
    controller.abort(
      new DOMException("The RESTCONF request timed out.", "TimeoutError"),
    );
  }, extras.timeoutMs);
  return {
    signal: controller.signal,
    timedOut,
    cleanup: () => {
      clearTimeout(timer);
      if (forwardCallerAbort && finishSignal) {
        finishSignal.removeEventListener("abort", forwardCallerAbort);
      }
    },
  };
}

async function respondToResponse(
  response: {
    status: number;
    statusText: string;
    ok: boolean;
    headers: Headers;
    json: () => Promise<unknown>;
  },
  request: RestconfExecutableRequest,
  idempotent: boolean,
  attempt: number,
  maxAttempts: number,
  retryBackoff: number,
  wait: (ms: number) => Promise<void>,
): Promise<RestconfClientResponse | null> {
  if (idempotent && response.status >= 500 && attempt < maxAttempts) {
    await wait(retryBackoff * 2 ** (attempt - 1));
    return null;
  }
  if (response.status === 204) {
    return {
      status: 204,
      headers: response.headers,
      json: async () => undefined,
    };
  }
  if (response.ok) {
    return {
      status: response.status,
      headers: response.headers,
      json: () => response.json(),
    };
  }
  let body: unknown;
  try {
    body = await response.json();
  } catch {
    body = undefined;
  }
  const error = await typedError(response, body);
  const upgraded = listingUnsupportedError(request, response.status, error);
  if (upgraded) {
    throw upgraded;
  }
  throw error;
}

interface SendFailureContext {
  finishSignal: AbortSignal | undefined;
  timedOut: boolean;
  idempotent: boolean;
  attempt: number;
  maxAttempts: number;
  retryBackoff: number;
  wait: (ms: number) => Promise<void>;
}

async function classifySendFailure(
  error: unknown,
  context: SendFailureContext,
): Promise<"retry" | never> {
  if (error instanceof RestconfRequestError) {
    throw error; // final: a server answer, never retried
  }
  // Cancellation wins over every other classification, including CORS.
  if (context.finishSignal?.aborted) {
    throw context.finishSignal.reason ?? error;
  }
  if (context.timedOut || error instanceof TypeError) {
    // Transport-class failure (timeout or no HTTP response): a timed-out
    // or idempotent request may retry while attempts remain; a POST/PUT
    // never does. Attempts spent, TypeError turns into the §205 hint.
    if (context.idempotent && context.attempt < context.maxAttempts) {
      await context.wait(context.retryBackoff * 2 ** (context.attempt - 1));
      return "retry";
    }
    if (error instanceof TypeError) {
      throw new RestconfNetworkError(error);
    }
    throw error;
  }
  throw error;
}
