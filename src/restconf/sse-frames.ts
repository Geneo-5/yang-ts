/**
 * §206 — internal SSE frame parser shared by the SSE entries: buffers text,
 * splits on blank lines, and dispatches each frame's `data` (lines joined with
 * a newline) plus the persistent `id` and the `retry` hint when present.
 * Comment lines (`:`) and empty lines are ignored. Not exported.
 */
export interface SseFrameHandlers {
  /** One call per frame that carries at least one `data` line. */
  onData(data: string): void;
  /** The persistent `id` of the frame, when the server sent one. */
  onId?(id: string): void;
  /** The `retry` hint in milliseconds, when the server sent a valid one. */
  onRetry?(ms: number): void;
}

export interface SseFrameParser {
  /** Append more text and dispatch every complete frame (blank-line terminated). */
  push(text: string): void;
}

interface ParsedSseFrame {
  dataLines: string[];
  frameId: string | undefined;
  retry: number | undefined;
}
function parseRetryValue(value: string): number | undefined {
  const parsed = Number.parseInt(value, 10);
  if (Number.isFinite(parsed) && parsed >= 0) {
    return parsed;
  }
  return undefined;
}
function parseSseFrameLines(raw: string): ParsedSseFrame {
  const dataLines: string[] = [];
  let frameId: string | undefined;
  let retry: number | undefined;
  for (const line of raw.split(/\r?\n/)) {
    if (line === "" || line.startsWith(":")) {
      continue;
    }
    const colon = line.indexOf(":");
    const field = colon === -1 ? line : line.slice(0, colon);
    let value = colon === -1 ? "" : line.slice(colon + 1);
    if (value.startsWith(" ")) {
      value = value.slice(1);
    }
    if (field === "data") {
      dataLines.push(value);
    } else if (field === "id") {
      frameId = value;
    } else if (field === "retry") {
      retry = parseRetryValue(value);
    }
  }
  return { dataLines, frameId, retry };
}
export function createSseFrameParser(
  handlers: SseFrameHandlers,
): SseFrameParser {
  let buffer = "";

  const dispatch = (raw: string): void => {
    const { dataLines, frameId, retry } = parseSseFrameLines(raw);
    if (frameId !== undefined) {
      handlers.onId?.(frameId);
    }
    if (retry !== undefined) {
      handlers.onRetry?.(retry);
    }
    if (dataLines.length === 0) {
      return;
    }
    handlers.onData(dataLines.join("\n"));
  };

  return {
    push(text: string): void {
      buffer += text;
      const parts = buffer.split(/\r?\n\r?\n/);
      buffer = parts.pop() ?? "";
      for (const frame of parts) {
        dispatch(frame);
      }
    },
  };
}
