import { describe, expect, it } from "vitest";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
} from "../src/index.js";
import {
  findSchemaLibraryMismatches,
  yangLibraryInventory,
} from "../src/internal.js";

async function compile(texts: string[]) {
  const set = await resolveModuleSet(
    texts.map((source) => parseYang(source)),
    {
      async loadModule() {
        return undefined;
      },
    },
  );
  const schema = compileYangModules(set);
  expect(schema.diagnostics).toEqual([]);
  return schema;
}

const R1 = `module storage { yang-version 1.1;
  namespace "urn:storage"; prefix s;
  revision 2026-03-01;
  container disks { leaf count { type uint8; } }
}`;

const R2 = `module storage { yang-version 1.1;
  namespace "urn:storage"; prefix s;
  revision 2026-06-01;
  container disks { leaf count { type uint8; } }
}`;

const LIB_PAYLOAD = (rows: unknown) => ({
  "ietf-yang-library:yang-library": {
    "module-set": [{ name: "device", module: rows }],
  },
});

describe("precompiled schema ↔ device YANG Library revision check", () => {
  it("accepts a matching inventory silently", async () => {
    const schema = await compile([R1]);
    const inventory = yangLibraryInventory(
      LIB_PAYLOAD([
        {
          name: "storage",
          revision: "2026-03-01",
          namespace: "urn:storage",
          "conformance-type": "implement",
        },
      ]),
    );
    expect(findSchemaLibraryMismatches(schema, inventory)).toEqual([]);
  });

  it("reports a revision drift naming both sides", async () => {
    const schema = await compile([R1]);
    const inventory = yangLibraryInventory(
      LIB_PAYLOAD([
        {
          name: "storage",
          revision: "2026-06-01",
          namespace: "urn:storage",
          "conformance-type": "implement",
        },
      ]),
    );
    expect(findSchemaLibraryMismatches(schema, inventory)).toEqual([
      {
        name: "storage",
        kind: "different-revision",
        schemaRevision: "2026-03-01",
        libraryRevision: "2026-06-01",
      },
    ]);
  });

  it("reports modules the device no longer serves", async () => {
    const schema = await compile([
      R1,
      R2.replace("storage", "x-cache")
        .replace("urn:storage", "urn:x-cache")
        .replace("2026-06-01", "2026-02-01"),
    ]);
    const inventory = yangLibraryInventory(
      LIB_PAYLOAD([
        {
          name: "storage",
          revision: "2026-03-01",
          namespace: "urn:storage",
          "conformance-type": "implement",
        },
        // x-cache vanished from the device library.
      ]),
    );
    const mismatches = findSchemaLibraryMismatches(schema, inventory);
    expect(mismatches).toEqual([
      {
        name: "x-cache",
        kind: "only-in-schema",
        schemaRevision: "2026-02-01",
        libraryRevision: undefined,
      },
    ]);
  });

  it("reports implemented modules missing from the precompiled bundle", async () => {
    const schema = await compile([R1]);
    const inventory = yangLibraryInventory(
      LIB_PAYLOAD([
        {
          name: "storage",
          revision: "2026-03-01",
          namespace: "urn:storage",
          "conformance-type": "implement",
        },
        {
          name: "extra",
          revision: "2025-12-10",
          namespace: "urn:extra",
          "conformance-type": "implement",
        },
        {
          name: "ietf-inet-types",
          revision: "2013-07-15",
          namespace: "urn:ietf:params:xml:ns:yang:ietf-inet-types",
          "conformance-type": "import",
        },
      ]),
    );
    // `ietf-inet-types` is import-only on the device: not an actionable
    // mismatch — the precompiled bundle already decided what it needs.
    expect(findSchemaLibraryMismatches(schema, inventory)).toEqual([
      {
        name: "extra",
        kind: "only-in-library",
        schemaRevision: undefined,
        libraryRevision: "2025-12-10",
      },
    ]);
  });

  it("checks submodules too", async () => {
    const set = await resolveModuleSet([parseYang(R1)], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule() {
        return undefined;
      },
    });
    const schema2 = compileYangModules(set);
    expect(schema2.diagnostics).toEqual([]);
    const inventory = yangLibraryInventory({
      "ietf-yang-library:yang-library": {
        "module-set": [
          {
            name: "device",
            module: [
              {
                name: "storage",
                revision: "2026-03-01",
                namespace: "urn:storage",
                "conformance-type": "implement",
              },
            ],
          },
        ],
      },
    });
    // No submodules compiled, none in the library inventory.
    expect(findSchemaLibraryMismatches(schema2, inventory)).toEqual([]);
    // A drifted submodule is reported with both revisions.
    const withSubmodule = {
      modules: [
        {
          name: "storage",
          revision: "2026-03-01",
          namespace: "urn:storage",
          "conformance-type": "implement",
        },
      ],
      submodules: [{ name: "storage-types", revision: "2026-04-01" }],
    };
    const mismatched = findSchemaLibraryMismatches(schema2, withSubmodule);
    expect(mismatched).toEqual([
      {
        name: "storage-types",
        kind: "only-in-library",
        schemaRevision: undefined,
        libraryRevision: "2026-04-01",
      },
    ]);
  });
});

describe("compiled submodules and revision-less modules (gap arms)", () => {
  it("sorts multiple mismatches by name", async () => {
    const schema = await compile([
      `module alpha { yang-version 1.1; namespace "urn:alpha"; prefix a; revision 2026-01-01; container c { leaf id { type string; } } }`,
      `module beta { yang-version 1.1; namespace "urn:beta"; prefix b; revision 2026-02-01; container c { leaf id { type string; } } }`,
    ]);
    const inventory = yangLibraryInventory(LIB_PAYLOAD([]));
    const mismatches = findSchemaLibraryMismatches(schema, inventory);
    expect(mismatches.map((entry) => entry.name)).toEqual(["alpha", "beta"]);
    expect(mismatches.every((entry) => entry.kind === "only-in-schema")).toBe(
      true,
    );
  });

  it("reports a compiled module the bundle carries without a revision, present in the library with one", async () => {
    const schema = await compile([
      `module bare { yang-version 1.1; namespace "urn:bare"; prefix b; container offered { leaf id { type string; } } }`,
    ]);
    const inventory = yangLibraryInventory(
      LIB_PAYLOAD([
        {
          name: "bare",
          revision: "2026-01-15",
          namespace: "urn:bare",
          "conformance-type": "implement",
        },
      ]),
    );
    // `bare` is compiled (so the inventory loop skips it) but carries no
    // revision of its own: the compare arm reports it as only-in-library.
    expect(findSchemaLibraryMismatches(schema, inventory)).toEqual([
      {
        name: "bare",
        kind: "only-in-library",
        schemaRevision: undefined,
        libraryRevision: "2026-01-15",
      },
    ]);
  });

  it("compares compiled submodules against the library too", async () => {
    const root = parseYang(
      `module owner { yang-version 1.1; namespace "urn:owner"; prefix o; include parts; container offered { leaf id { type string; } } }`,
    );
    const set = await resolveModuleSet([root], {
      async loadModule() {
        return undefined;
      },
      async loadSubmodule() {
        return `submodule parts { yang-version 1.1; belongs-to owner { prefix o; } revision 2026-05-01; leaf helper { type string; } }`;
      },
    });
    const schema = compileYangModules(set);
    expect(schema.diagnostics).toEqual([]);
    expect(schema.submodules.map((submodule) => submodule.argument)).toEqual([
      "parts",
    ]);

    const matching = {
      modules: [
        {
          name: "owner",
          namespace: "urn:owner",
          conformance: "implement" as const,
        },
      ],
      submodules: [
        {
          name: "parts",
          revision: "2026-05-01",
          namespace: "urn:owner",
          conformance: "implement" as const,
        },
      ],
    };
    // Owner carries no revision on either side (silent); parts matches (silent).
    expect(findSchemaLibraryMismatches(schema, matching)).toEqual([]);

    const drifted = {
      ...matching,
      submodules: [
        {
          name: "parts",
          revision: "2026-09-01",
          namespace: "urn:owner",
          conformance: "implement" as const,
        },
      ],
    };
    expect(findSchemaLibraryMismatches(schema, drifted)).toEqual([
      {
        name: "parts",
        kind: "different-revision",
        schemaRevision: "2026-05-01",
        libraryRevision: "2026-09-01",
      },
    ]);

    // An import-only submodule the bundle does not carry is not actionable.
    const withImport = {
      ...matching,
      submodules: [
        {
          name: "parts",
          revision: "2026-05-01",
          namespace: "urn:owner",
          conformance: "implement" as const,
        },
        {
          name: "borrowed",
          revision: "2026-02-01",
          namespace: "urn:borrowed",
          conformance: "import" as const,
        },
      ],
    };
    expect(findSchemaLibraryMismatches(schema, withImport)).toEqual([]);
  });
});
