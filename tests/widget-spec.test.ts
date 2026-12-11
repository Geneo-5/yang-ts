/**
 * 10.4.11.1 — yangFieldSpec: the pure auto-widget decision. One balise, given
 * a node addressable by path (a FormField.path or a FormModel.choices[].path —
 * the same strings restconfErrorToFieldPath and the §212 binding helpers
 * exchange), picks the widget from the node's YANG type and carries the
 * constraint data. Red first: every mapping row, the range/length intersection
 * rules, the pattern rule, the radio threshold, the choice selector, the
 * unknown-path `undefined` and the unsupported reasons.
 */
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
  createFormModel,
  yangFieldSpec,
} from "../src/index.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";
import type { FormModel } from "../src/forms/form-model.js";

const compile = async (text: string): Promise<CompiledYangSchema> =>
  compileYangModules(
    await resolveModuleSet([parseYang(text)], {
      async loadModule() {
        return undefined;
      },
    }),
  );

const SPEC_SOURCE = `module spec { yang-version 1.1;
  namespace "urn:spec"; prefix s;
  leaf enabled { type boolean; }
  leaf count { type uint8 { range "1..100"; } }
  leaf keywords { type uint32 { range "min..max"; } }
  leaf signed { type int8 { range "-5..5"; } }
  leaf multi { type uint16 { range "0..10 | 20..30"; } }
  leaf broken { type uint16 { range "abc..def"; } }
  leaf inverted { type uint8 { range "50..10"; } }
  leaf text { type string { length "1..20"; pattern "[a-z]+"; } }
  leaf patInvert { type string { pattern "[a-z]+" { modifier invert-match; } } }
  leaf patTwo { type string { pattern "[a-z]+"; pattern "[0-9]+"; } }
  leaf patBad { type string { pattern "\\\\1"; } }
  leaf long { type string { length "0..9007199254740993"; } }
  leaf multiLen { type string { length "1..5 | 10..20"; } }
  leaf brokenLen { type string { length "x..y"; } }
  leaf plainText { type string; }
  leaf binary { type binary { length "1..10"; } }
  leaf enFew { type enumeration { enum alpha; enum beta; } }
  leaf enFour { type enumeration { enum a; enum b; enum c; enum d; } }
  leaf enMany { type enumeration { enum a; enum b; enum c; enum d; enum e; enum f; } }
  leaf positioned { type bits { bit a { position 3; } bit b { position 1; } bit c { position 2; } } }
  leaf decimal { type decimal64 { fraction-digits 2; } }
  leaf big64 { type int64; }
  leaf u64 { type uint64; }
  leaf emptyLeaf { type empty; }
  leaf chosen { type leafref { path "../text"; } }
  leaf ident { type instance-identifier; }
  leaf idref { type identityref; }
  leaf union { type union { type string; type uint8; } }
  choice mode { mandatory true;
    case fast { leaf speed { type uint8; } }
    case slow { leaf retry { type uint8; } }
  }
  choice opt {
    case a { leaf la { type string; } }
    case b { leaf lb { type string; } }
  }
  choice big {
    case one { leaf o { type string; } }
    case two { leaf t { type string; } }
    case three { leaf th { type string; } }
    case four { leaf fo { type string; } }
    case five { leaf fi { type string; } }
  }
}`;

async function specModel(): Promise<FormModel> {
  return createFormModel(await compile(SPEC_SOURCE), { module: "spec" });
}

describe("yangFieldSpec — mapping rows (§9, RFC 7950)", () => {
  it("boolean → switch", async () => {
    const spec = yangFieldSpec(await specModel(), "/enabled")!;
    expect(spec).toMatchObject({
      target: "field",
      widget: "switch",
      yangType: "boolean",
      path: "/enabled",
    });
  });

  it("empty → presence", async () => {
    const spec = yangFieldSpec(await specModel(), "/emptyLeaf")!;
    expect(spec).toMatchObject({ widget: "presence", yangType: "empty" });
  });

  it("enumeration → radio-group at/below the threshold, select above it", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/enFew")).toMatchObject({
      widget: "radio-group",
    });
    expect(yangFieldSpec(model, "/enFour")).toMatchObject({
      widget: "radio-group",
    }); // exactly 4
    expect(yangFieldSpec(model, "/enMany")).toMatchObject({ widget: "select" });
    // The threshold is configurable.
    expect(
      yangFieldSpec(model, "/enMany", { radioThreshold: 8 }),
    ).toMatchObject({ widget: "radio-group" });
    expect(yangFieldSpec(model, "/enFew", { radioThreshold: 1 })).toMatchObject(
      { widget: "select" },
    );
    // Options ride along, in declaration order.
    expect(
      yangFieldSpec(model, "/enFew")!.options?.map((option) => option.value),
    ).toEqual(["alpha", "beta"]);
  });

  it("bits → checkbox-group, one option per bit, ordered by RFC 6991 position", async () => {
    const spec = yangFieldSpec(await specModel(), "/positioned")!;
    expect(spec).toMatchObject({ widget: "checkbox-group", yangType: "bits" });
    expect(spec.options?.map((option) => option.value)).toEqual([
      "b",
      "c",
      "a",
    ]); // positions 1, 2, 3
  });

  it("32-bit integers → number with step 1 and effective min/max", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/count")).toMatchObject({
      widget: "number",
      min: 1,
      max: 100,
      step: 1,
    });
    expect(yangFieldSpec(model, "/keywords")).toMatchObject({
      widget: "number",
      min: 0,
      max: 4294967295,
      step: 1,
    }); // min/max resolve to builtin bounds
    expect(yangFieldSpec(model, "/signed")).toMatchObject({
      widget: "number",
      min: -5,
      max: 5,
      step: 1,
    });
  });

  it("multi-interval, unparsable or inverted range layers omit the DOM bounds entirely", async () => {
    const model = await specModel();
    for (const path of ["/multi", "/broken", "/inverted"]) {
      const spec = yangFieldSpec(model, path)!;
      expect(spec.widget, path).toBe("number");
      expect(spec.min, path).toBeUndefined();
      expect(spec.max, path).toBeUndefined();
    }
  });

  it("int64/uint64/decimal64 → text with inputmode, never type=number", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/big64")).toMatchObject({
      widget: "text",
      inputmode: "numeric",
    });
    expect(yangFieldSpec(model, "/u64")).toMatchObject({
      widget: "text",
      inputmode: "numeric",
    });
    expect(yangFieldSpec(model, "/decimal")).toMatchObject({
      widget: "text",
      inputmode: "decimal",
    });
  });

  it("string → text with effective pattern/length attributes", async () => {
    const model = await specModel();
    const text = yangFieldSpec(model, "/text")!;
    expect(text).toMatchObject({ widget: "text", minLength: 1, maxLength: 20 });
    // The DOM pattern is the TRANSLATED JS regex, not the XSD source.
    expect(text.pattern).toBeDefined();
    expect(() => new RegExp(text.pattern!, "u")).not.toThrow();
    expect(new RegExp(text.pattern!, "u").test("abc")).toBe(true);
    expect(new RegExp(text.pattern!, "u").test("ABC")).toBe(false);
    expect(yangFieldSpec(model, "/plainText")).toMatchObject({
      widget: "text",
    });
    expect(yangFieldSpec(model, "/plainText")!.pattern).toBeUndefined();
    expect(yangFieldSpec(model, "/plainText")!.minLength).toBeUndefined();
    expect(yangFieldSpec(model, "/plainText")!.maxLength).toBeUndefined();
  });

  it("the DOM pattern rides only with exactly one non-inverted translatable pattern", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/patInvert")!.pattern).toBeUndefined(); // invert-match → authoritative check only
    expect(yangFieldSpec(model, "/patTwo")!.pattern).toBeUndefined(); // more than one → authoritative check only
    expect(yangFieldSpec(model, "/patBad")!.pattern).toBeUndefined(); // not translatable → pending, never a guess
  });

  it("multi-interval, unparsable or beyond-2^53 length layers omit the DOM bounds", async () => {
    const model = await specModel();
    for (const path of ["/long", "/multiLen", "/brokenLen"]) {
      const spec = yangFieldSpec(model, path)!;
      expect(spec.widget, path).toBe("text");
      expect(spec.minLength, path).toBeUndefined();
      expect(spec.maxLength, path).toBeUndefined();
    }
  });

  it("binary → text without character-count bounds (its length unit is octets)", async () => {
    const spec = yangFieldSpec(await specModel(), "/binary")!;
    expect(spec).toMatchObject({ widget: "text", yangType: "binary" });
    expect(spec.minLength).toBeUndefined();
    expect(spec.maxLength).toBeUndefined();
    expect(spec.pattern).toBeUndefined();
  });

  it("union → text (the engine validates per member; restrictions stay on the model)", async () => {
    const spec = yangFieldSpec(await specModel(), "/union")!;
    expect(spec).toMatchObject({ widget: "text", yangType: "union" });
  });

  it("leafref / instance-identifier / identityref → text", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/chosen")).toMatchObject({
      widget: "text",
      yangType: "leafref",
    });
    expect(yangFieldSpec(model, "/ident")).toMatchObject({
      widget: "text",
      yangType: "instance-identifier",
    });
    expect(yangFieldSpec(model, "/idref")).toMatchObject({
      widget: "text",
      yangType: "identityref",
    });
  });
});

describe("yangFieldSpec — choice selector (§7.9)", () => {
  it("a choice path yields a case-selector carrying the §7.9 metadata", async () => {
    const model = await specModel();
    const spec = yangFieldSpec(model, "/mode")!;
    expect(spec).toMatchObject({
      target: "choice",
      widget: "radio-group",
      path: "/mode",
      required: true,
      offersNone: false,
    });
    expect(spec.choice?.name).toBe("mode");
    expect(spec.choice?.cases.map((casus) => casus.name)).toEqual([
      "fast",
      "slow",
    ]);
    expect(spec.choice?.required).toBe(true);
  });

  it("a non-required choice offers an explicit none (deselect); a required one does not", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/opt")).toMatchObject({
      target: "choice",
      required: false,
      offersNone: true,
    });
    expect(yangFieldSpec(model, "/mode")!.offersNone).toBe(false);
  });

  it("more cases than the threshold → select", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/big")).toMatchObject({
      target: "choice",
      widget: "select",
    });
    expect(yangFieldSpec(model, "/big", { radioThreshold: 8 })).toMatchObject({
      target: "choice",
      widget: "radio-group",
    });
  });
});

describe("yangFieldSpec — addressing and honesty", () => {
  it("returns undefined for an unknown path (never a guessed verdict)", async () => {
    const model = await specModel();
    expect(yangFieldSpec(model, "/nope")).toBeUndefined();
    expect(yangFieldSpec(model, "/speed")).toBeDefined(); // a case leaf IS addressable
  });

  it("carries label/help/required/readOnly and multiple on fields", async () => {
    const model = await specModel();
    const spec = yangFieldSpec(model, "/text")!;
    expect(spec.label).toBe("text");
    expect(spec.required).toBe(false);
    expect(spec.readOnly).toBe(false);
  });

  it("an unresolved type yields an unsupported spec carrying the reason", async () => {
    const schema = await compile(`module broken { yang-version 1.1;
      namespace "urn:broken"; prefix b;
      typedef ghost { type does-not-exist; }
      leaf bad { type ghost; }
    }`);
    const model = createFormModel(schema, { module: "broken" });
    const spec = yangFieldSpec(model, "/bad")!;
    expect(spec).toMatchObject({ widget: "unsupported", target: "field" });
    expect(spec.reason).toMatch(/could not be resolved/i);
  });
});
