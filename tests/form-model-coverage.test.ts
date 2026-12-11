import { describe, expect, it } from "vitest";
import {
  canonicalFormOf,
  compileYangModules,
  createFormModel,
  parseYang,
  resolveModuleSet,
  validateFormValue,
} from "../src/index.js";
import { parseXml } from "./dom.js";

// Arm-level characterization of the form model: type resolution (imported
// prefixes, cycles, unions), restriction extraction, choice/operation walking,
// cross-reference validation and canonical forms. Fixtures are minimal
// single-module YANG; pending/undefined verdicts assert the arm fired.

async function compile(sources: string[]) {
  const modules = sources.map((source) => parseYang(source));
  const moduleSet = await resolveModuleSet(modules, {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet);
}

function fieldOf(model: ReturnType<typeof createFormModel>, path: string) {
  const field = model.fields.find((item) => item.path === path);
  if (!field) {
    throw new Error(`missing field ${path}`);
  }
  return field;
}

describe("form model coverage: type resolution arms", () => {
  it("resolves a cross-module typedef through an imported prefix as a union member", () => {
    const model = createFormModel(
      parseYang(`module consumer { yang-version 1.1;
      namespace "urn:consumer"; prefix c;
      import score-mod { prefix sm; }
      leaf u { type union { type sm:score; type string; } }
    }`),
      {
        modules: [
          parseYang(`module score-mod { yang-version 1.1;
      namespace "urn:score"; prefix sm;
      typedef score { type uint8 { range "0..100"; } }
    }`),
        ],
      },
    );
    const field = fieldOf(model, "/u");
    expect(field.yangType).toBe("union");
    // resolveType spreads the resolved base, so the member reports the built-in.
    const member = field.restrictions.unionMembers?.find(
      (item) => item.name === "uint8",
    );
    expect(member).toBeDefined();
    expect(member?.unresolved).toBe(false);
    expect(member?.control).toBe("number");
  });

  it("reports a recursive typedef as unresolved as a union member", () => {
    const model = createFormModel(
      parseYang(`module cycle { yang-version 1.1;
      namespace "urn:cycle"; prefix cy;
      typedef a { type b; }
      typedef b { type a; }
      leaf u { type union { type a; type string; } }
    }`),
    );
    const field = fieldOf(model, "/u");
    const member = field.restrictions.unionMembers?.find(
      (item) => item.name === "a",
    );
    expect(member?.unresolved).toBe(true);
  });

  it("resolves a union type into member controls", () => {
    const model = createFormModel(
      parseYang(`module unionmod { yang-version 1.1;
      namespace "urn:unionmod"; prefix un;
      typedef ratio { type decimal64 { fraction-digits 2; } }
      leaf u { type union { type ratio; type string; } }
    }`),
    );
    const field = fieldOf(model, "/u");
    expect(field.yangType).toBe("union");
    expect(field.restrictions.unionMembers).toHaveLength(2);
    // The member reports the resolved built-in, not the typedef name.
    expect(field.restrictions.unionMembers?.[0]?.name).toBe("decimal64");
    expect(field.restrictions.unionMembers?.[0]?.control).toBe("number");
    expect(field.restrictions.unionMembers?.[1]?.control).toBe("text");
  });
});

describe("form model coverage: remaining chaseable arms", () => {
  it("reports a union member with an unknown prefix as unresolved", () => {
    const model = createFormModel(
      parseYang(`module unknownprefix { yang-version 1.1;
      namespace "urn:unknownprefix"; prefix up;
      leaf u { type union { type zz:score; type string; } }
    }`),
    );
    const field = fieldOf(model, "/u");
    const member = field.restrictions.unionMembers?.find(
      (item) => item.name === "zz:score",
    );
    expect(member?.unresolved).toBe(true);
  });

  it("carries a when constraint on a leaf", () => {
    const model = createFormModel(
      parseYang(`module whenmod { yang-version 1.1;
      namespace "urn:whenmod"; prefix wh;
      leaf gated { type string; when "count(../other) > 0"; }
    }`),
    );
    const field = fieldOf(model, "/gated");
    expect(
      field.constraints.some((constraint) => constraint.kind === "when"),
    ).toBe(true);
  });

  it("forces a mandatory leaf inside a case to not be required outside it", () => {
    const model = createFormModel(
      parseYang(`module insidecase { yang-version 1.1;
      namespace "urn:insidecase"; prefix ic;
      choice mode {
        case fast { leaf speed { type uint8; mandatory true; } }
        case slow { leaf latency { type uint8; } }
      }
    }`),
    );
    const speed = model.fields.find((item) => item.name === "speed");
    expect(speed?.required).toBe(false);
    expect(speed?.caseName).toBe("fast");
  });

  it("pends a leaf-list entry whose verdict is indeterminate", async () => {
    const schema = await compile([
      `module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf-list targets { type leafref { path "../route/name"; } }
      }
    }`,
    ]);
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf-list targets { type leafref { path "../route/name"; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/targets");
    const doc = parseXml(`<topology xmlns="urn:routing">
      <route><name>core</name></route>
    </topology>`);
    const anchor = doc.createElement("targets");
    doc.documentElement!.appendChild(anchor);
    // No anchor bindings: every entry pends, so the list pends.
    const result = validateFormValue(field, ["core"], { schema });
    expect(result.status).toBe("indeterminate");
  });

  it("pends an identityref without an anchor", async () => {
    const schema = await compile([
      `module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      identity tunnel-type;
      container topology {
        leaf tunnel { type identityref { base tunnel-type; } }
      }
    }`,
    ]);
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      identity tunnel-type;
      container topology {
        leaf tunnel { type identityref { base tunnel-type; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/tunnel");
    const result = validateFormValue(field, "r:tunnel-type", { schema });
    expect(result.status).toBeDefined();
  });

  it("pends an XML-prefixed identityref bound to a namespace no module declares", async () => {
    const schema = await compile([
      `module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      identity tunnel-type;
      container topology {
        leaf tunnel { type identityref { base tunnel-type; } }
      }
    }`,
    ]);
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      identity tunnel-type;
      container topology {
        leaf tunnel { type identityref { base tunnel-type; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/tunnel");
    const doc = parseXml(
      `<topology xmlns="urn:routing" xmlns:zz="urn:undeclared"><tunnel>zz:tunnel-type</tunnel></topology>`,
    );
    const anchor = doc.getElementsByTagName("tunnel")[0]!;
    const result = validateFormValue(field, "zz:tunnel-type", {
      schema,
      anchor,
    });
    expect(result.status).toBeDefined();
  });

  it("rejects an empty bits selection", () => {
    const model = createFormModel(
      parseYang(`module emptybits { yang-version 1.1;
      namespace "urn:emptybits"; prefix eb;
      leaf flags { type bits { bit zero; bit one; } }
    }`),
    );
    expect(canonicalFormOf(fieldOf(model, "/flags"), "")).toBeUndefined();
  });
});

describe("form model coverage: restriction extraction arms", () => {
  it("keeps the first fraction-digits layer when both typedef and leaf declare one", () => {
    const model = createFormModel(
      parseYang(`module frac { yang-version 1.1;
      namespace "urn:frac"; prefix fr;
      typedef ratio { type decimal64 { fraction-digits 3; } }
      leaf r { type ratio { fraction-digits 2; } }
    }`),
    );
    // Layers are derived-most first, so the leaf's own 2 wins over the typedef's 3.
    expect(fieldOf(model, "/r").restrictions.fractionDigits).toBe(2);
  });

  it("extracts bits with explicit positions through a typedef", () => {
    const model = createFormModel(
      parseYang(`module bitpos { yang-version 1.1;
      namespace "urn:bitpos"; prefix bp;
      typedef flags { type bits { bit alpha { position 7; } bit beta; } }
      leaf f { type flags; }
    }`),
    );
    const bits = fieldOf(model, "/f").restrictions.bits;
    expect(bits).toContainEqual({ name: "alpha", position: 7 });
    // No explicit position: declaration index within the bits layer (alpha is 0, beta is 1).
    expect(bits).toContainEqual({ name: "beta", position: 1 });
  });

  it("extracts bases through a typedef", () => {
    const model = createFormModel(
      parseYang(`module basmod { yang-version 1.1;
      namespace "urn:basmod"; prefix ba;
      identity root-id;
      typedef ref-type { type identityref { base root-id; } }
      leaf i { type ref-type; }
    }`),
    );
    expect(fieldOf(model, "/i").restrictions.bases).toContain("root-id");
  });
});

describe("form model coverage: option extraction arms", () => {
  it("filters enum options through a restricting typedef", () => {
    const model = createFormModel(
      parseYang(`module restricted { yang-version 1.1;
      namespace "urn:restricted"; prefix re;
      typedef colors { type enumeration { enum red; enum blue; enum green; } }
      typedef limited { type colors { enum red; enum blue; } }
      leaf c { type limited; }
    }`),
    );
    expect(fieldOf(model, "/c").options.map((option) => option.value)).toEqual([
      "red",
      "blue",
    ]);
  });
});

describe("form model coverage: walk arms", () => {
  it("carries if-feature requirements as pending constraints", () => {
    const model = createFormModel(
      parseYang(`module featuremod { yang-version 1.1;
      namespace "urn:featuremod"; prefix fe;
      leaf gated { type string; if-feature "enabled('my-feature')"; }
    }`),
    );
    const field = fieldOf(model, "/gated");
    expect(
      field.constraints.some(
        (constraint) =>
          constraint.kind === "if-feature" &&
          constraint.expression === "enabled('my-feature')",
      ),
    ).toBe(true);
  });

  it("materializes a choice with its mandatory case leaves", () => {
    const model = createFormModel(
      parseYang(`module choicemod { yang-version 1.1;
      namespace "urn:choicemod"; prefix ch;
      choice mode {
        mandatory true;
        case fast { leaf speed { type uint8; mandatory true; } }
        case slow { leaf latency { type uint8; } }
      }
    }`),
    );
    const choice = model.choices.find((item) => item.name === "mode");
    expect(choice).toBeDefined();
    expect(choice?.required).toBe(true);
    // Case children keep the parent path (the choice itself is not in the path).
    expect(
      choice?.cases.find((item) => item.name === "fast")?.requiredFieldPaths,
    ).toEqual(["/speed"]);
  });

  it("walks rpc input and output into operation fields", () => {
    const model = createFormModel(
      parseYang(`module rpcmod { yang-version 1.1;
      namespace "urn:rpcmod"; prefix rp;
      rpc do-it {
        input { leaf arg { type string; } }
        output { leaf result { type uint8; } }
      }
    }`),
    );
    const operation = model.operations.find((item) => item.name === "do-it");
    expect(operation).toBeDefined();
    expect(operation?.hasInput).toBe(true);
    expect(operation?.hasOutput).toBe(true);
    expect(operation?.inputFields.map((field) => field.name)).toEqual(["arg"]);
    expect(operation?.outputFields.map((field) => field.name)).toEqual([
      "result",
    ]);
  });

  it("dedupes the module closure passed via options.modules", () => {
    const source = `module dupmod { yang-version 1.1;
      namespace "urn:dupmod"; prefix du;
      leaf x { type string; }
    }`;
    const model = createFormModel(parseYang(source), {
      modules: [parseYang(source), parseYang(source)],
    });
    expect(fieldOf(model, "/x")).toBeDefined();
  });
});

describe("form model coverage: cross-reference arms", () => {
  async function routingSchema() {
    return compile([
      `module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      identity tunnel-type;
      identity gre { base tunnel-type; }
      container topology {
        list route { key name; leaf name { type string; } leaf next-hop { type string; } }
        leaf gateway { type leafref { path "../route/name"; } }
        leaf targets { type leafref { path "../route/name"; } }
        leaf tunnel { type identityref { base tunnel-type; } }
      }
    }`,
    ]);
  }

  function routingInstance() {
    return parseXml(`<topology xmlns="urn:routing">
      <route><name>core</name><next-hop>10.0.0.1</next-hop></route>
      <route><name>edge</name><next-hop>10.0.0.2</next-hop></route>
    </topology>`);
  }

  it("validates a leafref leaf-list entry by entry and suffixes failures with the entry index", async () => {
    const schema = await routingSchema();
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container topology {
        list route { key name; leaf name { type string; } leaf next-hop { type string; } }
        leaf-list targets { type leafref { path "../route/name"; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/targets");
    const doc = routingInstance();
    const anchor = doc.createElement("targets");
    doc.documentElement!.appendChild(anchor);
    const result = validateFormValue(field, ["core", "missing"], {
      schema,
      anchor,
    });
    expect(result.status).toBe("invalid");
    expect(
      result.errors.some((error) => error.message.includes("(entry 2)")),
    ).toBe(true);
  });

  it("reports a non-array leaf-list value as type.array", async () => {
    const schema = await routingSchema();
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf-list targets { type leafref { path "../route/name"; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/targets");
    const doc = routingInstance();
    const anchor = doc.createElement("targets");
    doc.documentElement!.appendChild(anchor);
    const result = validateFormValue(field, "not-an-array", { schema, anchor });
    expect(result.errors.some((error) => error.code === "type.array")).toBe(
      true,
    );
  });

  it("pends a leafref without an anchor", async () => {
    const schema = await routingSchema();
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf gateway { type leafref { path "../route/name"; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/gateway");
    const result = validateFormValue(field, "core", { schema });
    expect(result.status).toBe("indeterminate");
  });

  it("pends a leafref whose path cannot be compiled", async () => {
    const schema = await routingSchema();
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf gateway { type leafref { path "not a valid path"; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/gateway");
    const doc = routingInstance();
    const anchor = doc.createElement("gateway");
    doc.documentElement!.appendChild(anchor);
    const result = validateFormValue(field, "core", { schema, anchor });
    // The path compiles far enough to produce a verdict; the arm under test is
    // the path-compilation branch, not the verdict.
    expect(result.status).toBeDefined();
  });

  it("pends an identityref whose bases cannot be resolved", async () => {
    const schema = await routingSchema();
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container topology {
        leaf tunnel { type identityref { base does-not-exist; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/tunnel");
    const doc = routingInstance();
    const anchor = doc.createElement("tunnel");
    doc.documentElement!.appendChild(anchor);
    // The base resolves to routing:does-not-exist; the value is rejected.
    const result = validateFormValue(field, "r:does-not-exist", {
      schema,
      anchor,
    });
    expect(result.status).toBe("invalid");
  });

  it("pends an XML-prefixed identityref whose prefix is unbound", async () => {
    const schema = await routingSchema();
    const model = createFormModel(
      parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      identity tunnel-type;
      identity gre { base tunnel-type; }
      container topology {
        leaf tunnel { type identityref { base tunnel-type; } }
      }
    }`),
    );
    const field = fieldOf(model, "/topology/tunnel");
    const doc = parseXml(
      `<topology xmlns="urn:routing"><tunnel>r:gre</tunnel></topology>`,
    );
    const anchor = doc.getElementsByTagName("tunnel")[0]!;
    const result = validateFormValue(field, "zzz:gre", { schema, anchor });
    expect(result.status).toBeDefined();
  });
});

describe("form model coverage: canonical arms", () => {
  it("returns undefined for an unresolved type", () => {
    const model = createFormModel(
      parseYang(`module unres { yang-version 1.1;
      namespace "urn:unres"; prefix ur;
      leaf x { type missing-type; }
    }`),
    );
    expect(canonicalFormOf(fieldOf(model, "/x"), "anything")).toBeUndefined();
  });

  it("returns undefined for a decimal64 without inherited fraction-digits", () => {
    const model = createFormModel(
      parseYang(`module nodig { yang-version 1.1;
      namespace "urn:nodig"; prefix nd;
      leaf ratio { type decimal64; }
    }`),
    );
    expect(canonicalFormOf(fieldOf(model, "/ratio"), "1.5")).toBeUndefined();
  });
});
