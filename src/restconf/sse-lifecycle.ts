/**
 * §206 — internal capped-exponential reconnect + lifecycle shared by the SSE
 * entries (`createRestconfNotificationStream` and `createFetchEventSource`):
 * the closed flag, the attempt counter, the paced wait, the host-signal wiring
 * and the idempotent close. Host-specific cleanup (closing the EventSource,
 * aborting the internal fetch controller) stays with each entry. Not exported.
 */
export interface SseLifecycleOptions {
  /** First wait before re-subscribing; default 500 ms. */
  delayMs?: number;
  /** Ceiling for the doubling wait; default 30 s. */
  maxDelayMs?: number;
  /** Base cancellation signal; aborting stops the subscription. */
  signal?: AbortSignal;
}

export interface SseLifecycle {
  /** True once closed or the host aborted. */
  readonly closed: boolean;
  /** Wire the host signal; detaches it on close. Immediate abort runs `onAbort` synchronously. */
  attachSignal(onAbort: () => void): void;
  /** The paced wait for the current attempt (capped exponential). */
  pacedWait(): number;
  /** Schedule `fn` after `wait` (or the paced wait); no-op once closed or aborted. */
  schedule(fn: () => void, wait?: number): void;
  /** Reset the attempt counter (a successful open starts the pacing over). */
  resetAttempts(): void;
  /** Close: clear the timer and detach the signal; idempotent. Host cleanup stays with the entry. */
  close(): void;
}

export function createSseLifecycle(options: SseLifecycleOptions): SseLifecycle {
  const reconnectDelay = options.delayMs ?? 500;
  const maxDelay = options.maxDelayMs ?? 30_000;
  const signal = options.signal;
  let closed = false;
  let attempts = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let abortListener: (() => void) | undefined;

  const isClosed = (): boolean => closed || (signal?.aborted ?? false);

  const pacedWait = (): number =>
    Math.min(maxDelay, reconnectDelay * 2 ** attempts);

  const schedule = (fn: () => void, wait?: number): void => {
    if (isClosed()) {
      return;
    }
    const waitMs = wait ?? pacedWait();
    attempts++;
    timer = setTimeout(() => {
      timer = undefined;
      fn();
    }, waitMs);
  };

  const resetAttempts = (): void => {
    attempts = 0;
  };

  const attachSignal = (onAbort: () => void): void => {
    if (!signal) {
      return;
    }
    if (signal.aborted) {
      onAbort();
      return;
    }
    abortListener = () => onAbort();
    signal.addEventListener("abort", abortListener, { once: true });
  };

  const close = (): void => {
    if (closed) {
      return;
    }
    closed = true;
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    if (abortListener && signal) {
      signal.removeEventListener("abort", abortListener);
    }
  };

  return {
    get closed() {
      return isClosed();
    },
    attachSignal,
    pacedWait,
    schedule,
    resetAttempts,
    close,
  };
}
