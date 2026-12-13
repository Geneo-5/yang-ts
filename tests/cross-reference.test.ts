import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  createFormModel,
  parseYang,
  resolveModuleSet,
  validateFormValue,
} from "../src/index.js";
import { validateCrossReference } from "../src/forms/cross-reference.js";
import { parseXml } from "./dom.js";

const instance = (xml: string) => parseXml(xml);

const schema = compileYangModules(
  await resolveModuleSet(
    [
      parseYang(`module routing { yang-version 1.1;
  namespace "urn:routing"; prefix r;
  identity tunnel-type;
  identity gre { base tunnel-type; }
  identity ipsec { base tunnel-type; }
  identity lisp { base tunnel-type; }
  import other {
    prefix o;
  }
  container topology {
    list route { key name; leaf name { type string; } leaf next-hop { type string; } }
    leaf gateway { type leafref { path "../route/name"; } }
    leaf tunnel {
      type identityref { base tunnel-type; base o:legacy-type; }
    }
  }
}`),
      parseYang(`module other { yang-version 1.1;
  namespace "urn:other"; prefix o;
  identity legacy-type;
  identity dial-up { base legacy-type; }
}`),
    ],
    {
      async loadModule() {
        return undefined;
      },
    },
  ),
);
expect(schema.diagnostics).toEqual([]);

const model = createFormModel(
  parseYang(`module routing { yang-version 1.1;
  namespace "urn:routing"; prefix r;
  import other { prefix o; }
  identity tunnel-type;
  identity gre { base tunnel-type; }
  identity ipsec { base tunnel-type; }
  identity lisp { base tunnel-type; }
  container topology {
    list route { key name; leaf name { type string; } leaf next-hop { type string; } }
    leaf gateway { type leafref { path "../route/name"; } }
    leaf tunnel {
      type identityref { base tunnel-type; base o:legacy-type; }
    }
  }
}`),
);
const gateway = model.fields.find((item) => item.path === "/topology/gateway")!;
const tunnel = model.fields.find((item) => item.path === "/topology/tunnel")!;

const routingDoc = instance(`<routing xmlns="urn:routing">
  <route><name>core</name><next-hop>10.0.0.1</next-hop></route>
  <route><name>edge</name><next-hop>10.0.0.2</next-hop></route>
</routing>`);
// The form value is not committed to the document yet: probe with a
// placeholder element in the position the filled field would occupy.
const anchor = routingDoc.createElement("gateway");
routingDoc.documentElement!.appendChild(anchor);
const context = { schema, anchor };

describe("form cross-reference validation", () => {
  it("validates leafref values against sibling instance data", () => {
    const valid = validateFormValue(gateway, "core", context);
    expect(valid.status).toBe("valid");
    expect(valid.errors).toEqual([]);
    expect(valid.pending).toEqual([]);

    const dangling = validateFormValue(gateway, "spine", context);
    expect(dangling.status).toBe("invalid");
    expect(dangling.errors[0]?.code).toBe("constraint.leafref");
  });

  it("stays indeterminate for leafrefs without a cross-reference context", () => {
    const result = validateFormValue(gateway, "core");
    expect(result.status).toBe("indeterminate");
    expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
  });

  it("checks identityref values against declared bases and derivation", () => {
    expect(validateFormValue(tunnel, "gre", context).status).toBe("valid");
    expect(validateFormValue(tunnel, "routing:gre", context).status).toBe(
      "valid",
    );
    // Prefix-qualified import base resolves through the declaring module.
    expect(validateFormValue(tunnel, "dial-up", context).status).toBe("valid");

    const unrelated = validateFormValue(tunnel, "fallback", context);
    expect(unrelated.status).toBe("invalid");
    expect(unrelated.errors[0]?.code).toBe("type.identityref");
    expect(validateFormValue(tunnel, 42, context).status).toBe("invalid");
  });

  it("stays indeterminate for identityrefs without cross-reference data", () => {
    const result = validateFormValue(tunnel, "gre");
    expect(result.status).toBe("indeterminate");
    expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
  });

  describe("form cross-reference defensive arms", () => {
    async function rawSchema(text: string) {
      return compileYangModules(
        await resolveModuleSet([parseYang(text)], {
          async loadModule() {
            return undefined;
          },
        }),
      );
    }

    it("returns false for fields that are not cross-references", () => {
      const errors: never[] = [];
      expect(
        validateCrossReference(
          { ...gateway, yangType: "string" },
          "core",
          errors,
        ),
      ).toBe(false);
      expect(errors).toEqual([]);
    });

    it("rejects non-string leafref values with a type error", () => {
      const object = validateFormValue(gateway, { nested: true }, context);
      expect(object.status).toBe("invalid");
      expect(object.errors[0]?.code).toBe("type.leafref");
    });

    it("evaluates numeric leafref values as node references", () => {
      const result = validateFormValue(gateway, 42, context);
      expect(result.status).toBe("invalid");
      expect(result.errors[0]?.code).toBe("constraint.leafref");
    });

    it("stays pending for a leafref whose declared path cannot compile", async () => {
      const badSchema = await rawSchema(`module bp { yang-version 1.1;
      namespace "urn:bp"; prefix b;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf gateway { type leafref { path "!!!"; } }
      }
    }`);
      const badModel = createFormModel(
        parseYang(`module bp { yang-version 1.1;
      namespace "urn:bp"; prefix b;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf gateway { type leafref { path "!!!"; } }
      }
    }`),
      );
      const field = badModel.fields.find(
        (item) => item.path === "/topology/gateway",
      )!;
      const doc = instance(
        `<topology xmlns="urn:bp"><route><name>core</name></route></topology>`,
      );
      const anchor = doc.createElement("gateway");
      doc.documentElement!.appendChild(anchor);
      const result = validateFormValue(field, "core", {
        schema: badSchema,
        anchor,
      });
      expect(result.status).toBe("indeterminate");
      expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
    });

    it("stays pending for a leafref without a declared path", async () => {
      const noPathSchema = await rawSchema(`module np { yang-version 1.1;
      namespace "urn:np"; prefix n;
      container topology { leaf gateway { type leafref; } }
    }`);
      expect(noPathSchema.diagnostics.length).toBeGreaterThan(0);
      const noPathModel = createFormModel(
        parseYang(`module np { yang-version 1.1;
      namespace "urn:np"; prefix n;
      container topology { leaf gateway { type leafref; } }
    }`),
      );
      const field = noPathModel.fields.find(
        (item) => item.path === "/topology/gateway",
      )!;
      const result = validateFormValue(field, "core", {
        schema: noPathSchema,
        anchor: instance(`<topology xmlns="urn:np"/>`).documentElement!,
      });
      expect(result.status).toBe("indeterminate");
      expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
    });

    it("stays pending for a leafref without an anchor", () => {
      const result = validateFormValue(gateway, "core", { schema });
      expect(result.status).toBe("indeterminate");
      expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
    });

    it("stays pending when the context schema lacks the field path", async () => {
      const otherSchema = await rawSchema(`module other2 { yang-version 1.1;
      namespace "urn:other2"; prefix o2;
      container unrelated { leaf value { type string; } }
    }`);
      const result = validateFormValue(gateway, "core", {
        schema: otherSchema,
        anchor: instance(`<unrelated xmlns="urn:other2"/>`).documentElement!,
      });
      expect(result.status).toBe("indeterminate");
      expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
    });

    it("stays pending for an identityref without declared bases", async () => {
      const noBaseSchema = await rawSchema(`module nb { yang-version 1.1;
      namespace "urn:nb"; prefix n;
      identity t;
      container topology { leaf tunnel { type identityref; } }
    }`);
      expect(noBaseSchema.diagnostics.length).toBeGreaterThan(0);
      const noBaseModel = createFormModel(
        parseYang(`module nb { yang-version 1.1;
      namespace "urn:nb"; prefix n;
      identity t;
      container topology { leaf tunnel { type identityref; } }
    }`),
      );
      const field = noBaseModel.fields.find(
        (item) => item.path === "/topology/tunnel",
      )!;
      const result = validateFormValue(field, "t", {
        schema: noBaseSchema,
        anchor: instance(`<topology xmlns="urn:nb"/>`).documentElement!,
      });
      expect(result.status).toBe("indeterminate");
      expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
    });

    it("skips empty base entries and validates against the rest", () => {
      const field = {
        ...tunnel,
        restrictions: { ...tunnel.restrictions, bases: ["", "tunnel-type"] },
      };
      expect(validateFormValue(field, "gre", context).status).toBe("valid");
    });

    it("resolves module-qualified bases through the schema modules", async () => {
      const mqSchema = await rawSchema(`module mq { yang-version 1.1;
      namespace "urn:mq"; prefix m;
      identity tunnel-type;
      identity gre { base tunnel-type; }
      container topology { leaf tunnel { type identityref { base mq:tunnel-type; } } }
    }`);
      expect(mqSchema.diagnostics).toEqual([]);
      const mqModel = createFormModel(
        parseYang(`module mq { yang-version 1.1;
      namespace "urn:mq"; prefix m;
      identity tunnel-type;
      identity gre { base tunnel-type; }
      container topology { leaf tunnel { type identityref { base mq:tunnel-type; } } }
    }`),
      );
      const field = mqModel.fields.find(
        (item) => item.path === "/topology/tunnel",
      )!;
      const result = validateFormValue(field, "gre", {
        schema: mqSchema,
        anchor: instance(`<topology xmlns="urn:mq"/>`).documentElement!,
      });
      expect(result.status).toBe("valid");
    });

    it("stays pending for bases qualified by an unknown prefix", async () => {
      const upSchema = await rawSchema(`module up { yang-version 1.1;
      namespace "urn:up"; prefix u;
      identity t;
      container topology { leaf tunnel { type identityref { base zz:t; } } }
    }`);
      const upModel = createFormModel(
        parseYang(`module up { yang-version 1.1;
      namespace "urn:up"; prefix u;
      identity t;
      container topology { leaf tunnel { type identityref { base zz:t; } } }
    }`),
      );
      const field = upModel.fields.find(
        (item) => item.path === "/topology/tunnel",
      )!;
      const result = validateFormValue(field, "t", {
        schema: upSchema,
        anchor: instance(`<topology xmlns="urn:up"/>`).documentElement!,
      });
      expect(result.status).toBe("indeterminate");
      expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
    });

    it("resolves XML-prefixed values through the anchor bindings", () => {
      const doc = instance(
        `<topology xmlns="urn:routing" xmlns:r="urn:routing"><route><name>core</name></route></topology>`,
      );
      const anchor = doc.createElement("tunnel");
      doc.documentElement!.appendChild(anchor);
      const result = validateFormValue(tunnel, "r:gre", { schema, anchor });
      expect(result.status).toBe("valid");
    });

    it("falls back to module-qualified resolution when the prefix is unbound", () => {
      const result = validateFormValue(tunnel, "routing:gre", { schema });
      expect(result.status).toBe("valid");
    });

    it("rejects XML-prefixed values bound to an unknown namespace", () => {
      const doc = instance(
        `<topology xmlns="urn:routing" xmlns:zz="urn:unknown"><route><name>core</name></route></topology>`,
      );
      const anchor = doc.createElement("tunnel");
      doc.documentElement!.appendChild(anchor);
      const result = validateFormValue(tunnel, "zz:gre", { schema, anchor });
      expect(result.status).toBe("invalid");
      expect(result.errors[0]?.code).toBe("type.identityref");
    });

    it("checks every entry of a leaf-list and annotates failures with the entry number", async () => {
      const mlSchema = await rawSchema(`module ml { yang-version 1.1;
      namespace "urn:ml"; prefix m;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf-list gateway { type leafref { path "../route/name"; } }
      }
    }`);
      const mlModel = createFormModel(
        parseYang(`module ml { yang-version 1.1;
      namespace "urn:ml"; prefix m;
      container topology {
        list route { key name; leaf name { type string; } }
        leaf-list gateway { type leafref { path "../route/name"; } }
      }
    }`),
      );
      const field = mlModel.fields.find(
        (item) => item.path === "/topology/gateway",
      )!;
      const doc = instance(
        `<topology xmlns="urn:ml"><route><name>core</name></route><route><name>edge</name></route></topology>`,
      );
      const anchor = doc.createElement("gateway");
      doc.documentElement!.appendChild(anchor);
      const contextMl = { schema: mlSchema, anchor };

      expect(validateFormValue(field, ["core", "edge"], contextMl).status).toBe(
        "valid",
      );

      const dangling = validateFormValue(field, ["core", "spine"], contextMl);
      expect(dangling.status).toBe("invalid");
      expect(dangling.errors[0]?.message).toMatch(/\(entry 2\)/);

      const nonArray = validateFormValue(field, "core", contextMl);
      expect(nonArray.status).toBe("invalid");
      expect(nonArray.errors.some((error) => error.code === "type.array")).toBe(
        true,
      );
    });

    it("stays pending for a leaf-list whose entries cannot be decided", async () => {
      const mpSchema = await rawSchema(`module mp { yang-version 1.1;
      namespace "urn:mp"; prefix m;
      container topology { leaf-list gateway { type leafref; } }
    }`);
      expect(mpSchema.diagnostics.length).toBeGreaterThan(0);
      const mpModel = createFormModel(
        parseYang(`module mp { yang-version 1.1;
      namespace "urn:mp"; prefix m;
      container topology { leaf-list gateway { type leafref; } }
    }`),
      );
      const field = mpModel.fields.find(
        (item) => item.path === "/topology/gateway",
      )!;
      const doc = instance(`<topology xmlns="urn:mp"/>`);
      const anchor = doc.createElement("gateway");
      doc.documentElement!.appendChild(anchor);
      const result = validateFormValue(field, ["a", "b"], {
        schema: mpSchema,
        anchor,
      });
      expect(result.status).toBe("indeterminate");
      expect(result.pending).toMatchObject([{ kind: "unsupported" }]);
    });
  });
});
