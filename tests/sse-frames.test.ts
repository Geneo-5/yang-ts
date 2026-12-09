/** §206 — internal SSE frame parser: blank-line framing, field parsing, id/retry dispatch. */
import { describe, expect, it, vi } from "vitest";
import { createSseFrameParser } from "../src/restconf/sse-frames.js";

describe("createSseFrameParser", () => {
  it("dispatches one onData per blank-line-terminated frame, joining data lines with newlines", () => {
    const onData = vi.fn();
    const parser = createSseFrameParser({ onData });
    parser.push("data: one\ndata: two\n\ndata: three\n\n");
    expect(onData).toHaveBeenNthCalledWith(1, "one\ntwo");
    expect(onData).toHaveBeenNthCalledWith(2, "three");
  });

  it("buffers partial frames across pushes", () => {
    const onData = vi.fn();
    const parser = createSseFrameParser({ onData });
    parser.push("data: hel");
    parser.push("lo\n\nda");
    parser.push("ta: world\n\n");
    expect(onData).toHaveBeenNthCalledWith(1, "hello");
    expect(onData).toHaveBeenNthCalledWith(2, "world");
  });

  it("ignores comment and empty lines and strips one leading space after the colon", () => {
    const onData = vi.fn();
    const parser = createSseFrameParser({ onData });
    parser.push(": a comment\n\ndata:  spaced\n\n");
    expect(onData).toHaveBeenCalledWith(" spaced");
  });

  it("treats a line without a colon as a field with an empty value", () => {
    const onData = vi.fn();
    const parser = createSseFrameParser({ onData });
    parser.push("data\n\n");
    expect(onData).toHaveBeenCalledWith("");
  });

  it("dispatches id and retry, ignoring an invalid retry", () => {
    const onData = vi.fn();
    const onId = vi.fn();
    const onRetry = vi.fn();
    const parser = createSseFrameParser({ onData, onId, onRetry });
    parser.push("id: 42\nretry: 1500\ndata: x\n\n");
    expect(onId).toHaveBeenCalledWith("42");
    expect(onRetry).toHaveBeenCalledWith(1500);
    parser.push("retry: not-a-number\ndata: y\n\n");
    expect(onRetry).toHaveBeenCalledTimes(1);
    parser.push("retry: -5\ndata: z\n\n");
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("does not dispatch data for a frame carrying only id/retry", () => {
    const onData = vi.fn();
    const onId = vi.fn();
    const parser = createSseFrameParser({ onData, onId });
    parser.push("id: 7\n\n");
    expect(onId).toHaveBeenCalledWith("7");
    expect(onData).not.toHaveBeenCalled();
  });

  it("handles CRLF framing", () => {
    const onData = vi.fn();
    const parser = createSseFrameParser({ onData });
    parser.push("data: a\r\n\r\ndata: b\r\n\r\n");
    expect(onData).toHaveBeenNthCalledWith(1, "a");
    expect(onData).toHaveBeenNthCalledWith(2, "b");
  });
});
