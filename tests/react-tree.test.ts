// @vitest-environment jsdom
/**
 * 10.4.9.7 — useRestconfTree, list level: status/entries/refreshList over one
 * listing read per semantic option set (literal options ride serialized keys,
 * client and schema ride by identity), an AbortController per run, StrictMode
 * and unmount safe, host signal honored. Red first.
 */
import { describe, expect, it } from "vitest";
import { act, createElement, StrictMode, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { useRestconfTree } from "../src/react/tree.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";
import type {
  RestconfClient,
  RestconfClientResponse,
  RestconfQueryParameters,
  YangPathSegment,
} from "../src/index.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const SOURCE = `module probe { yang-version 1.1;
  namespace "urn:probe"; prefix p;
  container top {
    list items {
      key "id";
      leaf id { type string; }
    }
    list multi {
      key "b a";
      leaf a { type string; }
      leaf b { type string; }
    }
  }
}`;

async function compile(): Promise<CompiledYangSchema> {
  return compileYangModules(
    await resolveModuleSet([parseYang(SOURCE)], {
      async loadModule() {
        return undefined;
      },
    }),
  );
}

interface StubCall {
  path: string;
}

function stubClient(bodies: Array<unknown | (() => Promise<unknown>)>): {
  client: RestconfClient;
  calls: StubCall[];
} {
  const calls: StubCall[] = [];
  let index = 0;
  const client: RestconfClient = {
    async send(request) {
      calls.push({ path: request.path });
      const next = bodies[Math.min(index++, bodies.length - 1)];
      const body =
        typeof next === "function"
          ? await (next as () => Promise<unknown>)()
          : next;
      return {
        status: 200,
        headers: { get: () => null },
        json: async () => body,
      } as unknown as RestconfClientResponse;
    },
  };
  return { client, calls };
}

function failingClient(error: Error): {
  client: RestconfClient;
  calls: StubCall[];
} {
  const calls: StubCall[] = [];
  const client: RestconfClient = {
    async send(request) {
      calls.push({ path: request.path });
      throw error;
    },
  };
  return { client, calls };
}

function mount(element: ReactElement): {
  root: Root;
  container: HTMLDivElement;
} {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root = createRoot(container);
  act(() => root.render(element));
  return { root, container };
}

async function flush(): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function Tree(props: {
  schema: CompiledYangSchema;
  client: RestconfClient;
  list?: string;
  parentPath?: YangPathSegment[];
  content?: "config" | "nonconfig" | "all";
  query?: RestconfQueryParameters;
  restconfRoot?: string;
  signal?: AbortSignal;
  onResult: (state: ReturnType<typeof useRestconfTree>) => void;
}) {
  const state = useRestconfTree({
    client: props.client,
    schema: props.schema,
    parentPath: props.parentPath ?? [{ module: "probe", name: "top" }],
    list: props.list ?? "items",
    ...(props.content ? { content: props.content } : {}),
    ...(props.query ? { query: props.query } : {}),
    ...(props.restconfRoot ? { restconfRoot: props.restconfRoot } : {}),
    ...(props.signal ? { signal: props.signal } : {}),
  });
  props.onResult(state);
  return null;
}

describe("useRestconfTree (10.4.9.7)", () => {
  it("transitions loading → ready with decoded entries carrying keys and canonical ids", async () => {
    const schema = await compile();
    const { client, calls } = stubClient([
      { "probe:top": { items: [{ id: "a" }, { id: "b" }] } },
    ]);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    expect(state?.status).toBe("loading");
    await flush();
    expect(state?.status).toBe("ready");
    expect(state?.entries.map((e) => e.keys)).toEqual([["a"], ["b"]]);
    expect(state?.entries.map((e) => e.id)).toEqual([
      "/restconf/data/probe:top/items=a",
      "/restconf/data/probe:top/items=b",
    ]);
    expect(calls).toHaveLength(1);
    act(() => root.unmount());
    container.remove();
  });

  it("reaches ready with zero entries for an empty list", async () => {
    const schema = await compile();
    const { client } = stubClient([{ "probe:top": { items: [] } }]);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    await flush();
    expect(state?.status).toBe("ready");
    expect(state?.entries).toEqual([]);
    act(() => root.unmount());
    container.remove();
  });

  it("surfaces the listing error with its identity", async () => {
    const schema = await compile();
    const { RestconfListingUnsupportedError } = await import("../src/index.js");
    const error = new RestconfListingUnsupportedError(400, "fields");
    const { client } = failingClient(error);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    await flush();
    expect(state?.status).toBe("error");
    expect(state?.error).toBeInstanceOf(RestconfListingUnsupportedError);
    act(() => root.unmount());
    container.remove();
  });

  it("reads once across a semantically identical literal rerender", async () => {
    const schema = await compile();
    const { client, calls } = stubClient([
      { "probe:top": { items: [{ id: "a" }] } },
    ]);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const render = (parentPath: YangPathSegment[]) =>
      act(() =>
        root.render(
          createElement(Tree, {
            schema,
            client,
            parentPath,
            onResult: (s: ReturnType<typeof useRestconfTree>) => {
              state = s;
            },
          }),
        ),
      );
    render([{ module: "probe", name: "top" }]);
    await flush();
    render([{ module: "probe", name: "top" }]);
    await flush();
    expect(calls).toHaveLength(1);
    expect(state?.status).toBe("ready");
    act(() => root.unmount());
    container.remove();
  });

  it("drops a stale response after an option change", async () => {
    const schema = await compile();
    let resolveFirst: ((body: unknown) => void) | undefined;
    const first = new Promise<unknown>((resolve) => {
      resolveFirst = resolve;
    });
    const bodies: Array<unknown | (() => Promise<unknown>)> = [
      () => first,
      { "probe:top": { multi: [{ b: "2", a: "1" }] } },
    ];
    const { client, calls } = stubClient(bodies);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          list: "items",
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          list: "multi",
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await flush();
    expect(calls).toHaveLength(2);
    expect(state?.status).toBe("ready");
    expect(state?.entries.map((e) => e.keys)).toEqual([["2", "1"]]);
    resolveFirst?.({ "probe:top": { items: [{ id: "stale" }] } });
    await flush();
    expect(state?.entries.map((e) => e.keys)).toEqual([["2", "1"]]);
    act(() => root.unmount());
    container.remove();
  });

  it("re-reads on refreshList", async () => {
    const schema = await compile();
    const { client, calls } = stubClient([
      { "probe:top": { items: [{ id: "a" }] } },
    ]);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    await flush();
    expect(calls).toHaveLength(1);
    await act(async () => {
      state?.refreshList();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls).toHaveLength(2);
    act(() => root.unmount());
    container.remove();
  });

  it("surfaces an incomplete entry with no canonical id rather than repairing it", async () => {
    const schema = await compile();
    const { client } = stubClient([{ "probe:top": { multi: [{ b: "2" }] } }]);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        list: "multi",
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    await flush();
    expect(state?.status).toBe("ready");
    expect(state?.entries).toHaveLength(1);
    expect(state?.entries[0]?.status).toBe("incomplete");
    expect(state?.entries[0]?.id).toBeUndefined();
    act(() => root.unmount());
    container.remove();
  });

  it("is unmount safe mid-flight", async () => {
    const schema = await compile();
    let resolveSend: ((body: unknown) => void) | undefined;
    const pending = new Promise<unknown>((resolve) => {
      resolveSend = resolve;
    });
    const client: RestconfClient = {
      async send() {
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => pending,
        } as unknown as RestconfClientResponse;
      },
    };
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, { schema, client, onResult: () => undefined }),
      ),
    );
    act(() => root.unmount());
    resolveSend?.({ "probe:top": { items: [{ id: "late" }] } });
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    container.remove();
  });

  it("survives StrictMode double-invocation with a single surviving read", async () => {
    const schema = await compile();
    const { client, calls } = stubClient([
      { "probe:top": { items: [{ id: "a" }] } },
    ]);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(
          StrictMode,
          null,
          createElement(Tree, {
            schema,
            client,
            onResult: (s: ReturnType<typeof useRestconfTree>) => {
              state = s;
            },
          }),
        ),
      ),
    );
    await flush();
    expect(state?.status).toBe("ready");
    expect(state?.entries.map((e) => e.keys)).toEqual([["a"]]);
    expect(calls.length).toBeGreaterThanOrEqual(1);
    act(() => root.unmount());
    container.remove();
  });

  it("honors the host signal by cancelling the read", async () => {
    const schema = await compile();
    let resolveSend: ((body: unknown) => void) | undefined;
    const pending = new Promise<unknown>((resolve) => {
      resolveSend = resolve;
    });
    const calls: StubCall[] = [];
    const client: RestconfClient = {
      async send(request, extras) {
        calls.push({ path: request.path });
        extras?.signal?.addEventListener(
          "abort",
          () => resolveSend?.(undefined),
          { once: true },
        );
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => pending,
        } as unknown as RestconfClientResponse;
      },
    };
    const controller = new AbortController();
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        signal: controller.signal,
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    controller.abort();
    await flush();
    expect(state?.status).not.toBe("ready");
    act(() => root.unmount());
    container.remove();
  });
});

describe("useRestconfTree entry level (10.4.9.8)", () => {
  function entryId(
    state: ReturnType<typeof useRestconfTree> | undefined,
    index = 0,
  ): string {
    const id = state?.entries[index]?.id;
    if (!id) {
      throw new Error("expected a canonical entry id");
    }
    return id;
  }

  function listingThenExpansion(
    body: unknown,
    expansionBody: unknown,
    headers: Record<string, string> = {},
  ) {
    let index = 0;
    const bodies = [body, expansionBody];
    const calls: StubCall[] = [];
    const client: RestconfClient = {
      async send(request) {
        calls.push({ path: request.path });
        const next = bodies[Math.min(index++, bodies.length - 1)];
        return {
          status: 200,
          headers: {
            get: (name: string) => headers[name.toLowerCase()] ?? null,
          },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    return { client, calls };
  }

  async function readyState(
    schema: CompiledYangSchema,
    client: RestconfClient,
    list = "items",
  ) {
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          list,
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    return { get: () => state, root, container };
  }

  it("expands an entry with its data and cached etag/lastModified", async () => {
    const schema = await compile();
    const { client, calls } = listingThenExpansion(
      { "probe:top": { items: [{ id: "a" }] } },
      { "probe:top": { items: [{ id: "a", extra: 1 }] } },
      { etag: '"7"', "last-modified": "Wed, 01 Jan 2026 00:00:00 GMT" },
    );
    const { get, root, container } = await readyState(schema, client);
    const id = entryId(get());
    expect(id).toBe("/restconf/data/probe:top/items=a");
    await act(async () => {
      get()?.expand(id);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const expansion = get()?.entries[0]?.expansion;
    expect(expansion?.status).toBe("expanded");
    expect(expansion?.data).toEqual({
      "probe:top": { items: [{ id: "a", extra: 1 }] },
    });
    expect(expansion?.etag).toBe('"7"');
    expect(expansion?.lastModified).toBe("Wed, 01 Jan 2026 00:00:00 GMT");
    expect(calls).toHaveLength(2);
    expect(calls[1]?.path).toBe("/restconf/data/probe:top/items=a");
    act(() => root.unmount());
    container.remove();
  });

  it("collapses while keeping the cached expansion, and refreshes by re-reading", async () => {
    const schema = await compile();
    const { client, calls } = listingThenExpansion(
      { "probe:top": { items: [{ id: "a" }] } },
      { "probe:top": { items: [{ id: "a", v: 1 }] } },
    );
    const { get, root, container } = await readyState(schema, client);
    const id = entryId(get());
    await act(async () => {
      get()?.expand(id);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => {
      get()?.collapse(id);
    });
    expect(get()?.entries[0]?.expansion?.status).toBe("collapsed");
    expect(get()?.entries[0]?.expansion?.data).toEqual({
      "probe:top": { items: [{ id: "a", v: 1 }] },
    });
    await act(async () => {
      get()?.refresh(id);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls).toHaveLength(3);
    expect(get()?.entries[0]?.expansion?.status).toBe("expanded");
    act(() => root.unmount());
    container.remove();
  });

  it("runs concurrent expansions independently and isolates one failure", async () => {
    const schema = await compile();
    const bodies = [
      { "probe:top": { items: [{ id: "a" }, { id: "b" }] } },
      { "probe:top": { items: [{ id: "a", v: 1 }] } },
    ];
    let index = 0;
    const calls: StubCall[] = [];
    const client: RestconfClient = {
      async send(request) {
        calls.push({ path: request.path });
        if (request.path.includes("items=b")) {
          throw new Error("boom");
        }
        const next = bodies[Math.min(index++, bodies.length - 1)];
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    const { get, root, container } = await readyState(schema, client);
    const [a, b] = get()?.entries ?? [];
    const aId = a?.id;
    const bId = b?.id;
    if (!aId || !bId) {
      throw new Error("expected two canonical entry ids");
    }
    await act(async () => {
      get()?.expand(aId);
      get()?.expand(bId);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const expansions = get()?.entries.map((e) => e.expansion?.status);
    expect(expansions).toEqual(["expanded", "error"]);
    expect(get()?.entries[1]?.expansion?.error).toBeInstanceOf(Error);
    act(() => root.unmount());
    container.remove();
  });

  it("types a 404 expansion as gone", async () => {
    const schema = await compile();
    const { RestconfRequestError } = await import("../src/index.js");
    let index = 0;
    const bodies = [{ "probe:top": { items: [{ id: "a" }] } }];
    const client: RestconfClient = {
      async send() {
        if (index++ === 0) {
          return {
            status: 200,
            headers: { get: () => null },
            json: async () => bodies[0],
          } as unknown as RestconfClientResponse;
        }
        throw new RestconfRequestError(404, "RESTCONF request failed with 404");
      },
    };
    const { get, root, container } = await readyState(schema, client);
    const id = entryId(get());
    await act(async () => {
      get()?.expand(id);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(get()?.entries[0]?.expansion?.status).toBe("gone");
    act(() => root.unmount());
    container.remove();
  });

  it("keeps expanded data across refreshList but clears cached etag/lastModified and drops vanished entries", async () => {
    const schema = await compile();
    let listingIndex = 0;
    const listings = [
      { "probe:top": { items: [{ id: "a" }, { id: "b" }] } },
      { "probe:top": { items: [{ id: "a" }] } },
    ];
    const expansionBody = { "probe:top": { items: [{ id: "a", v: 1 }] } };
    const calls: StubCall[] = [];
    const client: RestconfClient = {
      async send(request) {
        calls.push({ path: request.path });
        if (request.path.endsWith("items=a")) {
          return {
            status: 200,
            headers: {
              get: (name: string) =>
                name.toLowerCase() === "etag" ? '"9"' : null,
            },
            json: async () => expansionBody,
          } as unknown as RestconfClientResponse;
        }
        const next = listings[Math.min(listingIndex++, listings.length - 1)];
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    const { get, root, container } = await readyState(schema, client);
    const id = entryId(get());
    await act(async () => {
      get()?.expand(id);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(get()?.entries[0]?.expansion?.etag).toBe('"9"');
    await act(async () => {
      get()?.refreshList();
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const entries = get()?.entries ?? [];
    expect(entries).toHaveLength(1);
    expect(entries[0]?.expansion?.status).toBe("expanded");
    expect(entries[0]?.expansion?.data).toEqual(expansionBody);
    expect(entries[0]?.expansion?.etag).toBeUndefined();
    act(() => root.unmount());
    container.remove();
  });

  it("ignores expand on an unknown id without sending", async () => {
    const schema = await compile();
    const { client, calls } = listingThenExpansion(
      { "probe:top": { items: [{ id: "a" }] } },
      {},
    );
    const { get, root, container } = await readyState(schema, client);
    await act(async () => {
      get()?.expand("/restconf/data/probe:top/items=nope");
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls).toHaveLength(1);
    act(() => root.unmount());
    container.remove();
  });
});

describe("useRestconfTree — host option arms", () => {
  it("rides content, query and restconfRoot into the listing request", async () => {
    const schema = await compile();
    const { client, calls } = stubClient([
      { "probe:top": { items: [{ id: "a" }] } },
    ]);
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        content: "config",
        query: { depth: 1 },
        restconfRoot: "/api",
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    await flush();
    expect(state?.status).toBe("ready");
    expect(calls[0]?.path).toContain("/api/data/probe:top");
    expect(calls[0]?.path).toContain("content=config");
    expect(calls[0]?.path).toContain("depth=1");
    act(() => root.unmount());
    container.remove();
  });

  it("expand is a no-op once the host signal is aborted", async () => {
    const schema = await compile();
    const controller = new AbortController();
    const calls: StubCall[] = [];
    let index = 0;
    const bodies = [{ "probe:top": { items: [{ id: "a" }] } }, {}];
    const client: RestconfClient = {
      async send(request) {
        calls.push({ path: request.path });
        const next = bodies[Math.min(index++, bodies.length - 1)];
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          signal: controller.signal,
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const id = state?.entries[0]?.id;
    expect(id).toBeDefined();
    controller.abort();
    await act(async () => {
      state?.expand(id!);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(calls).toHaveLength(1);
    act(() => root.unmount());
    container.remove();
  });

  it("forwards the host signal to the expansion send", async () => {
    const schema = await compile();
    const controller = new AbortController();
    const expansionSignals: (AbortSignal | undefined)[] = [];
    let index = 0;
    const bodies = [{ "probe:top": { items: [{ id: "a" }] } }, {}];
    const client: RestconfClient = {
      async send(request, extras) {
        const next = bodies[Math.min(index++, bodies.length - 1)];
        if (index === 2) {
          expansionSignals.push(extras?.signal);
        }
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          signal: controller.signal,
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const id = state?.entries[0]?.id;
    await act(async () => {
      state?.expand(id!);
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    expect(expansionSignals).toEqual([controller.signal]);
    act(() => root.unmount());
    container.remove();
  });

  it("drops an expansion response that lands after unmount", async () => {
    const schema = await compile();
    let resolveExpansion: ((body: unknown) => void) | undefined;
    const expansion = new Promise<unknown>((resolve) => {
      resolveExpansion = resolve;
    });
    let index = 0;
    const bodies = [{ "probe:top": { items: [{ id: "a" }] } }, expansion];
    const client: RestconfClient = {
      async send() {
        const next = bodies[Math.min(index++, bodies.length - 1)];
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const id = state?.entries[0]?.id;
    act(() => {
      state?.expand(id!);
    });
    act(() => root.unmount());
    resolveExpansion?.({});
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    container.remove();
  });

  it("drops an expansion failure that lands after unmount", async () => {
    const schema = await compile();
    let rejectExpansion: ((error: Error) => void) | undefined;
    const expansion = new Promise<unknown>((_resolve, reject) => {
      rejectExpansion = reject;
    });
    let index = 0;
    const bodies = [{ "probe:top": { items: [{ id: "a" }] } }, expansion];
    const client: RestconfClient = {
      async send() {
        const next = bodies[Math.min(index++, bodies.length - 1)];
        if (next instanceof Promise) {
          await next;
        }
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    const id = state?.entries[0]?.id;
    act(() => {
      state?.expand(id!);
    });
    act(() => root.unmount());
    rejectExpansion?.(new Error("late failure"));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    container.remove();
  });

  it("collapse on an unknown id is a no-op", async () => {
    const schema = await compile();
    const bodies = [{ "probe:top": { items: [{ id: "a" }] } }, {}];
    let index = 0;
    const client: RestconfClient = {
      async send() {
        const next = bodies[Math.min(index++, bodies.length - 1)];
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => next,
        } as unknown as RestconfClientResponse;
      },
    };
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() =>
      root.render(
        createElement(Tree, {
          schema,
          client,
          onResult: (s: ReturnType<typeof useRestconfTree>) => {
            state = s;
          },
        }),
      ),
    );
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 0));
    });
    await act(async () => {
      state?.collapse("/restconf/data/probe:top/items=nope");
    });
    expect(state?.entries[0]?.expansion?.status).toBe("collapsed");
    act(() => root.unmount());
    container.remove();
  });

  it("aborts the listing controller when the host signal is already aborted", async () => {
    const schema = await compile();
    const controller = new AbortController();
    controller.abort();
    const sawAborted: boolean[] = [];
    const client: RestconfClient = {
      async send(_request, extras) {
        sawAborted.push(Boolean(extras?.signal?.aborted));
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => ({ "probe:top": { items: [{ id: "a" }] } }),
        } as unknown as RestconfClientResponse;
      },
    };
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        signal: controller.signal,
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    await flush();
    expect(sawAborted).toEqual([true]);
    expect(state?.status).not.toBe("ready");
    act(() => root.unmount());
    container.remove();
  });

  it("drops a listing failure that lands after unmount", async () => {
    const schema = await compile();
    let rejectSend: ((error: Error) => void) | undefined;
    const pending = new Promise<unknown>((_resolve, reject) => {
      rejectSend = reject;
    });
    const client: RestconfClient = {
      async send() {
        await pending;
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => ({}),
        } as unknown as RestconfClientResponse;
      },
    };
    let state: ReturnType<typeof useRestconfTree> | undefined;
    const { root, container } = mount(
      createElement(Tree, {
        schema,
        client,
        onResult: (s: ReturnType<typeof useRestconfTree>) => {
          state = s;
        },
      }),
    );
    act(() => root.unmount());
    rejectSend?.(new Error("late listing failure"));
    await flush();
    expect(state?.status).not.toBe("error");
    container.remove();
  });
});
