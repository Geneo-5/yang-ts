import { describe, expect, it } from "vitest";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  createFormModel,
  yangLibraryInventory,
} from "../src/index.js";
import { compileInputsFromInventory } from "../src/restconf/library-loader.js";

async function compile(
  source: string,
  options?: { enabledFeatures?: ReadonlySet<string> },
) {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet, options);
}

describe("inventory feature/deviation reading (10.2.1a)", () => {
  it("reads RFC 8525 feature and deviation (leafref) lists into the entry", () => {
    const inventory = yangLibraryInventory({
      "ietf-yang-library:yang-library": {
        "module-set": [
          {
            name: "main",
            module: [
              {
                name: "oven",
                revision: "2026-01-01",
                namespace: "urn:oven",
                feature: ["self-clean", "turbo"],
                deviation: ["oven-dev"],
              },
            ],
          },
        ],
      },
    });
    expect(inventory.modules[0]?.features).toEqual(["self-clean", "turbo"]);
    expect(inventory.modules[0]?.deviations).toEqual(["oven-dev"]);
  });

  it("reads RFC 7895 deviation rows ({ name, revision }) into bare module names", () => {
    const inventory = yangLibraryInventory({
      "ietf-yang-library:modules-state": {
        module: [
          {
            name: "oven",
            revision: "2026-01-01",
            feature: ["self-clean"],
            deviation: [{ name: "oven-dev", revision: "2026-01-01" }],
          },
        ],
      },
    });
    expect(inventory.modules[0]?.features).toEqual(["self-clean"]);
    expect(inventory.modules[0]?.deviations).toEqual(["oven-dev"]);
  });

  it("leaves feature and deviation absent when the row carries none", () => {
    const inventory = yangLibraryInventory({
      "ietf-yang-library:modules-state": { module: [{ name: "oven" }] },
    });
    expect(inventory.modules[0]?.features).toBeUndefined();
    expect(inventory.modules[0]?.deviations).toBeUndefined();
  });
});

describe("compileInputsFromInventory (10.2.1b)", () => {
  it("flattens implement features to module:feature and lists deviations deduped, import excluded", () => {
    const inputs = compileInputsFromInventory({
      modules: [
        {
          name: "oven",
          features: ["self-clean", "turbo"],
          deviations: ["oven-dev", "shared-dev"],
        },
        {
          name: "grill",
          features: ["self-clean"],
          deviations: ["shared-dev", "grill-dev"],
        },
        {
          name: "types",
          conformance: "import",
          features: ["ignored"],
          deviations: ["ignored-dev"],
        },
      ],
      submodules: [],
    });
    expect([...inputs.enabledFeatures].sort()).toEqual([
      "grill:self-clean",
      "oven:self-clean",
      "oven:turbo",
    ]);
    expect(inputs.deviationModules).toEqual([
      "oven-dev",
      "shared-dev",
      "grill-dev",
    ]);
  });

  it("keeps a self-referencing deviation (the compiler judges it, never a crash)", () => {
    const inputs = compileInputsFromInventory({
      modules: [{ name: "oven", deviations: ["oven"] }],
      submodules: [],
    });
    expect(inputs.deviationModules).toEqual(["oven"]);
  });
});

describe("feature filtering from an inventory (10.2.1c)", () => {
  it("filters nodes and form options the server does not list, granting the rest", async () => {
    const schema = await compile(
      `module dev {
      yang-version 1.1;
      namespace "urn:dev"; prefix d;
      feature alpha;
      feature beta;
      container conf {
        leaf a { type string; if-feature alpha; }
        leaf b { type string; if-feature beta; }
        leaf mode { type enumeration { enum fast; enum slow { if-feature beta; } } }
      }
    }`,
      {
        enabledFeatures: compileInputsFromInventory({
          modules: [{ name: "dev", features: ["alpha"] }],
          submodules: [],
        }).enabledFeatures,
      },
    );

    const conf = schema.roots[0];
    expect(conf?.children.map((node) => node.name)).toEqual(["a", "mode"]);
    const model = createFormModel(schema, { module: "dev" });
    const mode = model.fields.find((field) => field.path === "/conf/mode");
    expect(mode?.options.map((option) => option.value)).toEqual(["fast"]);
  });
});
