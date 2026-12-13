// @vitest-environment jsdom
/**
 * 10.4.7 — useYangRestconfSchema: one call for the §9 pipeline — root
 * discovery (10.2.2), library-flavour detection (10.2.3), the loader, features
 * and deviations (10.2.1), compile and findSchemaLibraryMismatches. Semantic
 * option sets ride serialized keys so a fresh literal cannot recompile on
 * every render; stale runs are dropped; host factories are identities.
 */
import { describe, expect, it } from "vitest";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { createElement, StrictMode, type ReactElement } from "react";
import { DOMParser } from "@xmldom/xmldom";
import { useYangRestconfSchema } from "../src/react/index.js";
import type {
  YangRestconfSchemaState,
  UseYangRestconfSchemaOptions,
} from "../src/react/index.js";

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;

const GATED = `module gated {
  yang-version 1.1;
  namespace "urn:gated"; prefix g;
  revision 2020-01-01;
  feature advanced;
  container conf {
    leaf mode {
      type enumeration {
        enum manual;
        enum turbo { if-feature advanced; }
      }
    }
  }
}`;

const GRILL = `module grill {
  yang-version 1.1;
  namespace "urn:grill"; prefix gr;
  revision 2020-01-01;
  container grill {
    leaf heat { type uint8; }
  }
}`;

const XRD = `<?xml version="1.0" encoding="UTF-8"?>
<XRD xmlns="http://xri.net/xrd/1">
  <Link rel="restconf" href="/custom-restconf"/>
</XRD>`;

const XRD_DUPLICATE = `<?xml version="1.0" encoding="UTF-8"?>
<XRD xmlns="http://xri.net/xrd/1">
  <Link rel="restconf" href="/one"/>
  <Link rel="restconf" href="/two"/>
</XRD>`;

const LIBRARY = {
  "ietf-yang-library:modules-state": {
    module: [
      {
        name: "gated",
        revision: "2020-01-01",
        "conformance-type": "implement",
        location: "https://host/schemas/gated.yang",
        feature: ["advanced"],
        deviation: ["grill"],
      },
      {
        name: "grill",
        revision: "2020-01-01",
        "conformance-type": "implement",
        location: "https://host/schemas/grill.yang",
      },
    ],
  },
};

const YANG_LIBRARY = {
  "ietf-yang-library:yang-library": {
    "module-set": [
      {
        name: "main",
        module: [
          {
            name: "gated",
            revision: "2020-01-01",
            namespace: "urn:gated",
            "conformance-type": "implement",
            location: "https://host/schemas/gated.yang",
            feature: ["advanced"],
            deviation: ["grill"],
          },
          {
            name: "grill",
            revision: "2020-01-01",
            namespace: "urn:grill",
            "conformance-type": "implement",
            location: "https://host/schemas/grill.yang",
          },
        ],
      },
    ],
  },
};

const parseXml = (text: string): Document =>
  new DOMParser().parseFromString(
    text,
    "application/xml",
  ) as unknown as Document;

interface FetchRouter {
  fetchImpl: typeof fetch;
  calls: string[];
}

function router(
  overrides: {
    library?: unknown;
    xrd?: string;
    version?: string;
    spare?: boolean;
  } = {},
): FetchRouter {
  const calls: string[] = [];
  const library = overrides.spare
    ? {
        "ietf-yang-library:modules-state": {
          module: [
            ...LIBRARY["ietf-yang-library:modules-state"].module,
            {
              name: "spare",
              revision: "2020-01-01",
              "conformance-type": "implement",
              location: "https://host/schemas/spare.yang",
            },
          ],
        },
      }
    : (overrides.library ?? LIBRARY);
  const impl = async (url: string | URL): Promise<Response> => {
    const text = String(url);
    calls.push(text);
    if (text.includes(".well-known/host-meta")) {
      return {
        ok: true,
        status: 200,
        text: async () => overrides.xrd ?? XRD,
      } as unknown as Response;
    }
    if (text.includes("yang-library-version")) {
      return {
        ok: true,
        status: 200,
        json: async () => ({
          "ietf-restconf:yang-library-version":
            overrides.version ?? "2020-01-01",
        }),
      } as unknown as Response;
    }
    if (text.includes("modules-state")) {
      return {
        ok: true,
        status: 200,
        json: async () => library,
      } as unknown as Response;
    }
    if (text.includes("yang-library")) {
      return {
        ok: true,
        status: 200,
        json: async () => YANG_LIBRARY,
      } as unknown as Response;
    }
    if (text.includes("schemas/gated.yang")) {
      return {
        ok: true,
        status: 200,
        text: async () => GATED,
      } as unknown as Response;
    }
    if (text.includes("schemas/grill.yang")) {
      return {
        ok: true,
        status: 200,
        text: async () => GRILL,
      } as unknown as Response;
    }
    return {
      ok: false,
      status: 404,
      text: async () => "",
      json: async () => ({}),
    } as unknown as Response;
  };
  return { fetchImpl: impl as unknown as typeof fetch, calls };
}

async function settle(ms = 60): Promise<void> {
  await act(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, ms);
    });
  });
}

interface HookView {
  last: () => YangRestconfSchemaState;
  rerender: (options: UseYangRestconfSchemaOptions) => void;
  unmount: () => void;
}

function mountHook(
  initialOptions: UseYangRestconfSchemaOptions,
  strict = false,
): HookView {
  let options = initialOptions;
  const states: YangRestconfSchemaState[] = [];
  const Probe = (): ReactElement => {
    states.push(useYangRestconfSchema(options));
    return createElement("div");
  };
  const container = document.createElement("div");
  const root = createRoot(container);
  const element = strict
    ? createElement(StrictMode, null, createElement(Probe))
    : createElement(Probe);
  act(() => {
    root.render(element);
  });
  return {
    last: () => states[states.length - 1]!,
    rerender: (next) => {
      options = next;
      act(() => {
        root.render(
          strict
            ? createElement(StrictMode, null, createElement(Probe))
            : createElement(Probe),
        );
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

function leafOf(
  state: YangRestconfSchemaState,
  containerArgument: string,
  leafArgument: string,
) {
  if (state.status !== "ready") {
    return undefined;
  }
  const container = state.schema.roots.find(
    (node) => node.name === containerArgument,
  );
  return container?.children.find((node) => node.name === leafArgument);
}

describe("useYangRestconfSchema (10.4.7)", () => {
  it("discovers the root, compiles with inventory features and deviations, and rides inventory and mismatches", async () => {
    const { fetchImpl, calls } = router();
    const view = mountHook({
      baseUrl: "https://host",
      rootSource: GATED,
      fetchImpl,
      parseXml,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("ready");
    if (state.status !== "ready") {
      return;
    }
    expect(calls.some((call) => call.includes(".well-known/host-meta"))).toBe(
      true,
    );
    expect(
      calls.some((call) =>
        call.includes("/custom-restconf/data/ietf-yang-library:modules-state"),
      ),
    ).toBe(true);
    // Features derived from the inventory: the if-feature enum survives.
    expect(
      leafOf(state, "conf", "mode")?.featureDisabledValues,
    ).toBeUndefined();
    // Deviations ride as roots: grill compiled alongside gated.
    expect(
      state.schema.modules.map((module) => module.argument).sort(),
    ).toEqual(["gated", "grill"]);
    expect(state.inventory.modules.map((entry) => entry.name).sort()).toEqual([
      "gated",
      "grill",
    ]);
    expect(state.mismatches).toEqual([]);
    expect(state.diagnostics).toEqual([]);
    view.unmount();
  });

  it("pins restconfRoot and skips discovery entirely", async () => {
    const { fetchImpl, calls } = router();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/pinned",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("ready");
    expect(calls.some((call) => call.includes(".well-known/host-meta"))).toBe(
      false,
    );
    expect(
      calls.some((call) =>
        call.includes("/pinned/data/ietf-yang-library:modules-state"),
      ),
    ).toBe(true);
    view.unmount();
  });

  it("detects the RFC 8525 flavour via yang-library-version when libraryResource is auto", async () => {
    const { fetchImpl, calls } = router({ version: "2020-01-01" });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("ready");
    expect(calls.some((call) => call.includes("yang-library-version"))).toBe(
      true,
    );
    expect(
      calls.some((call) => call.includes("ietf-yang-library:yang-library")),
    ).toBe(true);
    expect(calls.some((call) => call.includes("modules-state"))).toBe(false);
    view.unmount();
  });

  it("withholds if-feature enum values when the inventory lists no feature", async () => {
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "gated",
            revision: "2020-01-01",
            "conformance-type": "implement",
            location: "https://host/schemas/gated.yang",
          },
        ],
      },
    };
    const { fetchImpl } = router({ library });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("ready");
    expect(leafOf(state, "conf", "mode")?.featureDisabledValues).toEqual([
      "turbo",
    ]);
    view.unmount();
  });

  it("rides only-in-library mismatches for implement modules the schema lacks", async () => {
    const { fetchImpl } = router({ spare: true });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("ready");
    if (state.status !== "ready") {
      return;
    }
    expect(state.mismatches).toEqual([
      { name: "spare", kind: "only-in-library", libraryRevision: "2020-01-01" },
    ]);
    view.unmount();
  });

  it("rides resolution diagnostics without refusing the compile", async () => {
    const ghostSource = `module ghost-import {
      yang-version 1.1;
      namespace "urn:ghost-import"; prefix gi;
      import ghost { prefix gh; }
      container conf { leaf mode { type string; } }
    }`;
    const { fetchImpl } = router();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: ghostSource,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("ready");
    if (state.status !== "ready") {
      return;
    }
    expect(
      state.diagnostics.some(
        (diagnostic) =>
          diagnostic.code === "missing-module" &&
          diagnostic.message.includes("ghost"),
      ),
    ).toBe(true);
    view.unmount();
  });

  it("surfaces duplicate restconf links as an error, never a guess", async () => {
    const { fetchImpl } = router({ xrd: XRD_DUPLICATE });
    const view = mountHook({
      baseUrl: "https://host",
      rootSource: GATED,
      fetchImpl,
      parseXml,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("error");
    if (state.status !== "error") {
      return;
    }
    expect(state.error).toMatch(/restconf links/);
    view.unmount();
  });

  it("refuses when a deviation module is missing from the inventory", async () => {
    const library = {
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "gated",
            revision: "2020-01-01",
            "conformance-type": "implement",
            location: "https://host/schemas/gated.yang",
            deviation: ["ghost"],
          },
        ],
      },
    };
    const { fetchImpl } = router({ library });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("error");
    if (state.status !== "error") {
      return;
    }
    expect(state.error).toMatch(/Deviation module 'ghost'/);
    view.unmount();
  });

  it("surfaces an unparseable root source as an error", async () => {
    const { fetchImpl } = router();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: "module not-yang {",
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
    });
    await settle();

    const state = view.last();
    expect(state.status).toBe("error");
    view.unmount();
  });

  it("does not recompile when fresh option literals carry identical content", async () => {
    const { fetchImpl, calls } = router();
    const initial = {
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      budget: { maxModules: 64 },
    };
    const view = mountHook(initial);
    await settle();
    const librariesBefore = calls.filter((call) =>
      call.includes("modules-state"),
    ).length;
    expect(librariesBefore).toBe(1);
    const first = view.last();

    view.rerender({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      budget: { maxModules: 64 },
    });
    await settle();

    expect(calls.filter((call) => call.includes("modules-state")).length).toBe(
      librariesBefore,
    );
    expect(view.last()).toBe(first);
    view.unmount();
  });

  it("stays loading when the host signal is already aborted, without an unhandled rejection", async () => {
    const { fetchImpl } = router();
    const controller = new AbortController();
    controller.abort();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      signal: controller.signal,
    });
    await settle();

    expect(view.last().status).toBe("loading");
    view.unmount();
  });

  it("is safe under React StrictMode — one live compile, sane result", async () => {
    const { fetchImpl } = router();
    const view = mountHook(
      {
        baseUrl: "https://host",
        restconfRoot: "/restconf",
        rootSource: GATED,
        fetchImpl,
        libraryResource: "ietf-yang-library:modules-state",
      },
      true,
    );
    await settle(80);

    const state = view.last();
    expect(state.status).toBe("ready");
    if (state.status !== "ready") {
      return;
    }
    expect(state.diagnostics).toEqual([]);
    expect(
      state.schema.modules.map((module) => module.argument).sort(),
    ).toEqual(["gated", "grill"]);
    view.unmount();
  });
});

const NO_LOCATION_LIBRARY = {
  "ietf-yang-library:modules-state": {
    module: [
      {
        name: "gated",
        revision: "2020-01-01",
        "conformance-type": "implement",
        feature: ["advanced"],
        deviation: ["grill"],
      },
      {
        name: "grill",
        revision: "2020-01-01",
        "conformance-type": "implement",
      },
    ],
  },
};

describe("useYangRestconfSchema — host factory and abort branches", () => {
  it("loads deviations through a schemaSource callback when no location is advertised", async () => {
    const { fetchImpl, calls } = router({ library: NO_LOCATION_LIBRARY });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      schemaSource: (module) => (module.name === "grill" ? GRILL : undefined),
    });
    await settle();
    const state = view.last();
    expect(state.status).toBe("ready");
    if (state.status !== "ready") {
      return;
    }
    expect(
      state.schema.modules.map((module) => module.argument).sort(),
    ).toEqual(["gated", "grill"]);
    // The callback rode — no advertised-location fetch happened.
    expect(calls.some((call) => call.includes("schemas/grill.yang"))).toBe(
      false,
    );
    view.unmount();
  });

  it("loads deviations through a schemaUrlTemplate when no location is advertised", async () => {
    const { fetchImpl, calls } = router({ library: NO_LOCATION_LIBRARY });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      schemaUrlTemplate: (module) => `https://host/schemas/${module.name}.yang`,
    });
    await settle();
    const state = view.last();
    expect(state.status).toBe("ready");
    expect(calls.some((call) => call.includes("schemas/grill.yang"))).toBe(
      true,
    );
    view.unmount();
  });

  it("opting into getSchema rides the inventory check without enabling the fallback", async () => {
    const { fetchImpl } = router();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      getSchema: true,
    });
    await settle();
    // No ietf-netconf-monitoring row in the inventory → fallback stays off, compile rides.
    expect(view.last().status).toBe("ready");
    view.unmount();
  });

  it("discovers with the host's own fetch and DOMParser when neither is injected", async () => {
    const original = globalThis.fetch;
    const xrd = `<?xml version="1.0" encoding="UTF-8"?>
<XRD xmlns="http://xri.net/xrd/1"><Link rel="restconf" href="/discovered-restconf"/></XRD>`;
    globalThis.fetch = (async (url: string | URL): Promise<Response> => {
      const text = String(url);
      if (text.includes(".well-known/host-meta")) {
        return {
          ok: true,
          status: 200,
          text: async () => xrd,
        } as unknown as Response;
      }
      if (text.includes("modules-state")) {
        return {
          ok: true,
          status: 200,
          json: async () => LIBRARY,
        } as unknown as Response;
      }
      if (text.includes("schemas/gated.yang")) {
        return {
          ok: true,
          status: 200,
          text: async () => GATED,
        } as unknown as Response;
      }
      if (text.includes("schemas/grill.yang")) {
        return {
          ok: true,
          status: 200,
          text: async () => GRILL,
        } as unknown as Response;
      }
      return {
        ok: false,
        status: 404,
        text: async () => "",
        json: async () => ({}),
      } as unknown as Response;
    }) as typeof fetch;
    try {
      const view = mountHook({
        baseUrl: "https://host",
        rootSource: GATED,
        libraryResource: "ietf-yang-library:modules-state",
      });
      await settle();
      const state = view.last();
      expect(state.status).toBe("ready");
      if (state.status !== "ready") {
        return;
      }
      expect(state.inventory.modules.map((entry) => entry.name).sort()).toEqual(
        ["gated", "grill"],
      );
      view.unmount();
    } finally {
      globalThis.fetch = original;
    }
  });

  it("bails after discovery when the host signal is already aborted", async () => {
    // discoverRestconfRoot carries no signal of its own, so discovery still
    // fires; the cooperative bail lands right after it and the inventory is
    // never fetched.
    const original = globalThis.fetch;
    const calls: string[] = [];
    globalThis.fetch = (async (url: string | URL): Promise<Response> => {
      calls.push(String(url));
      return {
        ok: true,
        status: 200,
        text: async () => XRD,
      } as unknown as Response;
    }) as typeof fetch;
    try {
      const controller = new AbortController();
      controller.abort();
      const view = mountHook({
        baseUrl: "https://host",
        rootSource: GATED,
        signal: controller.signal,
        libraryResource: "ietf-yang-library:modules-state",
      });
      await settle();
      expect(view.last().status).toBe("loading");
      expect(calls.some((call) => call.includes(".well-known/host-meta"))).toBe(
        true,
      );
      expect(calls.some((call) => call.includes("modules-state"))).toBe(false);
      view.unmount();
    } finally {
      globalThis.fetch = original;
    }
  });

  it("rides a non-Error deviation failure as its string form", async () => {
    const { fetchImpl } = router({ library: NO_LOCATION_LIBRARY });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      schemaSource: () => {
        throw "plain deviation failure";
      },
    });
    await settle();
    const state = view.last();
    expect(state.status).toBe("error");
    if (state.status !== "error") {
      return;
    }
    expect(state.error).toBe("plain deviation failure");
    view.unmount();
  });
});

describe("useYangRestconfSchema — remaining run arms", () => {
  it("registers a listener for a live host signal and bails once it aborts", async () => {
    const { fetchImpl } = router();
    const controller = new AbortController();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      signal: controller.signal,
    });
    controller.abort();
    await settle();
    expect(view.last().status).toBe("loading");
    view.unmount();
  });

  it("bails when the host signal aborts inside a deviation load", async () => {
    const { fetchImpl } = router({ library: NO_LOCATION_LIBRARY });
    const controller = new AbortController();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      signal: controller.signal,
      schemaSource: (module) => {
        if (module.name === "grill") {
          controller.abort();
          return GRILL;
        }
        return undefined;
      },
    });
    await settle();
    expect(view.last().status).toBe("loading");
    view.unmount();
  });

  it("parses a deviation delivered as a string document", async () => {
    const { fetchImpl } = router({ library: NO_LOCATION_LIBRARY });
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      schemaSource: (module) => (module.name === "grill" ? GRILL : undefined),
    });
    await settle();
    const state = view.last();
    expect(state.status).toBe("ready");
    if (state.status !== "ready") {
      return;
    }
    expect(state.schema.modules.map((module) => module.argument).sort()).toEqual([
      "gated",
      "grill",
    ]);
    view.unmount();
  });

  it("rides a serialized budget through the run", async () => {
    const { fetchImpl } = router();
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      budget: { maxSchemaNodes: 100 },
    });
    await settle();
    expect(view.last().status).toBe("ready");
    view.unmount();
  });

  it("bails when the host signal aborts during the inventory fetch", async () => {
    const controller = new AbortController();
    const fetchImpl = (async (url: string | URL): Promise<Response> => {
      const text = String(url);
      if (text.includes("modules-state")) {
        controller.abort();
        return {
          ok: true,
          status: 200,
          json: async () => LIBRARY,
        } as unknown as Response;
      }
      if (text.includes("schemas/gated.yang")) {
        return {
          ok: true,
          status: 200,
          text: async () => GATED,
        } as unknown as Response;
      }
      if (text.includes("schemas/grill.yang")) {
        return {
          ok: true,
          status: 200,
          text: async () => GRILL,
        } as unknown as Response;
      }
      return {
        ok: false,
        status: 404,
        text: async () => "",
        json: async () => ({}),
      } as unknown as Response;
    }) as typeof fetch;
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      signal: controller.signal,
    });
    await settle();
    expect(view.last().status).toBe("loading");
    view.unmount();
  });

  it("swallows an error thrown after the host signal aborted", async () => {
    const controller = new AbortController();
    const fetchImpl = (async (url: string | URL): Promise<Response> => {
      const text = String(url);
      if (text.includes("modules-state")) {
        controller.abort();
        throw new Error("boom after abort");
      }
      return {
        ok: false,
        status: 404,
        text: async () => "",
        json: async () => ({}),
      } as unknown as Response;
    }) as typeof fetch;
    const view = mountHook({
      baseUrl: "https://host",
      restconfRoot: "/restconf",
      rootSource: GATED,
      fetchImpl,
      libraryResource: "ietf-yang-library:modules-state",
      signal: controller.signal,
    });
    await settle();
    expect(view.last().status).toBe("loading");
    view.unmount();
  });
});
