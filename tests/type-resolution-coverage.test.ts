import { describe, expect, it } from "vitest";
import {
  constraintsOfNode,
  optionsFromType,
  restrictionsFromType,
} from "../src/forms/type-resolution.js";
import { createFormModel, parseYang } from "../src/index.js";
import type { YangStatement } from "../src/yang/ast.js";
import type { CompiledSchemaNode } from "../src/yang/compiler.js";
import type { ResolvedType } from "../src/forms/type-resolution.js";

// Arm-level characterization of omitted-argument defensive arms in the form
// type-resolution path: range/length/pattern/base/bit/enum statements that
// parse with no argument must surface as empty expressions, never crash.

function stmt(
  keyword: string,
  children: YangStatement[] = [],
  argument?: string,
): YangStatement {
  return {
    keyword,
    ...(argument !== undefined ? { argument } : {}),
    children,
    location: { offset: 0, line: 1, column: 1 },
  };
}

function resolvedWith(layers: YangStatement[]): ResolvedType {
  return { name: "string", layers, unresolved: false };
}

describe("type-resolution coverage: omitted-argument arms", () => {
  it("surfaces range/length/pattern/base without arguments as empty expressions", () => {
    const restrictions = restrictionsFromType(
      resolvedWith([
        stmt("string", [
          stmt("range"),
          stmt("length"),
          stmt("pattern"),
          stmt("base"),
        ]),
      ]),
    );
    expect(restrictions.ranges).toEqual([""]);
    expect(restrictions.lengths).toEqual([""]);
    expect(restrictions.patterns).toEqual([
      { expression: "", invertMatch: false },
    ]);
    expect(restrictions.bases).toEqual([""]);
  });

  it("surfaces a bit without an argument as an empty name", () => {
    const restrictions = restrictionsFromType(
      resolvedWith([stmt("bits", [stmt("bit")], "bits")]),
    );
    expect(restrictions.bits).toEqual([{ name: "", position: 0 }]);
  });

  it("surfaces an enum without an argument as an empty value and label", () => {
    const options = optionsFromType(
      resolvedWith([stmt("enumeration", [stmt("enum")], "enumeration")]),
    );
    expect(options).toEqual([{ value: "", label: "" }]);
  });

  it("filters a restricted enumeration whose restriction carries no argument", () => {
    const options = optionsFromType(
      resolvedWith([
        stmt("enumeration", [stmt("enum")], "enumeration"),
        stmt("enumeration", [stmt("enum", [], "a")], "enumeration"),
      ]),
    );
    // The derived layer restricts to an empty name, so nothing survives.
    expect(options).toEqual([]);
  });

  it("surfaces must and when without arguments as empty expressions", () => {
    const node = {
      must: [stmt("must")],
      whenConstraints: [stmt("when")],
    } as unknown as CompiledSchemaNode;
    const constraints = constraintsOfNode(node);
    expect(constraints).toEqual([
      { kind: "must", expression: "", source: expect.anything() },
      { kind: "when", expression: "", source: expect.anything() },
    ]);
  });

  it("resolves a union member whose type statement carries no argument as unresolved", () => {
    const model = createFormModel(
      parseYang(`module noarg { yang-version 1.1;
        namespace "urn:noarg"; prefix na;
        leaf u { type union { type; type string; } }
      }`),
    );
    const field = model.fields.find((item) => item.path === "/u");
    expect(field).toBeDefined();
    const member = field?.restrictions.unionMembers?.find(
      (item) => item.name === "",
    );
    expect(member?.unresolved).toBe(true);
  });

  it("finds a typedef nested below the module root through the union path", () => {
    const model = createFormModel(
      parseYang(`module nested { yang-version 1.1;
        namespace "urn:nested"; prefix ne;
        container c { typedef t { type string; } }
        leaf u { type union { type t; type string; } }
      }`),
    );
    const field = model.fields.find((item) => item.path === "/u");
    expect(field).toBeDefined();
  });
});
