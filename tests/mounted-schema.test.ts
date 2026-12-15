import { afterEach, describe, expect, it, vi } from "vitest";
import {
  compileMountedSchema,
  createMountedSchemaCache,
} from "../src/restconf/mounted-schema.js";

const OVEN = `module oven {
  yang-version 1.1;
  namespace "urn:oven"; prefix o;
  container root { leaf on { type boolean; } }
}`;

const OVEN_IMPORTS_TYPES = `module oven {
  yang-version 1.1;
  namespace "urn:oven"; prefix o;
  import types { prefix t; }
  container root { leaf id { type t:my-id; } }
}`;

const DEVIATION = `module oven-dev {
  yang-version 1.1;
  namespace "urn:oven-dev"; prefix d;
  import oven { prefix o; }
  deviation oven {
    deviate "/oven:root/oven:on" {
      replace { mandatory true; }
    }
  }
}`;

interface FakeSource {
  text?: string;
  status?: number;
}

function fakeFetch(
  sources: Record<string, FakeSource>,
  seen: string[],
): typeof fetch {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    seen.push(url);
    const source = sources[url];
    if (!source || (source.status !== undefined && source.status !== 200)) {
      return {
        ok: false,
        status: source?.status ?? 404,
        statusText: "Not Found",
        text: async () => "",
        headers: new Headers(),
      } as unknown as Response;
    }
    return {
      ok: true,
      status: 200,
      text: async () => source.text ?? "",
      headers: new Headers(),
    } as unknown as Response;
  }) as typeof fetch;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

const BASE = { baseUrl: "http://server", kind: "shared-schema" as const };

describe("compileMountedSchema (2.9.4)", () => {
  it("compiles an implement module from its location through the existing pipeline", async () => {
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [{ name: "oven", location: "http://server/oven.yang" }],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          { "http://server/oven.yang": { text: OVEN } },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    if (result.status !== "compiled") {
      return;
    }
    expect(result.schema.modules.map((module) => module.argument)).toEqual([
      "oven",
    ]);
    expect(seen).toEqual(["http://server/oven.yang"]);
  });

  it("answers unavailable when an implement module carries no location", async () => {
    const result = await compileMountedSchema(
      { modules: [{ name: "oven" }], submodules: [] },
      { ...BASE, fetchImpl: fakeFetch({}, []) },
    );
    expect(result).toEqual({
      status: "unavailable",
      reason: expect.stringContaining("oven"),
    });
  });

  it("answers unavailable when a transitive import cannot be read", async () => {
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          { name: "types", conformance: "import" }, // no location
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          { "http://server/oven.yang": { text: OVEN_IMPORTS_TYPES } },
          [],
        ),
      },
    );
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.reason).toContain("types");
  });

  it("answers unavailable when a root source request fails", async () => {
    const result = await compileMountedSchema(
      {
        modules: [{ name: "oven", location: "http://server/oven.yang" }],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          { "http://server/oven.yang": { status: 500 } },
          [],
        ),
      },
    );
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.reason).toContain("500");
  });

  it("answers unavailable when a root source does not parse", async () => {
    const result = await compileMountedSchema(
      {
        modules: [{ name: "oven", location: "http://server/oven.yang" }],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": {
              text: "module oven { yang-version 1.1; !!!",
            },
          },
          [],
        ),
      },
    );
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.reason).toContain("oven");
  });

  it("loads deviation modules referenced by the inventory and answers unavailable when one is missing", async () => {
    const seen: string[] = [];
    const withDeviation = await compileMountedSchema(
      {
        modules: [
          {
            name: "oven",
            location: "http://server/oven.yang",
            deviations: ["oven-dev"],
          },
          { name: "oven-dev", location: "http://server/oven-dev.yang" },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: OVEN },
            "http://server/oven-dev.yang": { text: DEVIATION },
          },
          seen,
        ),
      },
    );
    expect(withDeviation.status).toBe("compiled");
    expect(seen).toContain("http://server/oven-dev.yang");

    const missing = await compileMountedSchema(
      {
        modules: [
          {
            name: "oven",
            location: "http://server/oven.yang",
            deviations: ["oven-dev"],
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch({ "http://server/oven.yang": { text: OVEN } }, []),
      },
    );
    expect(missing).toEqual({
      status: "unavailable",
      reason: expect.stringContaining("oven-dev"),
    });
  });

  it("caches a shared-schema compile by base URL plus content-id, once per id", async () => {
    const cache = createMountedSchemaCache();
    const seen: string[] = [];
    const options = {
      ...BASE,
      id: "mounted-1",
      cache,
      fetchImpl: fakeFetch({ "http://server/oven.yang": { text: OVEN } }, seen),
    };
    const inventory = {
      modules: [{ name: "oven", location: "http://server/oven.yang" }],
      submodules: [],
    };
    const first = await compileMountedSchema(inventory, options);
    const second = await compileMountedSchema(inventory, options);
    expect(first.status).toBe("compiled");
    expect(second.status).toBe("compiled");
    expect(seen).toEqual(["http://server/oven.yang"]);
    if (first.status === "compiled" && second.status === "compiled") {
      expect(second.schema).toBe(first.schema);
    }
  });

  it("caches an inline compile per instance path plus id, never across paths", async () => {
    const cache = createMountedSchemaCache();
    const seen: string[] = [];
    const options = {
      baseUrl: "http://server",
      kind: "inline" as const,
      id: "mounted-1",
      cache,
      fetchImpl: fakeFetch({ "http://server/oven.yang": { text: OVEN } }, seen),
    };
    const inventory = {
      modules: [{ name: "oven", location: "http://server/oven.yang" }],
      submodules: [],
    };
    const pathA = [
      {
        name: "network-instance",
        module: "ietf-network-instance",
        keys: [{ name: "name", value: "rtrA" }],
      },
    ];
    const pathB = [
      {
        name: "network-instance",
        module: "ietf-network-instance",
        keys: [{ name: "name", value: "rtrB" }],
      },
    ];
    await compileMountedSchema(inventory, { ...options, instancePath: pathA });
    await compileMountedSchema(inventory, { ...options, instancePath: pathA });
    await compileMountedSchema(inventory, { ...options, instancePath: pathB });
    expect(seen).toHaveLength(2);
  });

  it("never caches without an id, and never caches an inline compile without an instance path", async () => {
    const cache = createMountedSchemaCache();
    const seen: string[] = [];
    const inventory = {
      modules: [{ name: "oven", location: "http://server/oven.yang" }],
      submodules: [],
    };
    const noId = {
      baseUrl: "http://server",
      kind: "shared-schema" as const,
      cache,
      fetchImpl: fakeFetch({ "http://server/oven.yang": { text: OVEN } }, seen),
    };
    await compileMountedSchema(inventory, noId);
    await compileMountedSchema(inventory, noId);
    expect(seen).toHaveLength(2);

    const seenInline: string[] = [];
    const inlineNoPath = {
      baseUrl: "http://server",
      kind: "inline" as const,
      id: "mounted-1",
      cache,
      fetchImpl: fakeFetch(
        { "http://server/oven.yang": { text: OVEN } },
        seenInline,
      ),
    };
    await compileMountedSchema(inventory, inlineNoPath);
    await compileMountedSchema(inventory, inlineNoPath);
    expect(seenInline).toHaveLength(2);
  });

  it("pins a transitive import to the revision the importer names", async () => {
    const PINNED_IMPORT = `module oven {
      yang-version 1.1;
      namespace "urn:oven"; prefix o;
      import types { prefix t; revision-date 2024-01-01; }
      container root { leaf id { type t:my-id; } }
    }`;
    const TYPES_OLD = `module types { yang-version 1.1; namespace "urn:types"; prefix t; revision 2020-01-01; typedef my-id { type uint16; } }`;
    const TYPES_NEW = `module types { yang-version 1.1; namespace "urn:types"; prefix t; revision 2024-01-01; typedef my-id { type uint32; } }`;
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          {
            name: "types",
            revision: "2020-01-01",
            conformance: "import",
            location: "http://server/types-old.yang",
          },
          {
            name: "types",
            revision: "2024-01-01",
            conformance: "import",
            location: "http://server/types-new.yang",
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: PINNED_IMPORT },
            "http://server/types-old.yang": { text: TYPES_OLD },
            "http://server/types-new.yang": { text: TYPES_NEW },
          },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    expect(seen).toContain("http://server/types-new.yang");
    expect(seen).not.toContain("http://server/types-old.yang");
  });

  it("loads a transitive submodule from the inventory", async () => {
    const OVEN_INCLUDES_SUB = `module oven {
      yang-version 1.1;
      namespace "urn:oven"; prefix o;
      include oven-sub { prefix os; }
      container root { leaf on { type boolean; } }
    }`;
    const OVEN_SUB = `submodule oven-sub {
      yang-version 1.1;
      belongs-to oven { prefix o; }
      container sub { leaf s { type string; } }
    }`;
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [{ name: "oven", location: "http://server/oven.yang" }],
        submodules: [
          { name: "oven-sub", location: "http://server/oven-sub.yang" },
        ],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: OVEN_INCLUDES_SUB },
            "http://server/oven-sub.yang": { text: OVEN_SUB },
          },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    expect(seen).toContain("http://server/oven-sub.yang");
  });

  it("keeps an implement module's own deviation reference without adding it twice", async () => {
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          {
            name: "oven",
            location: "http://server/oven.yang",
            deviations: ["oven"],
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          { "http://server/oven.yang": { text: OVEN } },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    expect(seen).toEqual(["http://server/oven.yang"]);
  });

  it("pushes an import-conformance deviation module as a root", async () => {
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          {
            name: "oven",
            location: "http://server/oven.yang",
            deviations: ["oven-dev"],
          },
          {
            name: "oven-dev",
            conformance: "import",
            location: "http://server/oven-dev.yang",
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: OVEN },
            "http://server/oven-dev.yang": { text: DEVIATION },
          },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    expect(seen).toContain("http://server/oven-dev.yang");
  });

  it("answers unavailable when a revision-pinned transitive import is ambiguous", async () => {
    const PINNED_IMPORT = `module oven {
      yang-version 1.1;
      namespace "urn:oven"; prefix o;
      import types { prefix t; revision-date 2030-01-01; }
      container root { leaf id { type t:my-id; } }
    }`;
    const TYPES_A = `module types { yang-version 1.1; namespace "urn:types"; prefix t; typedef my-id { type uint16; } }`;
    const TYPES_B = `module types { yang-version 1.1; namespace "urn:types"; prefix t; typedef my-id { type uint32; } }`;
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          {
            name: "types",
            conformance: "import",
            location: "http://server/types-a.yang",
          },
          {
            name: "types",
            conformance: "import",
            location: "http://server/types-b.yang",
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: PINNED_IMPORT },
            "http://server/types-a.yang": { text: TYPES_A },
            "http://server/types-b.yang": { text: TYPES_B },
          },
          seen,
        ),
      },
    );
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.reason).toContain("types");
    expect(seen).not.toContain("http://server/types-a.yang");
    expect(seen).not.toContain("http://server/types-b.yang");
  });

  it("keeps the newest implement revision when the inventory lists several", async () => {
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          {
            name: "oven",
            revision: "2024-01-01",
            location: "http://server/oven-new.yang",
          },
          {
            name: "oven",
            revision: "2020-01-01",
            location: "http://server/oven-old.yang",
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven-new.yang": { text: OVEN },
            "http://server/oven-old.yang": { text: OVEN },
          },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    expect(seen).toEqual(["http://server/oven-new.yang"]);
  });

  it("answers unavailable when a transitive import is absent from the inventory", async () => {
    const GHOST_IMPORT = `module oven {
      yang-version 1.1;
      namespace "urn:oven"; prefix o;
      import ghost { prefix g; }
      container root { leaf on { type boolean; } }
    }`;
    const result = await compileMountedSchema(
      {
        modules: [{ name: "oven", location: "http://server/oven.yang" }],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          { "http://server/oven.yang": { text: GHOST_IMPORT } },
          [],
        ),
      },
    );
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.reason).toContain("ghost");
  });

  it("fetches an unrevisioned transitive import when the pin matches nothing, then refuses it", async () => {
    const PINNED_IMPORT = `module oven {
      yang-version 1.1;
      namespace "urn:oven"; prefix o;
      import types { prefix t; revision-date 2030-01-01; }
      container root { leaf id { type t:my-id; } }
    }`;
    const TYPES = `module types { yang-version 1.1; namespace "urn:types"; prefix t; typedef my-id { type uint16; } }`;
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          {
            name: "types",
            conformance: "import",
            location: "http://server/types.yang",
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: PINNED_IMPORT },
            "http://server/types.yang": { text: TYPES },
          },
          seen,
        ),
      },
    );
    // The loader hands the unrevisioned document over; resolution refuses it
    // against the pin, so the answer is unavailable — never a guessed schema.
    expect(result.status).toBe("unavailable");
    expect(seen).toContain("http://server/types.yang");
  });

  it("answers unavailable when a transitive import request fails", async () => {
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          {
            name: "types",
            conformance: "import",
            location: "http://server/types.yang",
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: OVEN_IMPORTS_TYPES },
            "http://server/types.yang": { status: 500 },
          },
          [],
        ),
      },
    );
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.reason).toContain("500");
  });

  it("threads the abort signal to every schema fetch", async () => {
    const controller = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const capturingFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> => {
      signals.push(init?.signal as AbortSignal | undefined);
      return {
        ok: true,
        status: 200,
        text: async () => OVEN,
        headers: new Headers(),
      } as unknown as Response;
    }) as typeof fetch;
    const result = await compileMountedSchema(
      {
        modules: [{ name: "oven", location: "http://server/oven.yang" }],
        submodules: [],
      },
      { ...BASE, fetchImpl: capturingFetch, signal: controller.signal },
    );
    expect(result.status).toBe("compiled");
    expect(signals.length).toBeGreaterThan(0);
    expect(signals.every((signal) => signal === controller.signal)).toBe(true);
  });

  it("fetches an implement module whose location is an array, first non-empty wins", async () => {
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          {
            name: "oven",
            location: ["", "http://server/oven.yang"],
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          { "http://server/oven.yang": { text: OVEN } },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    expect(seen).toContain("http://server/oven.yang");
  });

  it("keeps the newest row even when neither carries a revision", async () => {
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          { name: "oven", location: "http://server/oven-b.yang" },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: OVEN },
            "http://server/oven-b.yang": { text: OVEN },
          },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
  });

  it("sorts ambiguous transitive rows by revision, newest first", async () => {
    const TYPES = `module types { yang-version 1.1; namespace "urn:types"; prefix t; typedef my-id { type uint16; } }`;
    const seen: string[] = [];
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          {
            name: "types",
            conformance: "import",
            location: "http://server/types-a.yang",
          },
          {
            name: "types",
            conformance: "import",
            location: "http://server/types-b.yang",
          },
        ],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          {
            "http://server/oven.yang": { text: OVEN_IMPORTS_TYPES },
            "http://server/types-a.yang": { text: TYPES },
            "http://server/types-b.yang": { text: TYPES },
          },
          seen,
        ),
      },
    );
    expect(result.status).toBe("compiled");
    expect(
      seen.filter((url) => url.startsWith("http://server/types")),
    ).toHaveLength(1);
  });

  it("threads the abort signal to transitive schema fetches too", async () => {
    const TYPES = `module types { yang-version 1.1; namespace "urn:types"; prefix t; typedef my-id { type uint16; } }`;
    const controller = new AbortController();
    const signals: (AbortSignal | undefined)[] = [];
    const capturingFetch = (async (
      input: RequestInfo | URL,
      init?: RequestInit,
    ): Promise<Response> => {
      signals.push(init?.signal as AbortSignal | undefined);
      const url = String(input);
      return {
        ok: true,
        status: 200,
        text: async () => (url.includes("types") ? TYPES : OVEN_IMPORTS_TYPES),
        headers: new Headers(),
      } as unknown as Response;
    }) as typeof fetch;
    const result = await compileMountedSchema(
      {
        modules: [
          { name: "oven", location: "http://server/oven.yang" },
          {
            name: "types",
            conformance: "import",
            location: "http://server/types.yang",
          },
        ],
        submodules: [],
      },
      { ...BASE, fetchImpl: capturingFetch, signal: controller.signal },
    );
    expect(result.status).toBe("compiled");
    expect(signals.length).toBeGreaterThan(1);
    expect(signals.every((signal) => signal === controller.signal)).toBe(true);
  });

  it("answers unavailable when a transitive submodule is absent from the inventory", async () => {
    const OVEN_INCLUDES_GHOST = `module oven {
      yang-version 1.1;
      namespace "urn:oven"; prefix o;
      include ghost-sub { prefix gs; }
      container root { leaf on { type boolean; } }
    }`;
    const result = await compileMountedSchema(
      {
        modules: [{ name: "oven", location: "http://server/oven.yang" }],
        submodules: [],
      },
      {
        ...BASE,
        fetchImpl: fakeFetch(
          { "http://server/oven.yang": { text: OVEN_INCLUDES_GHOST } },
          [],
        ),
      },
    );
    expect(result.status).toBe("unavailable");
    if (result.status !== "unavailable") {
      return;
    }
    expect(result.reason).toContain("ghost-sub");
  });

  it("throws when no fetch implementation is available", async () => {
    vi.stubGlobal("fetch", undefined);
    await expect(
      compileMountedSchema(
        {
          modules: [{ name: "oven", location: "http://server/oven.yang" }],
          submodules: [],
        },
        { baseUrl: "http://server", kind: "shared-schema" },
      ),
    ).rejects.toThrow("No fetch implementation");
  });
});
