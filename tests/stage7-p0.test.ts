import { describe, expect, it } from "vitest";
import {
  buildAccessibleTree,
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import type { CompiledYangSchema } from "../src/index.js";
import { parseXml } from "./dom.js";

// Stage 7 P0 regressions: wrong "valid" answers or wrong namespaces.
// Each test mirrors a ROADMAP.md Stage 7 finding.

const loaderNone = {
  async loadModule() {
    return undefined;
  },
};

async function compile(
  source: string,
  extra: string[] = [],
): Promise<CompiledYangSchema> {
  const modules = [parseYang(source), ...extra.map((text) => parseYang(text))];
  return compileYangModules(await resolveModuleSet(modules, loaderNone));
}

const xml = (text: string) => parseXml(text);

describe("stage 7 P0 correctness regressions", () => {
  it("resolves a module's own prefix in must/when XPath expressions", async () => {
    const schema = await compile(`module oven { yang-version 1.1;
      namespace "urn:oven"; prefix ov;
      container oven {
        leaf turned-on { type boolean; default false; }
        leaf temperature {
          type uint8 { range "0..250"; }
          must "/ov:oven/ov:turned-on = 'true'" { error-message "the oven must be on"; }
        }
      }
    }`);
    const evaluator = (
      await import("../src/index.js")
    ).createConstraintEvaluator(schema);
    const instance = (inner: string) =>
      xml(`<oven xmlns="urn:oven">${inner}</oven>`);
    const tree = (root: Element) =>
      buildAccessibleTree(schema, root.ownerDocument ?? root, {
        context: "datastore-state",
      }).document.getElementsByTagName("oven")[0]!;

    const on = tree(
      instance("<turned-on>true</turned-on><temperature>180</temperature>")
        .documentElement,
    );
    expect(
      evaluator.evaluateNode(on.getElementsByTagName("temperature")[0]!),
    ).toMatchObject([{ kind: "must", status: "met" }]);

    const off = tree(
      instance("<turned-on>false</turned-on><temperature>180</temperature>")
        .documentElement,
    );
    expect(
      evaluator.evaluateNode(off.getElementsByTagName("temperature")[0]!),
    ).toMatchObject([{ kind: "must", status: "unmet" }]);
  });

  it("checks leafrefs declared through a typedef, not only inline leafref types", async () => {
    // Regression for the review finding: resolveLeafref read `path` from the
    // node's own `type` only, so `type if:interface-ref` vectors were never
    // validated and dangled references were silently valid.
    const schema = await compile(`module ifref { yang-version 1.1;
      namespace "urn:ifref"; prefix i;
      typedef interface-ref { type leafref { path "/i:interfaces/i:interface/i:name"; } }
      container interfaces {
        list interface { key name; leaf name { type string; } }
        leaf link { type interface-ref; }
      }
    }`);
    const { validateDataTree } = await import("../src/index.js");
    const doc = (link: string) =>
      xml(`<interfaces xmlns="urn:ifref">
      <interface><name>eth0</name></interface>
      <link>${link}</link>
    </interfaces>`);

    expect(validateDataTree(schema, doc("eth0")).status).toBe("valid");
    const dangling = validateDataTree(schema, doc("eth9"));
    expect(dangling.issues).toContainEqual(
      expect.objectContaining({
        code: "leafref-dangling",
        path: "/interfaces/link" satisfies string,
      }),
    );
  });

  it("validates nodes under choice/case: must, mandatory-on-active-case", async () => {
    const schema = await compile(`module mux { yang-version 1.1;
      namespace "urn:mux"; prefix m;
      container mux {
        choice transport {
          case udp {
            leaf port {
              type uint16;
              must "current() < 1024" { error-message "privileged ports only"; }
            }
            leaf verify { type boolean; mandatory true; }
          }
          case unix {
            leaf path { type string; }
          }
        }
      }
    }`);
    const { validateDataTree } = await import("../src/index.js");
    const doc = (inner: string) => xml(`<mux xmlns="urn:mux">${inner}</mux>`);

    // (a) must on a case member leaf is enforced when the case is active.
    // The compiled node.path still carries the choice/case segments; data-path
    // normalization for evaluateCandidates is tracked as a Stage 7 P1 item.
    const mustViolation = validateDataTree(
      schema,
      doc("<port>8080</port><verify>true</verify>"),
    );
    expect(mustViolation.issues).toContainEqual(
      expect.objectContaining({
        code: "must-unmet",
        path: "/mux/transport/udp/port",
      }),
    );
    // (b) mandatory leaf absent in an active case is an error.
    const missingInActive = validateDataTree(
      schema,
      doc("<unix><path>/tmp</path></unix>"),
    );
    expect(missingInActive.issues).toEqual([]);
    const activeMissingVerify = validateDataTree(
      schema,
      doc("<port>80</port>"),
    );
    expect(activeMissingVerify.issues).toContainEqual(
      expect.objectContaining({
        code: "missing-mandatory",
        path: "/mux/transport/udp/verify",
      }),
    );
  });

  it("applies RFC 7950 unique semantics: multi-step and prefixed paths, absent-leaf exclusion", async () => {
    const schema = await compile(`module uniq { yang-version 1.1;
      namespace "urn:uniq"; prefix u;
      container net {
        list provision {
          key name;
          leaf name { type string; }
          container data { leaf ip { type string; } }
          unique "data/ip";
          unique "u:data/ip";
        }
      }
    }`);
    const { validateDataTree } = await import("../src/index.js");
    const doc = (entries: string) =>
      xml(`<net xmlns="urn:uniq">${entries}</net>`);

    // Multi-step path (own-prefixed form included): distinct values are fine.
    // The old check matched local names only, so both paths collapsed to empty
    // signatures and reported false unique-violations.
    const distinct = validateDataTree(
      schema,
      doc(`
      <provision><name>p1</name><data><ip>10.0.0.1</ip></data></provision>
      <provision><name>p2</name><data><ip>10.0.0.2</ip></data></provision>
    `),
    );
    expect(distinct.issues).toEqual([]);

    const collision = validateDataTree(
      schema,
      doc(`
      <provision><name>p1</name><data><ip>10.0.0.1</ip></data></provision>
      <provision><name>p2</name><data><ip>10.0.0.1</ip></data></provision>
    `),
    );
    expect(
      collision.issues.filter((issue) => issue.code === "unique-violation"),
    ).toHaveLength(2); // both unique statements

    // RFC 7950 section 7.8.3: entries missing any referenced leaf are excluded.
    const missingExcluded = validateDataTree(
      schema,
      doc(`
      <provision><name>p1</name></provision>
      <provision><name>p2</name></provision>
    `),
    );
    expect(
      missingExcluded.issues.filter(
        (issue) => issue.code === "unique-violation",
      ),
    ).toEqual([]);
  });

  it("assigns grouping-instantiated descendants to the instantiating module", async () => {
    const schema = await compile(
      `module user { yang-version 1.1;
      namespace "urn:user"; prefix usr;
      import lib { prefix lib; }
      container box {
        uses lib:shared-list;
      }
    }`,
      [
        `module lib { yang-version 1.1;
      namespace "urn:lib"; prefix lb;
      grouping shared-list {
        list item {
          key name;
          leaf name { type string; }
          container detail { leaf note { type string; } }
        }
      }
    }`,
      ],
    );
    expect(schema.diagnostics.map((d) => `${d.code}: ${d.message}`)).toEqual(
      [],
    );

    const list = schema.roots
      .find((root) => root.name === "box")!
      .children.find((child) => child.name === "item")!;
    expect(list.module).toBe("user");
    expect(list.namespace).toBe("urn:user");
    // Nested descendants — several levels under the grouping — are user nodes.
    const detail = list.children.find((child) => child.name === "detail")!;
    expect(detail.module).toBe("user");
    expect(detail.namespace).toBe("urn:user");
    expect(
      detail.children.find((child) => child.name === "note")!.namespace,
    ).toBe("urn:user");
    // The list key resolves against the same namespace (used to report a
    // false invalid-key because the key leaf kept the defining module).
    expect(
      list.children.some(
        (child) => child.kind === "leaf" && child.name === "name",
      ),
    ).toBe(true);
  });

  it("treats invert-match patterns as inverted and XSD/JS divergent patterns as pending", async () => {
    const { parseYang, createFormModel, validateFormValue } =
      await import("../src/index.js");
    const moduleYaml = parseYang(`module pat { yang-version 1.1;
      namespace "urn:pat"; prefix p;
      container pat {
        leaf forbidden {
          type string { pattern "bad" { modifier invert-match; } }
        }
        leaf digits {
          // The XSD translator maps \\d to the Unicode decimal-digit class,
          // so this now validates (Arabic-Indic digits included).
          type string { pattern "[\\\\d]{3}"; }
        }
        leaf unicode-class {
          // The XSD translator maps \\p{Lu} to the Unicode uppercase-letter class.
          type string { pattern "\\\\p{Lu}+"; }
        }
        leaf anchored {
          // ^/$ are ordinary characters in XSD, so this now validates.
          type string { pattern "^ab$"; }
        }
      }
    }`);
    const form = createFormModel(moduleYaml);
    const field = (name: string) =>
      form.fields.find((candidate) => candidate.path === `/pat/${name}`)!;

    // invert-match: the forbidden value must NOT be accepted and passing
    // values must not be rejected as they used to be.
    const matching = validateFormValue(field("forbidden"), "bad");
    expect(matching.status).toBe("invalid");
    const inverted = validateFormValue(field("forbidden"), "good");
    expect(inverted.errors).toEqual([]);
    expect(inverted.status).toBe("valid");

    // The translated patterns now validate: digits accepts Unicode decimal
    // digits, unicode-class accepts uppercase letters, anchored accepts the
    // literal ^ab$ spelling.
    const digits = validateFormValue(field("digits"), "١٢٣");
    expect(digits.status).toBe("valid");
    const unicodeClass = validateFormValue(field("unicode-class"), "ABC");
    expect(unicodeClass.status).toBe("valid");
    const anchored = validateFormValue(field("anchored"), "^ab$");
    expect(anchored.status).toBe("valid");
    // Non-matching values are rejected, not silently accepted.
    expect(validateFormValue(field("digits"), "abc").status).toBe("invalid");
    expect(validateFormValue(field("unicode-class"), "abc").status).toBe(
      "invalid",
    );
    expect(validateFormValue(field("anchored"), "ab").status).toBe("invalid");
  });

  it("enforces ModuleSetBudget.maxDepth on import and include chains", async () => {
    const { parseYang, resolveModuleSet } = await import("../src/index.js");
    const loader = {
      async loadModule(name: string) {
        const sources: Record<string, string> = {
          mid: `module mid { yang-version 1.1; namespace "urn:mid"; prefix m; import deep { prefix d; } }`,
          deep: `module deep { yang-version 1.1; namespace "urn:deep"; prefix d; import deeper { prefix e; } }`,
          deeper: `module deeper { yang-version 1.1; namespace "urn:deeper"; prefix e; }`,
        };
        return sources[name] ?? undefined;
      },
      async loadSubmodule(name: string) {
        const sources: Record<string, string> = {
          part: `submodule part { yang-version 1.1; belongs-to nestinc { prefix n; } include part2; }`,
          part2: `submodule part2 { yang-version 1.1; belongs-to nestinc { prefix n; } }`,
        };
        return sources[name] ?? undefined;
      },
    };
    const importRoot = parseYang(
      `module nestbase { yang-version 1.1; namespace "urn:nb"; prefix n; import mid { prefix m; } }`,
    );
    const includeRoot = parseYang(
      `module nestinc { yang-version 1.1; namespace "urn:ni"; prefix n; include part; }`,
    );

    // maxDepth 1: direct dependencies load, one level deeper is refused.
    const limited = await resolveModuleSet([importRoot], loader, {
      budget: { maxDepth: 1 },
    });
    expect(limited.modules.map((module) => module.argument)).toEqual([
      "mid",
      "nestbase",
    ]);
    expect(limited.diagnostics).toHaveLength(1);
    expect(limited.diagnostics[0]).toMatchObject({ code: "budget-exceeded" });
    expect(limited.diagnostics[0]?.message).toMatch(/maxDepth 1/);

    // Without the budget the full closure resolves.
    const unlimited = await resolveModuleSet([importRoot], loader, {});
    expect(unlimited.modules.map((module) => module.argument)).toEqual([
      "deep",
      "deeper",
      "mid",
      "nestbase",
    ]);
    expect(unlimited.diagnostics).toEqual([]);

    // Include chains count against the same depth budget.
    const includes = await resolveModuleSet([includeRoot], loader, {
      budget: { maxDepth: 1 },
    });
    expect(includes.submodules.map((submodule) => submodule.argument)).toEqual([
      "part",
    ]);
    expect(includes.diagnostics).toHaveLength(1);
    expect(includes.diagnostics[0]).toMatchObject({ code: "budget-exceeded" });
  });
});
