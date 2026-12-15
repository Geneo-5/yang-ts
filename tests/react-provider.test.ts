// @vitest-environment jsdom
/** §208 — YangProvider: ready from an already-compiled schema, async compile in an effect, error text, stale-run drop, no-source stays loading. */
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createElement, type ReactElement } from "react";
import { YangProvider, useYangSchema } from "../src/react/provider.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";
import type { YangSchemaState } from "../src/react/provider.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const FAKE_SCHEMA = {
  roots: [],
  modules: [],
  diagnostics: [],
} as unknown as CompiledYangSchema;
const OTHER_SCHEMA = {
  roots: [{ name: "other" }],
  modules: [],
  diagnostics: [],
} as unknown as CompiledYangSchema;

interface Probe {
  states: YangSchemaState[];
  rerender(element: ReactElement): void;
  unmount(): void;
}

function mount(element: ReactElement): Probe {
  const states: YangSchemaState[] = [];
  const Probe = (): ReactElement => {
    states.push(useYangSchema());
    return createElement("div");
  };
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(
      createElement(
        element.type as never,
        element.props as never,
        createElement(Probe),
      ),
    );
  });
  return {
    states,
    rerender(next: ReactElement) {
      act(() => {
        root.render(
          createElement(
            next.type as never,
            next.props as never,
            createElement(Probe),
          ),
        );
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function provider(props: {
  schema?: CompiledYangSchema;
  compile?: () => Promise<CompiledYangSchema>;
}): ReactElement {
  return createElement(YangProvider, props, createElement("span"));
}

async function settle(ms = 40): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

describe("YangProvider (§208)", () => {
  it("exposes an already-compiled schema from the first render", () => {
    const view = mount(provider({ schema: FAKE_SCHEMA }));
    expect(view.states[0]).toEqual({ status: "ready", schema: FAKE_SCHEMA });
    view.unmount();
  });

  it("stays loading when neither schema nor compile is given", async () => {
    const view = mount(provider({}));
    await settle();
    expect(view.states[view.states.length - 1]).toEqual({ status: "loading" });
    view.unmount();
  });

  it("compiles in an effect and rides the resolved schema", async () => {
    const view = mount(
      provider({ compile: () => Promise.resolve(FAKE_SCHEMA) }),
    );
    expect(view.states[0]).toEqual({ status: "loading" });
    await settle();
    expect(view.states[view.states.length - 1]).toEqual({
      status: "ready",
      schema: FAKE_SCHEMA,
    });
    view.unmount();
  });

  it("rides compile failures as error text, never an Error object", async () => {
    const view = mount(
      provider({ compile: () => Promise.reject(new Error("boom")) }),
    );
    await settle();
    expect(view.states[view.states.length - 1]).toEqual({
      status: "error",
      error: "boom",
    });
    view.unmount();
  });

  it("rides non-Error rejections as their string form", async () => {
    const view = mount(
      provider({ compile: () => Promise.reject("plain failure") }),
    );
    await settle();
    expect(view.states[view.states.length - 1]).toEqual({
      status: "error",
      error: "plain failure",
    });
    view.unmount();
  });

  it("drops stale compile results when the factory changes", async () => {
    let resolveFirst: (schema: CompiledYangSchema) => void = () => {};
    const first = new Promise<CompiledYangSchema>((resolve) => {
      resolveFirst = resolve;
    });
    let factory = () => first;
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const states: YangSchemaState[] = [];
    const Probe = (): ReactElement => {
      states.push(useYangSchema());
      return createElement("div");
    };
    const render = (): void => {
      act(() => {
        root.render(
          createElement(
            YangProvider,
            { compile: factory },
            createElement(Probe),
          ),
        );
      });
    };
    render();
    factory = () => Promise.resolve(OTHER_SCHEMA);
    render(); // factory identity change → second compile starts, first is stale
    resolveFirst(FAKE_SCHEMA); // stale resolution must be dropped
    await settle();
    expect(states[states.length - 1]).toEqual({
      status: "ready",
      schema: OTHER_SCHEMA,
    });
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("reuses the ready state when the same schema prop persists", () => {
    const view = mount(provider({ schema: FAKE_SCHEMA }));
    const before = view.states[view.states.length - 1];
    view.rerender(provider({ schema: FAKE_SCHEMA }));
    expect(view.states[view.states.length - 1]).toBe(before); // referentially stable
    view.unmount();
  });

  it("reports an explicit error outside a provider", () => {
    const states: YangSchemaState[] = [];
    const Probe = (): ReactElement => {
      states.push(useYangSchema());
      return createElement("div");
    };
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(createElement(Probe));
    });
    expect(states[states.length - 1]).toEqual({
      status: "error",
      error: "useYangSchema requires a <YangProvider> ancestor",
    });
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("re-exposes a changed schema prop from the effect", () => {
    const view = mount(provider({ schema: FAKE_SCHEMA }));
    view.rerender(provider({ schema: OTHER_SCHEMA }));
    expect(view.states[view.states.length - 1]).toEqual({
      status: "ready",
      schema: OTHER_SCHEMA,
    });
    view.unmount();
  });

  it("keeps the ready state when a re-run compile resolves to the same schema", async () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const states: YangSchemaState[] = [];
    const Probe = (): ReactElement => {
      states.push(useYangSchema());
      return createElement("div");
    };
    const cached = Promise.resolve(FAKE_SCHEMA);
    let factory = () => cached;
    const render = (): void => {
      act(() => {
        root.render(
          createElement(
            YangProvider,
            { compile: factory },
            createElement(Probe),
          ),
        );
      });
    };
    render();
    await settle();
    const before = states[states.length - 1];
    factory = () => cached; // identity change, same resolution
    render();
    await settle();
    expect(states[states.length - 1]).toBe(before); // referentially stable
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it("drops a stale rejection after unmount without an unhandled error", async () => {
    let rejectCompile: (error: Error) => void = () => {};
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const compile = () =>
      new Promise<CompiledYangSchema>((_resolve, reject) => {
        rejectCompile = reject;
      });
    act(() => {
      root.render(
        createElement(YangProvider, { compile }, createElement("div")),
      );
    });
    act(() => {
      root.unmount();
    });
    rejectCompile(new Error("late failure")); // must not setState or throw
    await settle();
    container.remove();
  });

  it("renders without children", () => {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    act(() => {
      root.render(createElement(YangProvider, { schema: FAKE_SCHEMA }));
    });
    expect(container.innerHTML).toBe("");
    act(() => {
      root.unmount();
    });
    container.remove();
  });
});
