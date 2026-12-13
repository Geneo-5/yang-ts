// @vitest-environment jsdom
/**
 * 10.5.4 — useYangLocation: reads and writes the data-resource path in the
 * hash (default) or the search string under the namespaced `yang-path` key,
 * through window.location and popstate/hashchange — no useSearchParams, no
 * router, no Suspense boundary. State = the remainder after <root>/data/,
 * module-qualified first segment, percent-encoded keys (10.1.4 contract).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { createElement, type ReactElement } from "react";
import {
  compileYangModules,
  nodeToRestconfDataPath,
  parseRestconfDataPath,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import type { YangPathSegment } from "../src/index.js";
import { useYangLocation } from "../src/react/index.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const ROUND = `module round { yang-version 1.1; namespace "urn:round"; prefix r;
  container site {
    list device { key name slot; leaf name { type string; } leaf slot { type uint32; }
      leaf serial { type string; }
      leaf-list tags { type string; }
    }
    leaf-list notes { type string; }
  }
}`;

async function compileRound(): Promise<CompiledYangSchema> {
  return compileYangModules(
    await resolveModuleSet([parseYang(ROUND)], {
      async loadModule() {
        return undefined;
      },
    }),
  );
}

const CORPUS: readonly YangPathSegment[][] = [
  [
    { module: "round", name: "site" },
    {
      module: "round",
      name: "device",
      keys: [
        { name: "name", value: "a/b" },
        { name: "slot", value: 7 },
      ],
    },
  ],
  [
    { module: "round", name: "site" },
    {
      module: "round",
      name: "device",
      keys: [
        { name: "name", value: "x,y" },
        { name: "slot", value: 1 },
      ],
    },
  ],
  [
    { module: "round", name: "site" },
    {
      module: "round",
      name: "device",
      keys: [
        { name: "name", value: "100%" },
        { name: "slot", value: 2 },
      ],
    },
  ],
  [
    { module: "round", name: "site" },
    {
      module: "round",
      name: "device",
      keys: [
        { name: "name", value: "it's" },
        { name: "slot", value: 3 },
      ],
    },
  ],
  [
    { module: "round", name: "site" },
    {
      module: "round",
      name: "device",
      keys: [
        { name: "name", value: 'say "hi"' },
        { name: "slot", value: 4 },
      ],
    },
  ],
  [
    { module: "round", name: "site" },
    { module: "round", name: "notes", leafListValue: "a/b,c%" },
  ],
];

/** State = the remainder after <root>/data/ — origin and root live in the runtime config. */
function stateOf(segments: readonly YangPathSegment[]): string {
  return nodeToRestconfDataPath(segments).replace(/^\/restconf\/data\//, "");
}

interface ProbeProps {
  mode?: "hash" | "search" | undefined;
  onState?: (state: ReturnType<typeof useYangLocation>) => void;
}

function Probe(props: ProbeProps): ReactElement {
  const state = useYangLocation(
    props.mode === undefined ? undefined : { mode: props.mode },
  );
  props.onState?.(state);
  return createElement("output", null, state.path ?? "");
}

let container: HTMLDivElement;
let root: Root;
let latest: ReturnType<typeof useYangLocation> | undefined;

function mount(mode?: "hash" | "search") {
  latest = undefined;
  act(() => {
    root.render(
      createElement(Probe, {
        mode,
        onState: (s) => {
          latest = s;
        },
      }),
    );
  });
}

beforeEach(() => {
  window.history.pushState(null, "", "/");
  container = document.createElement("div");
  document.body.appendChild(container);
  root = createRoot(container);
});

afterEach(() => {
  act(() => root.unmount());
  container.remove();
  window.history.pushState(null, "", "/");
});

describe("useYangLocation (roadmap 10.5.4)", () => {
  it("mounts with an empty fragment and writes the state into the hash by default", () => {
    mount();
    expect(latest?.path).toBeNull();
    act(() => latest!.setPath("round:site/device=a%2Fb,7"));
    expect(window.location.hash).toBe("#round:site/device=a%2Fb,7");
    expect(latest?.path).toBe("round:site/device=a%2Fb,7");
  });

  it("clears the fragment when the state is set to null", () => {
    mount();
    act(() => latest!.setPath("round:site"));
    act(() => latest!.setPath(null));
    expect(window.location.hash).toBe("");
    expect(latest?.path).toBeNull();
  });

  it("re-reads on hashchange and popstate (external navigation)", () => {
    mount();
    act(() => {
      window.history.pushState(null, "", "/#round:site/device=ext,1");
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
    expect(latest?.path).toBe("round:site/device=ext,1");
    act(() => {
      window.history.pushState(null, "", "/#round:site/device=pop,2");
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(latest?.path).toBe("round:site/device=pop,2");
  });

  it("round-trips the 10.1.4 corpus through the hash in both read and write", async () => {
    const schema = await compileRound();
    mount();
    for (const segments of CORPUS) {
      const state = stateOf(segments);
      act(() => latest!.setPath(state));
      expect(latest?.path).toBe(state);
      expect(
        parseRestconfDataPath(`/restconf/data/${latest!.path}`, schema),
      ).toEqual(segments);
    }
  });

  it("search mode: state travels under the namespaced yang-path key, preserving unrelated params", () => {
    window.history.pushState(null, "", "/?theme=dark");
    mount("search");
    expect(latest?.path).toBeNull();
    act(() => latest!.setPath("round:site/device=a%2Fb,7"));
    const params = new URLSearchParams(window.location.search);
    expect(params.get("yang-path")).toBe("round:site/device=a%2Fb,7");
    expect(params.get("theme")).toBe("dark");
    act(() => latest!.setPath(null));
    const after = new URLSearchParams(window.location.search);
    expect(after.get("yang-path")).toBeNull();
    expect(after.get("theme")).toBe("dark");
  });

  it("search mode: re-reads on popstate and round-trips the corpus", async () => {
    const schema = await compileRound();
    mount("search");
    for (const segments of CORPUS) {
      const state = stateOf(segments);
      act(() => latest!.setPath(state));
      expect(
        parseRestconfDataPath(`/restconf/data/${latest!.path}`, schema),
      ).toEqual(segments);
    }
    act(() => {
      window.history.pushState(
        null,
        "",
        "/?yang-path=round%3Asite%2Fdevice%3Dext%2C9&theme=light",
      );
      window.dispatchEvent(new PopStateEvent("popstate"));
    });
    expect(latest?.path).toBe("round:site/device=ext,9");
  });

  it("search mode: clearing the only parameter drops the query string entirely", () => {
    mount("search");
    act(() => latest!.setPath("round:site"));
    expect(window.location.search).toContain("yang-path=");
    act(() => latest!.setPath(null));
    expect(window.location.search).toBe("");
    expect(latest?.path).toBeNull();
  });

  it("setPath is a no-op without a window (SSR)", () => {
    mount();
    vi.stubGlobal("window", undefined);
    try {
      act(() => latest!.setPath("round:site"));
    } finally {
      vi.unstubAllGlobals();
    }
    expect(latest?.path).toBeNull();
    expect(window.location.hash).toBe("");
  });
});
