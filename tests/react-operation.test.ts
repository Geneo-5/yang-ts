// @vitest-environment jsdom
/**
 * 10.4.5 — useRestconfOperation: mutation hook for RPCs and actions (10.1.1)
 * with loading/error/output state and cancellation. RPCs target the
 * /operations subtree; actions target their data resource with list keys.
 * Structural problems (wrong parent path, input on a no-input operation)
 * reject — programmer errors, mirroring useOptimisticEdit. Send failures
 * surface as plain-data outcomes; an abort surfaces as "cancelled" and
 * returns the hook to idle.
 */
import { describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createElement, type ReactElement } from "react";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
  createFormModel,
} from "../src/index.js";
import { useRestconfOperation } from "../src/react/index.js";
import { RestconfRequestError } from "../src/restconf/client.js";
import type {
  RestconfClient,
  RestconfClientResponse,
} from "../src/restconf/client.js";
import type { FormRpcOperation } from "../src/forms/form-model.js";
import type { YangPathSegment } from "../src/restconf/paths.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SOURCE = `module probe { yang-version 1.1; namespace "urn:probe"; prefix p;
  container system {
    list track { key title; leaf title { type string; }
      action rewind { input { leaf seconds { type uint32; } } output { leaf done { type boolean; } } }
    }
  }
  rpc shutdown { input { leaf reason { type string; } } output { leaf accepted { type boolean; } } }
}`;

async function compileOperations(): Promise<{
  shutdown: FormRpcOperation;
  rewind: FormRpcOperation;
}> {
  const schema = compileYangModules(
    await resolveModuleSet([parseYang(SOURCE)], {
      async loadModule() {
        return undefined;
      },
    }),
  );
  const model = createFormModel(schema);
  return {
    shutdown: model.operations.find(
      (operation) => operation.name === "shutdown",
    )!,
    rewind: model.operations.find((operation) => operation.name === "rewind")!,
  };
}

const response = (
  status: number,
  body: unknown = undefined,
): RestconfClientResponse => ({
  status,
  headers: { get: () => null },
  json: () => Promise.resolve(body),
});

interface HookView {
  last: () => ReturnType<typeof useRestconfOperation>;
  rerender: (options: Record<string, unknown>) => void;
  unmount: () => void;
}

function mountHook(
  client: RestconfClient | undefined,
  operation: FormRpcOperation | undefined,
  initialOptions: Record<string, unknown> = {},
): HookView {
  let options = initialOptions;
  const states: ReturnType<typeof useRestconfOperation>[] = [];
  const Probe = (): ReactElement => {
    states.push(useRestconfOperation(client, operation, options));
    return createElement("div");
  };
  const container = document.createElement("div");
  const root = createRoot(container);
  act(() => {
    root.render(createElement(Probe));
  });
  return {
    last: () => states[states.length - 1]!,
    rerender: (next) => {
      options = next;
      act(() => {
        root.render(createElement(Probe));
      });
    },
    unmount: () => {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

describe("useRestconfOperation (10.4.5)", () => {
  it("invokes an RPC through the /operations subtree and carries the output", async () => {
    const { shutdown } = await compileOperations();
    const send = vi
      .fn()
      .mockResolvedValue(response(200, { "probe:output": { accepted: true } }));
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown, {
      headers: { "X-Trace": "t1" },
      timeoutMs: 1234,
    });

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ reason: "maintenance" });
    });

    const request = send.mock.calls[0]![0];
    expect(request.method).toBe("POST");
    expect(request.path).toBe("/restconf/operations/probe:shutdown");
    expect(request.body).toEqual({ "probe:input": { reason: "maintenance" } });
    expect(send.mock.calls[0]![1]).toMatchObject({
      headers: { "X-Trace": "t1" },
      timeoutMs: 1234,
    });
    expect(outcome).toMatchObject({
      kind: "done",
      status: 200,
      output: { accepted: true },
    });
    expect(view.last()).toMatchObject({
      status: "done",
      output: { accepted: true },
    });
    view.unmount();
  });

  it("invokes an action on its data resource with list keys", async () => {
    const { rewind } = await compileOperations();
    const send = vi
      .fn()
      .mockResolvedValue(response(200, { "probe:output": { done: true } }));
    const client = { send } as unknown as RestconfClient;
    const path: readonly YangPathSegment[] = [
      { module: "probe", name: "system" },
      {
        module: "probe",
        name: "track",
        keys: [{ name: "title", value: "midnight" }],
      },
    ];
    const view = mountHook(client, rewind, { path });

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ seconds: 5 });
    });

    const request = send.mock.calls[0]![0];
    expect(request.method).toBe("POST");
    expect(request.path).toBe(
      "/restconf/data/probe:system/track=midnight/rewind",
    );
    expect(request.body).toEqual({ "probe:input": { seconds: 5 } });
    expect(outcome).toMatchObject({ kind: "done", output: { done: true } });
    view.unmount();
  });

  it("clears the previous output while a new invocation is in flight", async () => {
    const { shutdown } = await compileOperations();
    const send = vi
      .fn()
      .mockResolvedValue(response(200, { "probe:output": { accepted: true } }));
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown);

    await act(async () => {
      await view.last().invoke({ reason: "first" });
    });
    expect(view.last()).toMatchObject({
      status: "done",
      output: { accepted: true },
    });

    let pending: Promise<unknown> | undefined;
    act(() => {
      pending = view.last().invoke({ reason: "second" });
    });
    expect(view.last()).toMatchObject({ status: "sending", output: undefined });
    await act(async () => {
      await pending;
    });
    expect(view.last()).toMatchObject({
      status: "done",
      output: { accepted: true },
    });
    expect(send).toHaveBeenCalledTimes(2);
    view.unmount();
  });

  it("cancel() aborts the in-flight invocation and returns the hook to idle", async () => {
    const { shutdown } = await compileOperations();
    const send = vi.fn().mockImplementation(
      (_request: unknown, extras?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          extras?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown);

    let pending:
      | Promise<
          Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
        >
      | undefined;
    act(() => {
      pending = view.last().invoke({ reason: "maintenance" });
    });
    expect(view.last().status).toBe("sending");
    act(() => {
      view.last().cancel();
    });
    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await pending;
    });
    expect(outcome).toEqual({ kind: "cancelled" });
    expect(view.last()).toMatchObject({
      status: "idle",
      output: undefined,
      outcome: { kind: "cancelled" },
    });
    view.unmount();
  });

  it("a host signal aborts the in-flight invocation", async () => {
    const { shutdown } = await compileOperations();
    const send = vi.fn().mockImplementation(
      (_request: unknown, extras?: { signal?: AbortSignal }) =>
        new Promise((_resolve, reject) => {
          extras?.signal?.addEventListener(
            "abort",
            () => reject(new DOMException("Aborted", "AbortError")),
            { once: true },
          );
        }),
    );
    const client = { send } as unknown as RestconfClient;
    const controller = new AbortController();
    const view = mountHook(client, shutdown, { signal: controller.signal });

    let pending:
      | Promise<
          Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
        >
      | undefined;
    act(() => {
      pending = view.last().invoke({ reason: "maintenance" });
    });
    act(() => {
      controller.abort();
    });
    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await pending;
    });
    expect(outcome).toEqual({ kind: "cancelled" });
    expect(view.last().status).toBe("idle");
    view.unmount();
  });

  it("surfaces a server failure as plain data", async () => {
    const { shutdown } = await compileOperations();
    const failure = new RestconfRequestError(422, "RPC rejected", {
      errorType: "application",
      errorTag: "invalid-value",
      errorMessages: ["too hot"],
    });
    const send = vi.fn().mockRejectedValue(failure);
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown);

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ reason: "maintenance" });
    });

    expect(outcome).toMatchObject({
      kind: "failed",
      message: "RPC rejected",
      httpStatus: 422,
      errorTag: "invalid-value",
      errorMessages: ["too hot"],
    });
    expect(view.last()).toMatchObject({ status: "error", output: undefined });
    view.unmount();
  });

  it("fails without a client", async () => {
    const { shutdown } = await compileOperations();
    const view = mountHook(undefined, shutdown);

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ reason: "maintenance" });
    });

    expect(outcome).toMatchObject({
      kind: "failed",
      name: "RestconfClientMissing",
      httpStatus: undefined,
    });
    expect(view.last().status).toBe("error");
    view.unmount();
  });

  it("fails without an operation", async () => {
    const send = vi.fn();
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, undefined);

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ reason: "maintenance" });
    });

    expect(outcome).toMatchObject({ kind: "failed", name: "OperationMissing" });
    expect(send).not.toHaveBeenCalled();
    view.unmount();
  });

  it("keeps invoke identity stable across literal-options re-renders", async () => {
    const { shutdown } = await compileOperations();
    const send = vi
      .fn()
      .mockResolvedValue(response(200, { "probe:output": { accepted: true } }));
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown, { timeoutMs: 100 });

    const first = view.last().invoke;
    view.rerender({ timeoutMs: 5000 });
    expect(view.last().invoke).toBe(first);
    view.unmount();
  });

  it("rejects on a structural problem and leaves state untouched", async () => {
    const { rewind } = await compileOperations();
    const send = vi.fn();
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, rewind); // action without a parent path

    await expect(view.last().invoke({ seconds: 5 })).rejects.toThrow(/parent/);
    expect(send).not.toHaveBeenCalled();
    expect(view.last()).toMatchObject({ status: "idle", output: undefined });
    view.unmount();
  });
});

describe("useRestconfOperation — remaining arms", () => {
  it("cancels immediately when the host signal is already aborted", async () => {
    const { shutdown } = await compileOperations();
    const send = vi
      .fn()
      .mockRejectedValue(new DOMException("Aborted", "AbortError"));
    const client = { send } as unknown as RestconfClient;
    const controller = new AbortController();
    controller.abort("stop");
    const view = mountHook(client, shutdown, { signal: controller.signal });

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ reason: "maintenance" });
    });

    expect(outcome).toEqual({ kind: "cancelled" });
    expect(view.last().status).toBe("idle");
    view.unmount();
  });

  it("omits headers and timeoutMs from extras when not configured", async () => {
    const { shutdown } = await compileOperations();
    const send = vi
      .fn()
      .mockResolvedValue(response(200, { "probe:output": { accepted: true } }));
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown);

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ reason: "maintenance" });
    });

    expect(outcome).toMatchObject({ kind: "done" });
    const extras = send.mock.calls[0]![1] as Record<string, unknown>;
    expect(extras).not.toHaveProperty("headers");
    expect(extras).not.toHaveProperty("timeoutMs");
    expect(extras.signal).toBeInstanceOf(AbortSignal);
    view.unmount();
  });

  it("names a non-Error failure 'Error'", async () => {
    const { shutdown } = await compileOperations();
    const send = vi.fn().mockRejectedValue("plain failure");
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown);

    let outcome:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcome = await view.last().invoke({ reason: "maintenance" });
    });

    expect(outcome).toMatchObject({
      kind: "failed",
      message: "plain failure",
      name: "Error",
      httpStatus: undefined,
      errorMessages: [],
    });
    expect(view.last().status).toBe("error");
    view.unmount();
  });

  it("does not clear the shared controller when a newer invocation took over", async () => {
    const { shutdown } = await compileOperations();
    let call = 0;
    const send = vi.fn().mockImplementation(() => {
      call += 1;
      if (call === 1) {
        return new Promise((resolve) =>
          setTimeout(
            () =>
              resolve(
                response(200, { "probe:output": { accepted: true } }),
              ),
            20,
          ),
        );
      }
      return Promise.resolve(
        response(200, { "probe:output": { accepted: false } }),
      );
    });
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(client, shutdown);

    let pendingA:
      | Promise<
          Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
        >
      | undefined;
    let pendingB:
      | Promise<
          Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
        >
      | undefined;
    act(() => {
      pendingA = view.last().invoke({ reason: "slow" });
    });
    act(() => {
      pendingB = view.last().invoke({ reason: "fast" });
    });
    let outcomeB:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    let outcomeA:
      | Awaited<ReturnType<ReturnType<typeof useRestconfOperation>["invoke"]>>
      | undefined;
    await act(async () => {
      outcomeB = await pendingB;
    });
    await act(async () => {
      outcomeA = await pendingA;
    });

    expect(send).toHaveBeenCalledTimes(2);
    expect(outcomeA).toMatchObject({ kind: "done" });
    expect(outcomeB).toMatchObject({ kind: "done" });
    view.unmount();
  });
});
