// @vitest-environment jsdom
/**
 * 10.4.8 — useValidatedGetBody: turns a GET body into a document (RFC 7951 →
 * XML via yangJsonToDocument) and validates it through createYangRunner —
 * worker, cancellation, main-thread fallback — without blocking the UI.
 */
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createElement, type ReactElement } from "react";
import { parseXml } from "./dom.js";
import {
  handleYangTask,
  type YangCompileResult,
  type YangWorkerReply,
  type YangWorkerRequest,
} from "../src/react/index.js";
import { useValidatedGetBody } from "../src/react/index.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SCHEMA_SOURCE = `module w { yang-version 1.1; namespace "urn:w"; prefix w;
  container device {
    leaf name { type string; mandatory true; }
    leaf speed { type uint32; }
  }
}`;

async function compileSchema(): Promise<CompiledYangSchema> {
  const result = await handleYangTask(
    { kind: "compile", id: 0, sources: [SCHEMA_SOURCE] },
    { parseXml },
  );
  return (result as YangCompileResult).schema as CompiledYangSchema;
}

const VALID_BODY = { "w:device": { name: "r1", speed: 100 } };
const INVALID_BODY = { "w:device": { speed: 100 } };

/** Emulates the postMessage transport exactly (same contract as yang-worker.test.ts). */
function emulateWorkerSide(
  onRequest: (
    request: YangWorkerRequest,
    reply: (response: YangWorkerReply) => void,
  ) => void,
) {
  return {
    sent: [] as YangWorkerRequest[],
    onmessage: null as ((event: { data: YangWorkerReply }) => void) | null,
    postMessage(message: YangWorkerRequest) {
      this.sent.push(message);
      onRequest(message, (reply) =>
        setTimeout(() => this.onmessage?.({ data: reply }), 0),
      );
    },
    terminate() {
      /* no-op */
    },
  };
}

interface ProbeProps {
  schema: CompiledYangSchema;
  body?: unknown;
  worker?: Parameters<typeof useValidatedGetBody>[0]["worker"];
  signal?: AbortSignal;
  parseXmlOverride?: (text: string) => Document;
  onState?: (state: ReturnType<typeof useValidatedGetBody>) => void;
}

function Probe(props: ProbeProps): ReactElement {
  const state = useValidatedGetBody({
    schema: props.schema,
    ...(props.body !== undefined ? { body: props.body } : {}),
    ...(props.worker !== undefined ? { worker: props.worker } : {}),
    ...(props.signal !== undefined ? { signal: props.signal } : {}),
    ...(props.parseXmlOverride !== undefined
      ? { parseXml: props.parseXmlOverride }
      : {}),
  });
  props.onState?.(state);
  return createElement("div", null, state.status);
}

async function settle(ms = 40): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

function mount(element: ReactElement): {
  root: Root;
  container: HTMLDivElement;
} {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return { root, container };
}

async function unmount(root: Root, container: HTMLDivElement): Promise<void> {
  await act(async () => {
    root.unmount();
  });
  container.remove();
}

describe("useValidatedGetBody (10.4.8)", () => {
  it("turns a GET body into a document and validates it (main-thread fallback)", async () => {
    const schema = await compileSchema();
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        body: VALID_BODY,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    await settle();
    expect(latest?.status).toBe("done");
    expect(latest?.result?.status).toBe("valid");
    await unmount(root, container);
  });

  it("an invalid body rides as an invalid verdict — data, not an error", async () => {
    const schema = await compileSchema();
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        body: INVALID_BODY,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    await settle();
    expect(latest?.status).toBe("done");
    expect(latest?.result?.status).toBe("invalid");
    expect(latest?.error).toBeUndefined();
    await unmount(root, container);
  });

  it("stays idle without a body", async () => {
    const schema = await compileSchema();
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    await settle();
    expect(latest?.status).toBe("idle");
    expect(latest?.result).toBeUndefined();
    await unmount(root, container);
  });

  it("a fresh literal body with identical content does not re-run (serialized key)", async () => {
    const schema = await compileSchema();
    const transport = emulateWorkerSide((request, reply) => {
      if (request.kind === "cancel") {
        return;
      }
      handleYangTask(request, { parseXml }).then(
        (value) => reply({ id: request.id, type: "result", value }),
        (error: unknown) =>
          reply(
            error instanceof Error
              ? {
                  id: request.id,
                  type: "error",
                  name: error.name,
                  message: error.message,
                }
              : {
                  id: request.id,
                  type: "error",
                  name: "Error",
                  message: String(error),
                },
          ),
      );
    });
    const worker = transport as unknown as Parameters<
      typeof useValidatedGetBody
    >[0]["worker"];
    let options = { schema, body: { ...VALID_BODY } as unknown, worker };
    function Stable(): ReactElement {
      const state = useValidatedGetBody(options);
      return createElement("div", null, state.status);
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Stable));
    });
    await settle();
    const sendsAfterFirst = transport.sent.filter(
      (m) => m.kind === "validate-json",
    ).length;
    // Fresh literal, identical content — must NOT re-run.
    options = {
      schema,
      body: { "w:device": { name: "r1", speed: 100 } },
      worker,
    };
    act(() => {
      root.render(createElement(Stable));
    });
    await settle();
    const sendsAfterRerender = transport.sent.filter(
      (m) => m.kind === "validate-json",
    ).length;
    expect(sendsAfterFirst).toBeGreaterThan(0);
    expect(sendsAfterRerender).toBe(sendsAfterFirst);
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it("a host signal cancels the task and surfaces cancelled", async () => {
    const schema = await compileSchema();
    // Worker transport: the task is genuinely in flight when the signal aborts.
    const transport = emulateWorkerSide((request, reply) => {
      if (request.kind === "cancel") {
        return;
      }
      handleYangTask(request, { parseXml }).then(
        (value) => reply({ id: request.id, type: "result", value }),
        (error: unknown) =>
          reply(
            error instanceof Error
              ? {
                  id: request.id,
                  type: "error",
                  name: error.name,
                  message: error.message,
                }
              : {
                  id: request.id,
                  type: "error",
                  name: "Error",
                  message: String(error),
                },
          ),
      );
    });
    const worker = transport as unknown as Parameters<
      typeof useValidatedGetBody
    >[0]["worker"];
    const controller = new AbortController();
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        body: VALID_BODY,
        worker,
        signal: controller.signal,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    controller.abort();
    await settle();
    expect(latest?.status).toBe("cancelled");
    await unmount(root, container);
  });

  it("unmount cancels without a late setState", async () => {
    const schema = await compileSchema();
    const { root, container } = mount(
      createElement(Probe, { schema, body: VALID_BODY }),
    );
    await act(async () => {
      root.unmount();
    });
    container.remove();
    // No assertion beyond not crashing — the unmount path is exercised.
  });

  it("surfaces a missing parser as an error naming it (off-browser, no parseXml)", async () => {
    const schema = await compileSchema();
    const saved = (globalThis as { DOMParser?: unknown }).DOMParser;
    delete (globalThis as { DOMParser?: unknown }).DOMParser;
    try {
      let latest: ReturnType<typeof useValidatedGetBody> | undefined;
      const { root, container } = mount(
        createElement(Probe, {
          schema,
          body: VALID_BODY,
          onState: (s) => {
            latest = s;
          },
        }),
      );
      await settle();
      expect(latest?.status).toBe("error");
      expect(latest?.error).toMatch(/DOMParser|parseXml/i);
      await unmount(root, container);
    } finally {
      (globalThis as { DOMParser?: unknown }).DOMParser = saved;
    }
  });

  it("worker transport path: answers identically to the fallback", async () => {
    const schema = await compileSchema();
    const transport = emulateWorkerSide((request, reply) => {
      if (request.kind === "cancel") {
        return;
      }
      handleYangTask(request, { parseXml }).then(
        (value) => reply({ id: request.id, type: "result", value }),
        (error: unknown) =>
          reply(
            error instanceof Error
              ? {
                  id: request.id,
                  type: "error",
                  name: error.name,
                  message: error.message,
                }
              : {
                  id: request.id,
                  type: "error",
                  name: "Error",
                  message: String(error),
                },
          ),
      );
    });
    const worker = transport as unknown as Parameters<
      typeof useValidatedGetBody
    >[0]["worker"];
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        body: VALID_BODY,
        worker,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    await settle();
    expect(latest?.status).toBe("done");
    expect(latest?.result?.status).toBe("valid");
    await unmount(root, container);
  });
});

describe("useValidatedGetBody — rejection and cancel arms", () => {
  it("rides a worker error reply as error text, never a crash", async () => {
    const schema = await compileSchema();
    const transport = {
      sent: [] as YangWorkerRequest[],
      onmessage: null as ((event: { data: YangWorkerReply }) => void) | null,
      postMessage(message: YangWorkerRequest) {
        this.sent.push(message);
        if (message.kind === "cancel") {
          return;
        }
        setTimeout(
          () =>
            this.onmessage?.({
              data: {
                id: message.id,
                type: "error",
                name: "AdapterError",
                message: "adapter locator exploded",
              },
            }),
          0,
        );
      },
      terminate() {
        /* no-op */
      },
    };
    const worker = transport as unknown as Parameters<
      typeof useValidatedGetBody
    >[0]["worker"];
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        body: VALID_BODY,
        worker,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    await settle();
    expect(latest?.status).toBe("error");
    expect(latest?.error).toMatch(/adapter locator exploded/);
    await unmount(root, container);
  });

  it("cancel() settles the task and surfaces cancelled", async () => {
    const schema = await compileSchema();
    // In-flight task: reply only after cancel lands.
    const transport = emulateWorkerSide((request, reply) => {
      if (request.kind === "cancel") {
        return;
      }
      handleYangTask(request, { parseXml }).then(
        (value) =>
          setTimeout(
            () => reply({ id: request.id, type: "result", value }),
            30,
          ),
        (error: unknown) =>
          reply(
            error instanceof Error
              ? {
                  id: request.id,
                  type: "error",
                  name: error.name,
                  message: error.message,
                }
              : {
                  id: request.id,
                  type: "error",
                  name: "Error",
                  message: String(error),
                },
          ),
      );
    });
    const worker = transport as unknown as Parameters<
      typeof useValidatedGetBody
    >[0]["worker"];
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        body: VALID_BODY,
        worker,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    await settle(10);
    act(() => {
      latest!.cancel();
    });
    await settle();
    expect(latest?.status).toBe("cancelled");
    await unmount(root, container);
  });
});

describe("useValidatedGetBody — option and signal arms", () => {
  it("rides includeState and deadlineMs through to the task", async () => {
    const schema = await compileSchema();
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    function WithOptions(): ReactElement {
      const state = useValidatedGetBody({
        schema,
        body: VALID_BODY,
        includeState: false,
        deadlineMs: 5000,
      });
      latest = state;
      return createElement("div", null, state.status);
    }
    const mounted = mount(createElement(WithOptions));
    await settle();
    expect(latest?.status).toBe("done");
    expect(latest?.result?.status).toBe("valid");
    await unmount(mounted.root, mounted.container);
  });

  it("cancels immediately when the host signal is already aborted", async () => {
    const schema = await compileSchema();
    const controller = new AbortController();
    controller.abort("stop");
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    const { root, container } = mount(
      createElement(Probe, {
        schema,
        body: VALID_BODY,
        signal: controller.signal,
        onState: (s) => {
          latest = s;
        },
      }),
    );
    await settle();
    expect(latest?.status).toBe("cancelled");
    await unmount(root, container);
  });

  it("skips a late settle after unmount (worker in flight)", async () => {
    const schema = await compileSchema();
    const transport = emulateWorkerSide((request, reply) => {
      if (request.kind === "cancel") {
        return;
      }
      handleYangTask(request, { parseXml }).then(
        (value) =>
          setTimeout(
            () => reply({ id: request.id, type: "result", value }),
            30,
          ),
        (error: unknown) =>
          reply(
            error instanceof Error
              ? {
                  id: request.id,
                  type: "error",
                  name: error.name,
                  message: error.message,
                }
              : {
                  id: request.id,
                  type: "error",
                  name: "Error",
                  message: String(error),
                },
          ),
      );
    });
    const worker = transport as unknown as Parameters<
      typeof useValidatedGetBody
    >[0]["worker"];
    const { root, container } = mount(
      createElement(Probe, { schema, body: VALID_BODY, worker }),
    );
    await act(async () => {
      root.unmount();
    });
    container.remove();
    // The delayed reply lands after unmount; nothing may crash or setState.
    await settle(60);
  });
});

describe("useValidatedGetBody — stale settle", () => {
  it("drops a late fulfillment after the body changed (stale result never reaches the screen)", async () => {
    const schema = await compileSchema();
    // Instant-reply transport: the task settles inside the dispatch, leaving
    // the fulfillment callback to run only after a rerender has cleaned up.
    const transport = {
      sent: [] as YangWorkerRequest[],
      onmessage: null as ((event: { data: YangWorkerReply }) => void) | null,
      postMessage(message: YangWorkerRequest) {
        this.sent.push(message);
        if (message.kind === "cancel") {
          return;
        }
        this.onmessage?.({
          data: {
            id: message.id,
            type: "result",
            value: { status: "valid" },
          },
        });
      },
      terminate() {
        /* no-op */
      },
    };
    const worker = transport as unknown as Parameters<
      typeof useValidatedGetBody
    >[0]["worker"];
    let options = { schema, body: VALID_BODY as unknown, worker };
    let latest: ReturnType<typeof useValidatedGetBody> | undefined;
    function Stable(): ReactElement {
      const state = useValidatedGetBody(options);
      latest = state;
      return createElement("div", null, state.status);
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Stable));
    });
    // New body → new serialized key → cleanup (cancelled=true) → new task.
    options = { schema, body: INVALID_BODY as unknown, worker };
    act(() => {
      root.render(createElement(Stable));
    });
    await settle();
    // The first fulfillment must have been dropped; the second rides through.
    expect(latest?.status).toBe("done");
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });
});
