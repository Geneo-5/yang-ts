// @vitest-environment jsdom
/**
 * §211 — optimistic edit flow: edit → local validation (valid/invalid/
 * indeterminate with reasons) → PATCH/PUT → reconcile with server errors.
 *
 * The hard rules:
 * - an INVALID local value never reaches the wire (blocked, reasons exposed);
 * - an INDETERMINATE value is NOT silently blocked — it submits and the
 *   pending reasons stay visible (the server is the authority); an explicit
 *   policy may choose to block instead;
 * - server failures surface the RFC 8040 §7 fields (errorTag, errorPath,
 *   errorMessages) through the client's RestconfRequestError.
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
import {
  useOptimisticEdit,
  validateOptimisticValues,
} from "../src/react/index.js";
import { RestconfRequestError } from "../src/restconf/client.js";
import type {
  RestconfClient,
  RestconfClientResponse,
} from "../src/restconf/client.js";
import type { RestconfDataRequest } from "../src/restconf/paths.js";
import type { FormModel } from "../src/forms/form-model.js";

// Same contract as tests/react-hooks.test.ts: `act` only works when the
// environment declares itself as a React act environment.
(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

async function compileModel(): Promise<FormModel> {
  const schema = compileYangModules(
    await resolveModuleSet(
      [
        parseYang(`module conf { yang-version 1.1; namespace "urn:conf"; prefix c;
      container relay {
        leaf level { type uint8 { range "1..5"; } }
        leaf mode { type enumeration { enum on; enum off; } }
      } }`),
      ],
      {
        async loadModule() {
          return undefined;
        },
      },
    ),
  );
  return createFormModel(schema, { module: "conf" });
}

describe("local verdict (§211)", () => {
  it("tells valid, invalid and indeterminate apart with reasons", async () => {
    const model = await compileModel();
    const ok = validateOptimisticValues(model.fields, {
      "/relay/level": "3",
      "/relay/mode": "on",
    });
    expect(ok.status).toBe("valid");
    expect(ok.problems).toEqual([]);

    const bad = validateOptimisticValues(model.fields, {
      "/relay/level": "9",
      "/relay/mode": "on",
    });
    expect(bad.status).toBe("invalid");
    expect(
      bad.problems.map((problem) => ({ ...problem, message: undefined })),
    ).toEqual([
      {
        path: "/relay/level",
        code: "constraint.range",
        pending: false,
        message: undefined,
      },
    ]);

    // A must/when the engine cannot evaluate here stays a VISIBLE reason, not silence.
    const evaluated = validateOptimisticValues(model.fields, {
      "/relay/level": "3",
    });
    expect(evaluated.status).toBe("valid"); // mode absent: a merge edit skips it

    const unknown = validateOptimisticValues(model.fields, {
      "/relay/mode": "solar",
    });
    expect(unknown.status).toBe("invalid");
    expect(unknown.problems[0]!.code).toBe("type.enum");
    // absent = untouched (merge semantics): never a required-error here.
    expect(validateOptimisticValues(model.fields, {}).problems).toEqual([]);
  });

  it("surfaces indeterminate as pending problems with the constraint expression", async () => {
    const schema = compileYangModules(
      await resolveModuleSet(
        [
          parseYang(`module pend { yang-version 1.1; namespace "urn:pend"; prefix p;
        leaf mode { type string; must "count(*) > 0"; }
      }`),
        ],
        {
          async loadModule() {
            return undefined;
          },
        },
      ),
    );
    const model = createFormModel(schema, { module: "pend" });
    const verdict = validateOptimisticValues(model.fields, { "/mode": "x" });
    expect(verdict.status).toBe("indeterminate");
    expect(verdict.problems.map((problem) => problem.code)).toContain(
      "pending.must",
    );
    expect(verdict.problems.map((problem) => problem.path)).toEqual(["/mode"]);
  });
});

describe("useOptimisticEdit (§211)", () => {
  const response = (
    status: number,
    headers: Record<string, string> = {},
  ): RestconfClientResponse => ({
    status,
    headers: { get: (name) => headers[name] ?? null },
    json: () => Promise.resolve(undefined),
  });

  function mountHook(
    model: FormModel,
    options: Omit<Parameters<typeof useOptimisticEdit>[0], "model">,
  ) {
    const states: ReturnType<typeof useOptimisticEdit>[] = [];
    const Probe = (): ReactElement | null => {
      states.push(useOptimisticEdit({ model, ...options }));
      return createElement("div");
    };
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Probe));
    });
    return {
      last: () => states[states.length - 1]!,
      unmount() {
        act(() => {
          root.unmount();
        });
        container.remove();
      },
    };
  }

  const base = {
    resource: { module: "conf", name: "relay" },
    path: [{ module: "conf", name: "relay" }],
  };

  it("invalid values are blocked BEFORE the wire; indeterminate values submit with visible reasons", async () => {
    const send = vi.fn().mockResolvedValue(response(204));
    const client = { send } as unknown as RestconfClient;
    const model = await compileModel();
    const view = mountHook(model, { client, ...base });
    const edit = view.last();

    await act(async () => {
      const outcome = await edit.submit({ "/relay/level": "9" });
      expect(outcome.kind).toBe("blocked");
    });
    expect(send).not.toHaveBeenCalled();
    expect(view.last().status).toBe("blocked");

    // indeterminate submits (never silently blocks) with pending reasons visible.
    const pendingModel = createFormModel(
      compileYangModules(
        await resolveModuleSet(
          [
            parseYang(`module pend { yang-version 1.1; namespace "urn:pend"; prefix p;
        leaf mode { type string; must "count(*) > 0"; }
      }`),
          ],
          {
            async loadModule() {
              return undefined;
            },
          },
        ),
      ),
      { module: "pend" },
    );
    const pendingView = mountHook(pendingModel, {
      client,
      resource: { module: "pend", name: "mode" },
      path: [{ module: "pend", name: "mode" }],
    });
    await act(async () => {
      const outcome = await pendingView.last().submit({ "/mode": "x" });
      expect(outcome.kind).toBe("done");
      expect((outcome as { verdict: { status: string } }).verdict.status).toBe(
        "indeterminate",
      );
    });
    expect(send).toHaveBeenCalledTimes(1);
    view.unmount();
    pendingView.unmount();
  });

  it("sends a PATCH by default, PUT on demand, with body from the model contract and If-Match", async () => {
    const send = vi
      .fn()
      .mockResolvedValueOnce(response(204, { ETag: '"w1"' }))
      .mockResolvedValueOnce(response(204));
    const client = { send } as unknown as RestconfClient;
    const model = await compileModel();
    const view = mountHook(model, { client, ...base });
    await act(async () => {
      const outcome = await view
        .last()
        .submit({ "/relay/level": "3", "/relay/mode": "on" });
      expect(outcome.kind).toBe("done");
      expect((outcome as { etag?: string }).etag).toBe('"w1"');
    });
    const request = send.mock.calls[0]![0] as RestconfDataRequest;
    expect(request.method).toBe("PATCH");
    expect(request.headers["Content-Type"]).toBe("application/yang-data+json");
    expect(request.body).toEqual({ "conf:relay": { level: 3, mode: "on" } });

    const putView = mountHook(model, {
      client,
      ...base,
      method: "PUT" as const,
    });
    await act(async () => {
      await putView.last().submit({ "/relay/level": "2" }, { etag: '"w0"' });
    });
    const put = send.mock.calls[1]![0] as RestconfDataRequest;
    expect(put.method).toBe("PUT");
    expect(send.mock.calls[1]![1]!.headers).toEqual({ "If-Match": '"w0"' });
    view.unmount();
    putView.unmount();
  });

  it("reconciles RFC 8040 §7 server errors with the client's error fields", async () => {
    const failure = new RestconfRequestError(422, "PATCH rejected", {
      errorType: "application",
      errorTag: "invalid-value",
      errorPath: "/conf:relay/c:level",
      errorMessages: ["too hot"],
    });
    const send = vi.fn().mockRejectedValue(failure);
    const client = { send } as unknown as RestconfClient;
    const model = await compileModel();
    const view = mountHook(model, { client, ...base });
    await act(async () => {
      const outcome = await view.last().submit({ "/relay/level": "4" });
      expect(outcome.kind).toBe("failed");
      const server = (
        outcome as {
          server: {
            errorTag?: string;
            errorMessages?: readonly string[];
            errorPath?: string;
            httpStatus?: number;
          };
        }
      ).server;
      expect(server.errorTag).toBe("invalid-value");
      expect(server.errorPath).toBe("/conf:relay/c:level");
      expect(server.errorMessages).toEqual(["too hot"]);
      expect(server.httpStatus).toBe(422);
    });
    expect(view.last().status).toBe("failed");
    view.unmount();
  });

  it("targets a list entry through a keyed path (10.4.3.1a)", async () => {
    const schema = compileYangModules(
      await resolveModuleSet(
        [
          parseYang(`module conf { yang-version 1.1; namespace "urn:conf"; prefix c;
        list interfaces {
          key "name";
          leaf name { type string; }
          leaf speed { type uint8; }
        } }`),
        ],
        {
          async loadModule() {
            return undefined;
          },
        },
      ),
    );
    const model = createFormModel(schema, { module: "conf" });
    const send = vi.fn().mockResolvedValue(response(204));
    const client = { send } as unknown as RestconfClient;
    const view = mountHook(model, {
      client,
      resource: { module: "conf", name: "interfaces" },
      path: [
        {
          module: "conf",
          name: "interfaces",
          keys: [{ name: "name", value: "eth0" }],
        },
      ],
    });
    await act(async () => {
      const outcome = await view
        .last()
        .submit({ "/interfaces[*]": [{ "/interfaces[*]/speed": 3 }] });
      expect(outcome.kind).toBe("done");
    });
    const request = send.mock.calls[0]![0] as RestconfDataRequest;
    expect(request.method).toBe("PATCH");
    expect(request.path).toContain("interfaces=eth0");
    view.unmount();
  });

  it("keeps submit stable across literal-options re-renders and follows the latest options (10.4.3.1e)", async () => {
    const send = vi.fn().mockResolvedValue(response(204));
    const client = { send } as unknown as RestconfClient;
    const model = await compileModel();
    let method: "PATCH" | "PUT" = "PATCH";
    const submits: ((v: Record<string, unknown>) => Promise<unknown>)[] = [];
    const Probe = (): ReactElement => {
      // A fresh literal per render — the caller's everyday shape.
      const edit = useOptimisticEdit({
        client,
        model,
        resource: { module: "conf", name: "relay" },
        path: [{ module: "conf", name: "relay" }],
        method,
      });
      submits.push(
        edit.submit as (v: Record<string, unknown>) => Promise<unknown>,
      );
      return createElement("div");
    };
    const container = document.createElement("div");
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Probe));
    });
    method = "PUT";
    // Force a re-render by unmounting/remounting is not honest — bump via state instead.
    act(() => {
      root.render(createElement(Probe));
    });
    expect(submits.length).toBeGreaterThanOrEqual(2);
    expect(submits[0]).toBe(submits[submits.length - 1]);
    await act(async () => {
      await submits[submits.length - 1]!({ "/relay/level": "3" });
    });
    const request = send.mock.calls[0]![0] as RestconfDataRequest;
    expect(request.method).toBe("PUT"); // the LATEST literal wins
    act(() => {
      root.unmount();
    });
  });

  describe("create and remove outcomes (10.4.3.2)", () => {
    async function nestedModel() {
      const schema = compileYangModules(
        await resolveModuleSet(
          [
            parseYang(`module conf { yang-version 1.1; namespace "urn:conf"; prefix c;
          container top {
            list items {
              key "k";
              leaf k { type string; }
              leaf v { type uint8; }
            }
          } }`),
          ],
          {
            async loadModule() {
              return undefined;
            },
          },
        ),
      );
      return { schema, model: createFormModel(schema, { module: "conf" }) };
    }

    it("POSTs a top-level instance to the datastore resource and parses Location (201)", async () => {
      const schema = compileYangModules(
        await resolveModuleSet(
          [
            parseYang(`module conf { yang-version 1.1; namespace "urn:conf"; prefix c;
          list interfaces {
            key "name";
            leaf name { type string; }
            leaf speed { type uint8; }
          } }`),
          ],
          {
            async loadModule() {
              return undefined;
            },
          },
        ),
      );
      const model = createFormModel(schema, { module: "conf" });
      const send = vi
        .fn()
        .mockResolvedValue(
          response(201, { Location: "/restconf/data/conf:interfaces=eth1" }),
        );
      const client = { send } as unknown as RestconfClient;
      const view = mountHook(model, {
        client,
        schema,
        method: "POST",
        resource: { module: "conf", name: "interfaces" },
        path: [
          {
            module: "conf",
            name: "interfaces",
            keys: [{ name: "name", value: "eth1" }],
          },
        ],
      });
      await act(async () => {
        const outcome = await view
          .last()
          .submit({ "/interfaces[*]": [{ "/interfaces[*]/speed": 3 }] });
        expect(outcome.kind).toBe("done");
        expect((outcome as { status: number }).status).toBe(201);
        expect(
          (
            outcome as {
              location?: readonly {
                name: string;
                keys?: readonly { name: string; value: string }[];
              }[];
            }
          ).location,
        ).toEqual([
          {
            name: "interfaces",
            module: "conf",
            keys: [{ name: "name", value: "eth1" }],
          },
        ]);
      });
      const request = send.mock.calls[0]![0] as RestconfDataRequest;
      expect(request.method).toBe("POST");
      expect(request.path).toBe("/restconf/data"); // top-level instance: no parent resource
      expect(request.body).toEqual({ "conf:interfaces": [{ speed: 3 }] });
      view.unmount();
    });

    it("POSTs a nested instance to its parent with only the child in the body", async () => {
      const { schema, model } = await nestedModel();
      const send = vi
        .fn()
        .mockResolvedValue(
          response(201, {
            Location: "/restconf/data/conf:top/conf:items=first",
          }),
        );
      const client = { send } as unknown as RestconfClient;
      const view = mountHook(model, {
        client,
        schema,
        method: "POST",
        resource: { module: "conf", name: "items" },
        path: [
          { module: "conf", name: "top" },
          {
            module: "conf",
            name: "items",
            keys: [{ name: "k", value: "first" }],
          },
        ],
      });
      await act(async () => {
        const outcome = await view
          .last()
          .submit({ "/top/items[*]": [{ "/top/items[*]/v": 1 }] });
        expect(outcome.kind).toBe("done");
      });
      const request = send.mock.calls[0]![0] as RestconfDataRequest;
      expect(request.method).toBe("POST");
      expect(request.path).toBe("/restconf/data/conf:top");
      expect(request.body).toEqual({ "conf:items": [{ v: 1 }] });
      view.unmount();
    });

    it("DELETEs the instance path with no body (204)", async () => {
      const send = vi.fn().mockResolvedValue(response(204));
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, {
        client,
        method: "DELETE",
        resource: { module: "conf", name: "relay" },
        path: [{ module: "conf", name: "relay" }],
      });
      await act(async () => {
        const outcome = await view.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("done");
        expect((outcome as { status: number }).status).toBe(204);
      });
      const request = send.mock.calls[0]![0] as RestconfDataRequest;
      expect(request.method).toBe("DELETE");
      expect(request.path).toContain("relay");
      expect(request.body).toBeUndefined();
      view.unmount();
    });

    it("accepts PUT 201 (created) and 204 (replaced); refuses any other 2xx", async () => {
      const model = await compileModel();
      for (const [status, ok] of [
        [201, true],
        [204, true],
        [200, false],
      ] as const) {
        const send = vi.fn().mockResolvedValue(response(status));
        const client = { send } as unknown as RestconfClient;
        const view = mountHook(model, {
          client,
          ...base,
          method: "PUT" as const,
        });
        await act(async () => {
          const outcome = await view.last().submit({ "/relay/level": "2" });
          expect(outcome.kind).toBe(ok ? "done" : "failed");
        });
        view.unmount();
      }
    });

    it("refuses a PATCH answered with anything but 204", async () => {
      const send = vi.fn().mockResolvedValue(response(200));
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, { client, ...base });
      await act(async () => {
        const outcome = await view.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
        expect(
          (outcome as { server: { httpStatus: number } }).server.httpStatus,
        ).toBe(200);
      });
      view.unmount();
    });

    it("refuses a create answered with anything but 201 + Location", async () => {
      const model = await compileModel();
      // 200 instead of 201
      const send200 = vi.fn().mockResolvedValue(response(200));
      const view200 = mountHook(model, {
        client: { send: send200 } as unknown as RestconfClient,
        ...base,
        method: "POST" as const,
      });
      await act(async () => {
        const outcome = await view200.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
      });
      view200.unmount();
      // 201 without a Location header
      const send201 = vi.fn().mockResolvedValue(response(201));
      const view201 = mountHook(model, {
        client: { send: send201 } as unknown as RestconfClient,
        ...base,
        method: "POST" as const,
      });
      await act(async () => {
        const outcome = await view201.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
      });
      view201.unmount();
      // 201 with an unparseable Location
      const sendBad = vi
        .fn()
        .mockResolvedValue(
          response(201, { Location: "/elsewhere/data/conf:relay" }),
        );
      const schema = compileYangModules(
        await resolveModuleSet(
          [
            parseYang(`module conf { yang-version 1.1; namespace "urn:conf"; prefix c;
          container relay { leaf level { type uint8 { range "1..5"; } } } }`),
          ],
          {
            async loadModule() {
              return undefined;
            },
          },
        ),
      );
      const viewBad = mountHook(model, {
        client: { send: sendBad } as unknown as RestconfClient,
        schema,
        ...base,
        method: "POST" as const,
      });
      await act(async () => {
        const outcome = await viewBad.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
      });
      viewBad.unmount();
    });

    it("omits the parsed location when no schema is supplied", async () => {
      const send = vi
        .fn()
        .mockResolvedValue(
          response(201, { Location: "/restconf/data/conf:relay" }),
        );
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, {
        client,
        ...base,
        method: "POST" as const,
      });
      await act(async () => {
        const outcome = await view.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("done");
        expect((outcome as { location?: unknown }).location).toBeUndefined();
      });
      view.unmount();
    });
  });

  describe("field errors in the failed outcome (10.4.3.4)", () => {
    it("resolves the server error-path to the targeted field", async () => {
      const failure = new RestconfRequestError(422, "PATCH rejected", {
        errorType: "application",
        errorTag: "invalid-value",
        errorPath: "/conf:relay/c:level",
        errorMessages: ["too hot"],
      });
      const send = vi.fn().mockRejectedValue(failure);
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, { client, ...base });
      await act(async () => {
        const outcome = await view.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
        const server = (
          outcome as {
            server: {
              fieldErrors?: {
                fieldPath: string;
                listEntries: readonly unknown[];
              };
            };
          }
        ).server;
        expect(server.fieldErrors).toEqual({
          fieldPath: "/relay/level",
          listEntries: [],
        });
      });
      view.unmount();
    });

    it("carries the typed 412 next to the resolved field", async () => {
      const failure = new RestconfRequestError(412, "stale edit", {
        errorTag: "precondition-failed",
        errorPath: "/conf:relay/c:level",
      });
      const send = vi.fn().mockRejectedValue(failure);
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, { client, ...base });
      await act(async () => {
        const outcome = await view.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
        const server = (
          outcome as {
            server: {
              httpStatus: number;
              errorTag?: string;
              fieldErrors?: { fieldPath: string };
            };
          }
        ).server;
        expect(server.httpStatus).toBe(412);
        expect(server.errorTag).toBe("precondition-failed");
        expect(server.fieldErrors?.fieldPath).toBe("/relay/level");
      });
      view.unmount();
    });

    it("omits fieldErrors when the error-path cannot be resolved — never guesses", async () => {
      const failure = new RestconfRequestError(422, "rejected", {
        errorTag: "invalid-value",
        errorPath: "/conf:elsewhere/c:nope",
      });
      const send = vi.fn().mockRejectedValue(failure);
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, { client, ...base });
      await act(async () => {
        const outcome = await view.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
        expect(
          (outcome as { server: { fieldErrors?: unknown } }).server.fieldErrors,
        ).toBeUndefined();
      });
      view.unmount();
    });

    it("omits fieldErrors for transport failures (no error-path to resolve)", async () => {
      const send = vi.fn().mockRejectedValue(new TypeError("fetch failed"));
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, { client, ...base });
      await act(async () => {
        const outcome = await view.last().submit({ "/relay/level": "3" });
        expect(outcome.kind).toBe("failed");
        expect(
          (outcome as { server: { fieldErrors?: unknown } }).server.fieldErrors,
        ).toBeUndefined();
      });
      view.unmount();
    });
  });

  describe("If-Match from the last read (10.4.3.3)", () => {
    it("fills If-Match from a read of the SAME path only", async () => {
      const send = vi.fn().mockResolvedValue(response(204));
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, {
        client,
        ...base,
        read: { path: [{ module: "conf", name: "relay" }], etag: '"w9"' },
      });
      await act(async () => {
        await view.last().submit({ "/relay/level": "3" });
      });
      expect(send.mock.calls[0]![1]!.headers).toEqual({ "If-Match": '"w9"' });
      view.unmount();
    });

    it("yields no header for an ancestor or descendant read — validators belong to one resource", async () => {
      for (const readPath of [
        [{ module: "conf", name: "top" }],
        [
          { module: "conf", name: "relay" },
          { module: "conf", name: "level" },
        ],
      ]) {
        const send = vi.fn().mockResolvedValue(response(204));
        const client = { send } as unknown as RestconfClient;
        const model = await compileModel();
        const view = mountHook(model, {
          client,
          ...base,
          read: { path: readPath, etag: '"w9"' },
        });
        await act(async () => {
          await view.last().submit({ "/relay/level": "3" });
        });
        expect(send.mock.calls[0]![1]!.headers).toBeUndefined();
        view.unmount();
      }
    });

    it("yields no header when the read carried no ETag", async () => {
      const send = vi.fn().mockResolvedValue(response(204));
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, {
        client,
        ...base,
        read: { path: [{ module: "conf", name: "relay" }], etag: undefined },
      });
      await act(async () => {
        await view.last().submit({ "/relay/level": "3" });
      });
      expect(send.mock.calls[0]![1]!.headers).toBeUndefined();
      view.unmount();
    });

    it("lets an explicit per-submit etag win over the read", async () => {
      const send = vi.fn().mockResolvedValue(response(204));
      const client = { send } as unknown as RestconfClient;
      const model = await compileModel();
      const view = mountHook(model, {
        client,
        ...base,
        read: { path: [{ module: "conf", name: "relay" }], etag: '"w9"' },
      });
      await act(async () => {
        await view
          .last()
          .submit({ "/relay/level": "3" }, { etag: '"explicit"' });
      });
      expect(send.mock.calls[0]![1]!.headers).toEqual({
        "If-Match": '"explicit"',
      });
      view.unmount();
    });
  });

  it("blocks an empty body loudly instead of sending nothing", async () => {
    const send = vi.fn();
    const client = { send } as unknown as RestconfClient;
    const model = await compileModel();
    const view = mountHook(model, { client, ...base });
    await act(async () => {
      const outcome = await view.last().submit({});
      expect(outcome).toMatchObject({ kind: "blocked", reason: "empty-body" });
    });
    expect(send).not.toHaveBeenCalled();
    view.unmount();
  });
});
