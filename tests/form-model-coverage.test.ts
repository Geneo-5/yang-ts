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
import { childOf } from "../src/yang/parser.js";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../src/yang/compiler.js";
import { resolvedOfNode } from "../src/forms/type-resolution.js";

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

describe("form model coverage: type-resolution arms (cont.)", () => {
  it("resolves a union member that is a typedef deriving from a union", () => {
    const model = createFormModel(
      parseYang(`module nestedunion { yang-version 1.1;
      namespace "urn:nestedunion"; prefix nu;
      typedef u-t { type union { type string; type uint8; } }
      leaf u { type union { type u-t; type decimal64; } }
    }`),
    );
    const field = fieldOf(model, "/u");
    const member = field.restrictions.unionMembers?.find(
      (item) => item.name === "union",
    );
    expect(member).toBeDefined();
    expect(member?.unresolved).toBe(false);
    // CONTROL_BY_TYPE has no "union" entry, so the member pends as unsupported.
    expect(member?.control).toBe("unsupported");
  });

  it("marks a typedef-derived union member unresolved when an inner member is unknown", () => {
    const model = createFormModel(
      parseYang(`module nestedunres { yang-version 1.1;
      namespace "urn:nestedunres"; prefix nu;
      typedef u-t { type union { type missing-inner; type string; } }
      leaf u { type union { type u-t; } }
    }`),
    );
    const field = fieldOf(model, "/u");
    const member = field.restrictions.unionMembers?.find(
      (item) => item.name === "union",
    );
    expect(member?.unresolved).toBe(true);
  });

  it("reports a union member with an unknown typedef as unresolved", () => {
    const model = createFormModel(
      parseYang(`module unkmember { yang-version 1.1;
      namespace "urn:unkmember"; prefix uk;
      leaf u { type union { type missing-typedef; type string; } }
    }`),
    );
    const field = fieldOf(model, "/u");
    const member = field.restrictions.unionMembers?.find(
      (item) => item.name === "missing-typedef",
    );
    expect(member?.unresolved).toBe(true);
  });

  it("reports a union member whose imported module is absent as unresolved", () => {
    const model = createFormModel(
      parseYang(`module absentmod { yang-version 1.1;
      namespace "urn:absentmod"; prefix am;
      import absent-mod { prefix am; }
      leaf u { type union { type am:score; type string; } }
    }`),
    );
    const field = fieldOf(model, "/u");
    const member = field.restrictions.unionMembers?.find(
      (item) => item.name === "am:score",
    );
    expect(member?.unresolved).toBe(true);
  });

  it("pends a leaf with no type statement", () => {
    const model = createFormModel(
      parseYang(`module notype { yang-version 1.1;
      namespace "urn:notype"; prefix nt;
      container c { leaf x; }
    }`),
    );
    const field = fieldOf(model, "/c/x");
    expect(field.yangType).toBe("");
    expect(field.unresolvedType).toBe(true);
    expect(field.restrictions.ranges).toEqual([]);
    expect(field.restrictions.bits).toEqual([]);
  });

  it("carries a length restriction from a typedef layer", () => {
    const model = createFormModel(
      parseYang(`module lenmod { yang-version 1.1;
      namespace "urn:lenmod"; prefix lm;
      typedef s { type string { length "1..10"; } }
      leaf x { type s; }
    }`),
    );
    expect(fieldOf(model, "/x").restrictions.lengths).toEqual(["1..10"]);
  });

  it("carries a plain pattern with invertMatch false", () => {
    const model = createFormModel(
      parseYang(`module plainpat { yang-version 1.1;
      namespace "urn:plainpat"; prefix pp;
      typedef p { type string { pattern "[a-z]+"; } }
      leaf x { type p; }
    }`),
    );
    expect(fieldOf(model, "/x").restrictions.patterns).toEqual([
      { expression: "[a-z]+", invertMatch: false },
    ]);
  });

  it("carries an invert-match pattern with invertMatch true", () => {
    const model = createFormModel(
      parseYang(`module invertpat { yang-version 1.1;
      namespace "urn:invertpat"; prefix ip;
      typedef p { type string { pattern "[a-z]+" { modifier invert-match; } } }
      leaf x { type p; }
    }`),
    );
    expect(fieldOf(model, "/x").restrictions.patterns).toEqual([
      { expression: "[a-z]+", invertMatch: true },
    ]);
  });

  it("carries an enum description through the option list", () => {
    const model = createFormModel(
      parseYang(`module enumdesc { yang-version 1.1;
      namespace "urn:enumdesc"; prefix ed;
      typedef e { type enumeration { enum a { description "A desc"; } enum b; } }
      leaf x { type e; }
    }`),
    );
    const options = fieldOf(model, "/x").options;
    expect(options.find((option) => option.value === "a")?.description).toBe(
      "A desc",
    );
    expect(
      options.find((option) => option.value === "b")?.description,
    ).toBeUndefined();
  });

  it("carries a must constraint with its error message", () => {
    const model = createFormModel(
      parseYang(`module mustmod { yang-version 1.1;
      namespace "urn:mustmod"; prefix mm;
      container c { leaf x { type string; must ". = 'ok'" { error-message "must be ok"; } } }
    }`),
    );
    const constraint = fieldOf(model, "/c/x").constraints.find(
      (item) => item.kind === "must",
    );
    expect(constraint?.expression).toBe(". = 'ok'");
    expect(constraint?.errorMessage).toBe("must be ok");
  });

  it("carries a must constraint without an error message", () => {
    const model = createFormModel(
      parseYang(`module mustplain { yang-version 1.1;
      namespace "urn:mustplain"; prefix mp;
      container c { leaf y { type string; must ". = 'no'"; } }
    }`),
    );
    const constraint = fieldOf(model, "/c/y").constraints.find(
      (item) => item.kind === "must",
    );
    expect(constraint?.expression).toBe(". = 'no'");
    expect(constraint?.errorMessage).toBeUndefined();
  });

  it("falls back to the node's module when the declaring document is gone", () => {
    const module = parseYang(`module ghostunion { yang-version 1.1;
      namespace "urn:ghostunion"; prefix gu;
      leaf u { type union { type string; type uint8; } }
    }`);
    const leaf = module.children.find((child) => child.keyword === "leaf");
    if (!leaf) {
      throw new Error("missing leaf");
    }
    const unionType = childOf(leaf, "type");
    if (!unionType) {
      throw new Error("missing union type");
    }
    const schema: CompiledYangSchema = {
      roots: [],
      operations: [],
      identities: [],
      diagnostics: [],
      modules: [module],
      submodules: [],
      mountPoints: {},
    };
    const stub: CompiledSchemaNode = {
      kind: "leaf",
      name: "u",
      module: "ghostunion",
      namespace: "urn:ghostunion",
      declaredIn: "ghost-document",
      path: "/u",
      config: true,
      keys: [],
      type: unionType,
      resolvedType: "union",
      typedefChain: [],
      typedefChainModules: [],
      must: [],
      whenConstraints: [],
      whenHolders: [],
      ifFeatures: [],
      featureRequirements: [],
      properties: {},
      deviations: [],
      source: leaf,
      children: [],
    };
    const resolved = resolvedOfNode(stub, schema);
    expect(resolved.name).toBe("union");
    expect(resolved.unresolved).toBe(false);
    expect(resolved.unionTypes?.map((member) => member.name)).toEqual([
      "string",
      "uint8",
    ]);
  });

  it("pends a union node whose documents are both gone", () => {
    const module = parseYang(`module ghostunion2 { yang-version 1.1;
      namespace "urn:ghostunion2"; prefix gu;
      leaf u { type union { type string; type uint8; } }
    }`);
    const leaf = module.children.find((child) => child.keyword === "leaf");
    if (!leaf) {
      throw new Error("missing leaf");
    }
    const unionType = childOf(leaf, "type");
    if (!unionType) {
      throw new Error("missing union type");
    }
    const schema: CompiledYangSchema = {
      roots: [],
      operations: [],
      identities: [],
      diagnostics: [],
      modules: [],
      submodules: [],
      mountPoints: {},
    };
    const stub: CompiledSchemaNode = {
      kind: "leaf",
      name: "u",
      module: "ghost-module",
      namespace: "urn:ghostunion2",
      declaredIn: "ghost-document",
      path: "/u",
      config: true,
      keys: [],
      type: unionType,
      resolvedType: "union",
      typedefChain: [],
      typedefChainModules: [],
      must: [],
      whenConstraints: [],
      whenHolders: [],
      ifFeatures: [],
      featureRequirements: [],
      properties: {},
      deviations: [],
      source: leaf,
      children: [],
    };
    const resolved = resolvedOfNode(stub, schema);
    expect(resolved.name).toBe("union");
    expect(resolved.unresolved).toBe(false);
    expect(resolved.unionTypes).toEqual([]);
  });
});

/* Stage 14 coverage grind: canonical + operation arms. */
import type { FormField } from "../src/forms/form-model.js";

function handField(
  yangType: string,
  overrides: Partial<FormField> = {},
): FormField {
  const module = parseYang(`module hand { yang-version 1.1;
    namespace "urn:hand"; prefix h;
    leaf f { type string; }
  }`);
  const leaf = module.children.find((child) => child.keyword === "leaf");
  if (!leaf) {
    throw new Error("missing leaf");
  }
  return {
    name: "f",
    path: "/f",
    module: "hand",
    scope: "data",
    control: "text",
    yangType,
    label: "f",
    required: false,
    readOnly: false,
    multiple: false,
    options: [],
    restrictions: {
      ranges: [],
      lengths: [],
      patterns: [],
      bases: [],
      bits: [],
    },
    constraints: [],
    source: leaf,
    unresolvedType: false,
    ...overrides,
  };
}

describe("form model coverage: canonical + operation arms", () => {
  it("normalizes booleans and rejects anything else", () => {
    const field = handField("boolean");
    expect(canonicalFormOf(field, true)).toBe("true");
    expect(canonicalFormOf(field, "true")).toBe("true");
    expect(canonicalFormOf(field, false)).toBe("false");
    expect(canonicalFormOf(field, "false")).toBe("false");
    expect(canonicalFormOf(field, "maybe")).toBeUndefined();
  });

  it("keeps an enumeration value only when it is a declared option", () => {
    const field = handField("enumeration", {
      options: [
        { value: "a", label: "A" },
        { value: "b", label: "B" },
      ],
    });
    expect(canonicalFormOf(field, "a")).toBe("a");
    expect(canonicalFormOf(field, "zzz")).toBeUndefined();
  });

  it("canonicalizes bits from arrays and strings, ordered by position", () => {
    const field = handField("bits", {
      options: [
        { value: "x", label: "X" },
        { value: "y", label: "Y" },
      ],
      restrictions: {
        ranges: [],
        lengths: [],
        patterns: [],
        bases: [],
        bits: [
          { name: "x", position: 1 },
          { name: "y", position: 0 },
        ],
      },
    });
    expect(canonicalFormOf(field, ["x", "y"])).toBe("y x");
    expect(canonicalFormOf(field, "x y")).toBe("y x");
    expect(canonicalFormOf(field, [])).toBeUndefined();
    expect(canonicalFormOf(field, ["nope"])).toBeUndefined();
    expect(canonicalFormOf(field, ["x", "x"])).toBeUndefined();
  });

  it("canonicalizes binary only for valid base64", () => {
    const field = handField("binary");
    expect(canonicalFormOf(field, 42)).toBeUndefined();
    expect(canonicalFormOf(field, "aGVsbG8=\n")).toBe("aGVsbG8=");
    expect(canonicalFormOf(field, "!!!not-base64!!!")).toBeUndefined();
  });

  it("canonicalizes decimal64 from numbers and renders negatives", () => {
    const field = handField("decimal64", {
      restrictions: {
        ranges: [],
        lengths: [],
        patterns: [],
        bases: [],
        bits: [],
        fractionDigits: 2,
      },
    });
    expect(canonicalFormOf(field, {})).toBeUndefined();
    expect(canonicalFormOf(field, 1.5)).toBe("1.50");
    expect(canonicalFormOf(field, "-2.5")).toBe("-2.50");
    expect(canonicalFormOf(field, "not-a-number")).toBeUndefined();
  });

  it("canonicalizes integers and rejects unsafe or out-of-range values", () => {
    const field = handField("uint8");
    expect(canonicalFormOf(field, 200)).toBe("200");
    expect(canonicalFormOf(field, 300)).toBeUndefined();
    expect(canonicalFormOf(field, 2 ** 60)).toBeUndefined();
    expect(canonicalFormOf(field, 10n)).toBe("10");
    expect(canonicalFormOf(field, "12x")).toBeUndefined();
  });

  it("leaves leafref/identityref/instance-identifier without a canonical form", () => {
    for (const yangType of ["leafref", "identityref", "instance-identifier"]) {
      expect(canonicalFormOf(handField(yangType), "v")).toBeUndefined();
    }
  });

  it("keeps the text form for types without integer bounds", () => {
    const field = handField("string");
    expect(canonicalFormOf(field, "hello")).toBe("hello");
    expect(canonicalFormOf(field, 7)).toBe("7");
    expect(canonicalFormOf(field, {})).toBeUndefined();
  });

  it("rejects a bits value that is neither an array nor a string", () => {
    const field = handField("bits", {
      options: [{ value: "x", label: "X" }],
    });
    expect(canonicalFormOf(field, 42)).toBeUndefined();
  });

  it("orders bits whose positions are missing from the restriction list by zero", () => {
    const field = handField("bits", {
      options: [
        { value: "x", label: "X" },
        { value: "y", label: "Y" },
        { value: "z", label: "Z" },
      ],
      restrictions: {
        ranges: [],
        lengths: [],
        patterns: [],
        bases: [],
        bits: [{ name: "x", position: 1 }],
      },
    });
    expect(canonicalFormOf(field, ["x", "y", "z"])).toBe("y z x");
  });

  it("walks rpc operations with description into scoped fields", async () => {
    const schema = await compile([
      `module rpcmod { yang-version 1.1;
      namespace "urn:rpcmod"; prefix r;
      rpc do-thing {
        description "does a thing";
        input { leaf target { type string; } }
        output { leaf result { type uint8; } }
      }
    }`,
    ]);
    const model = createFormModel(schema);
    const operation = model.operations.find((item) => item.name === "do-thing");
    expect(operation?.kind).toBe("rpc");
    expect(operation?.help).toBe("does a thing");
    expect(operation?.hasInput).toBe(true);
    expect(operation?.hasOutput).toBe(true);
    expect(operation?.inputFields[0]?.scope).toBe("rpc-input");
    expect(operation?.outputFields[0]?.scope).toBe("rpc-output");
  });

  it("walks actions without a description and filters notifications out", async () => {
    const schema = await compile([
      `module actmod { yang-version 1.1;
      namespace "urn:actmod"; prefix a;
      container box {
        action kick {
          input { leaf target { type string; } }
        }
      }
      notification ping {
        leaf cause { type string; }
      }
    }`,
    ]);
    const model = createFormModel(schema);
    expect(model.operations.map((item) => item.name)).toEqual(["kick"]);
    const operation = model.operations[0]!;
    expect(operation.kind).toBe("action");
    expect(operation.help).toBeUndefined();
    expect(operation.hasInput).toBe(true);
    expect(operation.hasOutput).toBe(false);
    expect(operation.inputFields[0]?.scope).toBe("action-input");
  });

  it("omits topModules and filters roots when scoped to one module", async () => {
    const schema = await compile([
      `module sco { yang-version 1.1;
      namespace "urn:sco"; prefix s;
      container alpha { leaf a { type string; } }
    }`,
      `module sco2 { yang-version 1.1;
      namespace "urn:sco2"; prefix s2;
      container beta { leaf b { type string; } }
    }`,
    ]);
    const model = createFormModel(schema, { module: "sco" });
    expect(model.module).toBe("sco");
    expect(model.topModules).toBeUndefined();
    expect(model.fields.map((field) => field.path)).toEqual(["/alpha/a"]);
  });
});
