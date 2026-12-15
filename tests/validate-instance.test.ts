import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
  validateDataTree,
} from "../src/index.js";
import { parseXml } from "./dom.js";
import {
  parseInstanceIdentifier,
  resolvesInstanceIdentifier,
  validateInstanceIdentifierSchema,
} from "../src/validation/instance-identifier.js";

const instance = (xml: string) => parseXml(xml);

async function compileModule(text: string) {
  const schema = compileYangModules(
    await resolveModuleSet([parseYang(text)], {
      async loadModule() {
        return undefined;
      },
    }),
  );
  expect(schema.diagnostics).toEqual([]);
  return schema;
}

describe("data-tree structural validation", () => {
  it("validates list keys, uniqueness and cardinality", async () => {
    const schema = await compileModule(`module devices { yang-version 1.1;
      namespace "urn:devices"; prefix d;
      container devices {
        list device {
          key "name";
          unique "model";
          leaf name { type string; }
          leaf model { type string; }
        }
      }
    }`);
    const tree = `<devices xmlns="urn:devices">`;
    const body = (name: string, model: string) =>
      `<device><name>${name}</name><model>${model}</model></device>`;

    expect(
      validateDataTree(
        schema,
        instance(`${tree}${body("a", "m1")}${body("b", "m2")}</devices>`),
      ),
    ).toMatchObject({ status: "valid", issues: [] });
    const duplicateKey = validateDataTree(
      schema,
      instance(`${tree}${body("a", "m1")}${body("a", "m2")}</devices>`),
    );
    expect(duplicateKey.issues.map((item) => item.code)).toEqual([
      "duplicate-key",
    ]);
    const duplicateUnique = validateDataTree(
      schema,
      instance(`${tree}${body("a", "m1")}${body("b", "m1")}</devices>`),
    );
    expect(duplicateUnique.issues.map((item) => item.code)).toEqual([
      "unique-violation",
    ]);
    const missingKey = validateDataTree(
      schema,
      instance(`${tree}<device><model>m</model></device></devices>`),
    );
    expect(missingKey.issues.map((item) => item.code)).toEqual(["missing-key"]);
  });

  it("validates mandatory nodes, min/max-elements and duplicates", async () => {
    const schema = await compileModule(`module orders { yang-version 1.1;
      namespace "urn:orders"; prefix o;
      container order {
        leaf id { type string; mandatory true; }
        leaf-list tag { type string; min-elements 1; max-elements 2; }
        container note;
        leaf note2 { type string; }
      }
    }`);
    const ok = validateDataTree(
      schema,
      instance(
        `<order xmlns="urn:orders"><id>x</id><tag>t</tag><note/><note2/></order>`,
      ),
    );
    expect(ok).toMatchObject({ status: "valid", issues: [] });

    const invalid = validateDataTree(
      schema,
      instance(`<order xmlns="urn:orders"><note/><note2/></order>`),
    );
    expect(invalid.issues.map((item) => item.code)).toEqual([
      "missing-mandatory",
      "too-few-elements",
    ]);
    expect(invalid.status).toBe("invalid");

    const tooMany = validateDataTree(
      schema,
      instance(
        `<order xmlns="urn:orders"><id>x</id><tag>1</tag><tag>2</tag><tag>3</tag></order>`,
      ),
    );
    expect(tooMany.issues.map((item) => [item.code, item.path])).toEqual([
      ["too-many-elements", "/order/tag"],
    ]);

    const duplicated = validateDataTree(
      schema,
      instance(`<order xmlns="urn:orders"><id>x</id><id>y</id></order>`),
    );
    expect(duplicated.issues.map((item) => item.code)).toEqual([
      "too-many-elements",
      "too-few-elements",
    ]);
  });

  it("validates instance-identifier syntax and resolution", async () => {
    const schema = await compileModule(`module refs { yang-version 1.1;
      namespace "urn:refs"; prefix r;
      container refs {
        leaf positional { config false; type instance-identifier; }
        leaf config-ref { type instance-identifier; }
        list unkeyed { config false; leaf value { type string; } }
        leaf-list tags { type string; }
        list pair { key "name slot"; leaf name { type string; } leaf slot { type string; } }
        list item {
          key name; leaf name { type string; }
          leaf target { type instance-identifier; }
          leaf free { type instance-identifier { require-instance false; } }
        }
      }
    }`);
    const doc = (target: string, free: string) =>
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs" xmlns:o="urn:other"><item><name>a</name><target>${target}</target><free>${free}</free></item></refs>`,
      );

    const valid = validateDataTree(
      schema,
      doc("/r:refs/r:item[r:name='a']", "/r:refs/r:unkeyed[3]"),
    );
    expect(valid.issues).toEqual([]);

    const dangling = validateDataTree(
      schema,
      doc("/r:refs/r:item[r:name='missing']", "/r:refs/r:unkeyed[3]"),
    );
    expect(dangling.issues.map((item) => item.code)).toEqual([
      "instance-identifier-dangling",
    ]);

    const invalid = validateDataTree(
      schema,
      doc("refs/item", "count(/refs/item)"),
    );
    expect(invalid.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
      "instance-identifier-invalid",
    ]);

    const wrongNamespace = validateDataTree(
      schema,
      doc("/o:refs/o:item[o:name='a']", "/r:refs/r:unkeyed[3]"),
    );
    expect(wrongNamespace.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const wrongPredicateNamespace = validateDataTree(
      schema,
      doc("/r:refs/r:item[o:name='a']", "/r:refs/r:unkeyed[3]"),
    );
    expect(wrongPredicateNamespace.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const unboundPrefix = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs"><item><name>a</name><target>/x:refs/x:item</target><free>/x:missing</free></item></refs>`,
      ),
    );
    expect(unboundPrefix.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
      "instance-identifier-invalid",
    ]);

    const emptyFreeForm = validateDataTree(
      schema,
      doc("/r:refs/r:item[r:name='a']", " "),
    );
    expect(emptyFreeForm.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const positional = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:unkeyed[2]</positional><unkeyed><value>a</value></unkeyed><unkeyed><value>b</value></unkeyed></refs>`,
      ),
    );
    expect(positional.issues).toEqual([]);

    const leafListValue = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:tags[.='x']</positional><tags>x</tags></refs>`,
      ),
    );
    expect(leafListValue.issues).toEqual([]);

    const missingListKey = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:item</positional><item><name>a</name></item></refs>`,
      ),
    );
    expect(missingListKey.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const incompleteMultiKey = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:pair[r:name='a']</positional></refs>`,
      ),
    );
    expect(incompleteMultiKey.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const completeMultiKey = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:pair[r:name='a'][r:slot='1']</positional><pair><name>a</name><slot>1</slot></pair></refs>`,
      ),
    );
    expect(completeMultiKey.issues).toEqual([]);

    const configToState = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><config-ref>/r:refs/r:unkeyed[1]</config-ref><item><name>a</name></item><unkeyed><value>state</value></unkeyed></refs>`,
      ),
    );
    expect(configToState.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const positionOnKeyedList = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:item[1]</positional></refs>`,
      ),
    );
    expect(positionOnKeyedList.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const predicateOnLeaf = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:item[r:name='a']/r:name[.='a']</positional></refs>`,
      ),
    );
    expect(predicateOnLeaf.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const missingPosition = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:unkeyed[3]</positional><unkeyed><value>a</value></unkeyed><unkeyed><value>b</value></unkeyed></refs>`,
      ),
    );
    expect(missingPosition.issues.map((item) => item.code)).toEqual([
      "instance-identifier-dangling",
    ]);

    const invalidPosition = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:unkeyed[0]</positional></refs>`,
      ),
    );
    expect(invalidPosition.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const incompatiblePredicates = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:unkeyed[1][r:value='a']</positional></refs>`,
      ),
    );
    expect(incompatiblePredicates.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);

    const unquotedKeyValue = validateDataTree(
      schema,
      instance(
        `<refs xmlns="urn:refs" xmlns:r="urn:refs"><positional>/r:refs/r:item[r:name=a]</positional></refs>`,
      ),
    );
    expect(unquotedKeyValue.issues.map((item) => item.code)).toEqual([
      "instance-identifier-invalid",
    ]);
  });

  it("resolves instance-identifiers across top-level roots in a datastore wrapper", async () => {
    const schema = await compileModule(`module roots { yang-version 1.1;
      namespace "urn:roots"; prefix r;
      container alpha { leaf target { type instance-identifier; } }
      container beta { leaf value { type string; } }
    }`);
    const verdict = validateDataTree(
      schema,
      instance(
        `<data xmlns="urn:transport" xmlns:r="urn:roots"><r:alpha><r:target>/r:beta/r:value</r:target></r:alpha><r:beta><r:value>present</r:value></r:beta></data>`,
      ),
    );
    expect(verdict).toMatchObject({ status: "valid", issues: [] });
  });

  it("detects dangling leafrefs and unmet must constraints", async () => {
    const routed = compileYangModules(
      await resolveModuleSet(
        [
          parseYang(`module routing { yang-version 1.1;
      namespace "urn:routing"; prefix r;
      container routing {
        list route { key name; leaf name { type string; } }
        leaf chosen { type leafref { path "../route/name"; } }
        leaf egress { type string; when "../chosen = 'r1'"; }
        leaf strict { type string; must "../chosen = 'r1'"; }
      }
    }`),
        ],
        {
          async loadModule() {
            return undefined;
          },
        },
      ),
    );
    expect(routed.diagnostics).toEqual([]);

    expect(
      validateDataTree(
        routed,
        instance(
          `<routing xmlns="urn:routing"><route><name>r1</name></route><chosen>r1</chosen><strict>s</strict></routing>`,
        ),
      ),
    ).toMatchObject({ status: "valid", issues: [] });

    const dangling = validateDataTree(
      routed,
      instance(
        `<routing xmlns="urn:routing"><route><name>r1</name></route><chosen>missing</chosen></routing>`,
      ),
    );
    expect(dangling.issues.map((item) => [item.code, item.path])).toEqual([
      ["leafref-dangling", "/routing/chosen"],
    ]);

    const must = validateDataTree(
      routed,
      instance(
        `<routing xmlns="urn:routing"><route><name>r2</name></route><chosen>r2</chosen><strict>s</strict></routing>`,
      ),
    );
    expect(must.issues.map((item) => item.code)).toEqual(["must-unmet"]);

    // When-gated mandatory nodes: an unmet when legitimizes absence, a met
    // one makes the missing node an error.
    const conditionalSchema = compileYangModules(
      await resolveModuleSet(
        [
          parseYang(`module schedule { yang-version 1.1;
      namespace "urn:schedule"; prefix s;
      container top {
        leaf chosen { type string; }
        leaf egress { type string; when "../chosen = 'r1'"; mandatory true; }
        leaf broken { type string; must "does-not-exist()"; }
      }
    }`),
        ],
        {
          async loadModule() {
            return undefined;
          },
        },
      ),
    );
    expect(conditionalSchema.diagnostics).toEqual([]);

    const legitimated = validateDataTree(
      conditionalSchema,
      instance(`<top xmlns="urn:schedule"><chosen>r2</chosen></top>`),
    );
    expect(legitimated).toMatchObject({ status: "valid", issues: [] });

    const enforced = validateDataTree(
      conditionalSchema,
      instance(`<top xmlns="urn:schedule"><chosen>r1</chosen></top>`),
    );
    expect(enforced.issues.map((item) => [item.code, item.path])).toEqual([
      ["missing-mandatory", "/top/egress"],
    ]);

    // A must whose expression cannot be evaluated stays indeterminate.
    const unknown = validateDataTree(
      conditionalSchema,
      instance(
        `<top xmlns="urn:schedule"><chosen>r1</chosen><egress>now</egress><broken>s</broken></top>`,
      ),
    );
    expect(unknown.status).toBe("indeterminate");
    expect(unknown.issues).toEqual([]);
  });
});

/** RFC 7950 §9.13 defensive arms: lexical rejection, choice recursion, resolution misses. */
describe("instance-identifier defensive arms", () => {
  const ctx = (namespace: string) =>
    parseXml(`<ctx xmlns:ns="${namespace}"/>`).documentElement!;

  it("rejects identifiers that do not start with a slash", () => {
    const parsed = parseInstanceIdentifier("ns:root", ctx("urn:x"));
    expect(parsed).toEqual({ ok: false, reason: "must start with '/'" });
  });

  it("rejects identifiers with unbalanced brackets", () => {
    const parsed = parseInstanceIdentifier("/ns:root]", ctx("urn:x"));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reason).toMatch(/unbalanced/);
    }
  });

  it("rejects identifiers with an unterminated quote", () => {
    const parsed = parseInstanceIdentifier("/ns:root['v", ctx("urn:x"));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reason).toMatch(/unbalanced/);
    }
  });

  it("rejects a step whose trailing content is not another predicate", () => {
    const parsed = parseInstanceIdentifier(
      "/ns:root[ns:k = 'v']garbage",
      ctx("urn:x"),
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reason).toMatch(/malformed predicate/);
    }
  });

  it("rejects duplicate key predicates on one step", () => {
    const parsed = parseInstanceIdentifier(
      "/ns:root[ns:k = 'a'][ns:k = 'b']",
      ctx("urn:x"),
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reason).toMatch(/duplicate key predicate/);
    }
  });

  it("rejects a predicate key that is not bound in the context", () => {
    const parsed = parseInstanceIdentifier(
      "/ns:root[other:k = 'v']",
      ctx("urn:x"),
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reason).toMatch(/unbound predicate name/);
    }
  });

  it("rejects a positional predicate outside the safe integer range", () => {
    const parsed = parseInstanceIdentifier(
      "/ns:list[99999999999999999999]",
      ctx("urn:x"),
    );
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reason).toMatch(/safe integer range/);
    }
  });

  it("rejects a node name without a prefix", () => {
    const parsed = parseInstanceIdentifier("/nocolon/root", ctx("urn:x"));
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.reason).toMatch(/qualified node name/);
    }
  });

  it("validates steps that descend through a choice", async () => {
    const schema = await compileModule(`module ch { yang-version 1.1;
      namespace "urn:ch"; prefix c;
      container box {
        choice pick {
          case auto { leaf picked-a { type string; } }
          case manual { leaf picked-b { type string; } }
        }
      }
    }`);
    const parsed = parseInstanceIdentifier(
      "/ns:box/ns:picked-a",
      ctx("urn:ch"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        validateInstanceIdentifierSchema(schema, parsed.steps),
      ).toBeUndefined();
    }
  });

  it("validates a list whose key is prefixed", async () => {
    const schema = await compileModule(`module pk { yang-version 1.1;
      namespace "urn:pk"; prefix p;
      list dev { key "p:name"; leaf name { type string; } leaf model { type string; } }
    }`);
    const parsed = parseInstanceIdentifier(
      "/ns:dev[ns:name = 'x']",
      ctx("urn:pk"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        validateInstanceIdentifierSchema(schema, parsed.steps),
      ).toBeUndefined();
    }
  });

  it("rejects equality predicates on a keyless list but accepts one positional predicate", async () => {
    const schema = await compileModule(`module nk { yang-version 1.1;
      namespace "urn:nk"; prefix n;
      list nokey { leaf a { type string; } }
    }`);
    const equality = parseInstanceIdentifier(
      "/ns:nokey[ns:a = 'x']",
      ctx("urn:nk"),
    );
    expect(equality.ok).toBe(true);
    if (equality.ok) {
      expect(validateInstanceIdentifierSchema(schema, equality.steps)).toMatch(
        /without keys/,
      );
    }
    const positional = parseInstanceIdentifier("/ns:nokey[1]", ctx("urn:nk"));
    expect(positional.ok).toBe(true);
    if (positional.ok) {
      expect(
        validateInstanceIdentifierSchema(schema, positional.steps),
      ).toBeUndefined();
    }
  });

  it("rejects a key predicate on a leaf-list", async () => {
    const schema = await compileModule(`module ll { yang-version 1.1;
      namespace "urn:ll"; prefix l;
      container root { leaf-list tag { type string; } }
    }`);
    const parsed = parseInstanceIdentifier(
      "/ns:root/ns:tag[ns:name = 'x']",
      ctx("urn:ll"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(validateInstanceIdentifierSchema(schema, parsed.steps)).toMatch(
        /leaf-list 'tag' requires one value predicate/,
      );
    }
  });

  it("does not resolve a step against an unnamespaced element", async () => {
    const schema = await compileModule(`module lp { yang-version 1.1;
      namespace "urn:lp"; prefix l;
      container root { leaf target { type string; } }
    }`);
    const parsed = parseInstanceIdentifier("/ns:root/ns:target", ctx("urn:lp"));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        resolvesInstanceIdentifier(
          parseXml(`<root><target>v</target></root>`),
          parsed.steps,
          schema,
        ),
      ).toBe(false);
    }
  });

  it("resolves a leaf-list value predicate against matching text", async () => {
    const schema = await compileModule(`module ll { yang-version 1.1;
      namespace "urn:ll"; prefix l;
      container root { leaf-list tag { type string; } }
    }`);
    const parsed = parseInstanceIdentifier(
      "/ns:root/ns:tag[. = 'a']",
      ctx("urn:ll"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        resolvesInstanceIdentifier(
          parseXml(`<root xmlns="urn:ll"><tag>a</tag></root>`),
          parsed.steps,
          schema,
        ),
      ).toBe(true);
    }
  });

  it("does not resolve a leaf-list value predicate against mismatched text", async () => {
    const schema = await compileModule(`module ll { yang-version 1.1;
      namespace "urn:ll"; prefix l;
      container root { leaf-list tag { type string; } }
    }`);
    const parsed = parseInstanceIdentifier(
      "/ns:root/ns:tag[. = 'b']",
      ctx("urn:ll"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        resolvesInstanceIdentifier(
          parseXml(`<root xmlns="urn:ll"><tag>a</tag></root>`),
          parsed.steps,
          schema,
        ),
      ).toBe(false);
    }
  });

  it("rejects an unbound-prefix key as an unresolvable key definition", async () => {
    const schema = compileYangModules(
      await resolveModuleSet(
        [
          parseYang(`module ub { yang-version 1.1;
        namespace "urn:ub"; prefix u;
        list dev { key "zz:name"; leaf name { type string; } leaf model { type string; } }
      }`),
        ],
        {
          async loadModule() {
            return undefined;
          },
        },
      ),
    );
    expect(schema.diagnostics.length).toBeGreaterThan(0);
    const parsed = parseInstanceIdentifier(
      "/ns:dev[ns:name = 'x']",
      ctx("urn:ub"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(validateInstanceIdentifierSchema(schema, parsed.steps)).toMatch(
        /unresolvable key definition/,
      );
    }
  });

  it("rejects a key that is not a direct leaf as an unresolvable key definition", async () => {
    const schema = compileYangModules(
      await resolveModuleSet(
        [
          parseYang(`module cf { yang-version 1.1;
        namespace "urn:cf"; prefix c;
        list dev { key "c"; container c { leaf x { type string; } } leaf model { type string; } }
      }`),
        ],
        {
          async loadModule() {
            return undefined;
          },
        },
      ),
    );
    expect(schema.diagnostics.length).toBeGreaterThan(0);
    const parsed = parseInstanceIdentifier(
      "/ns:dev[ns:c = 'x']",
      ctx("urn:cf"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(validateInstanceIdentifierSchema(schema, parsed.steps)).toMatch(
        /unresolvable key definition/,
      );
    }
  });

  it("resolves a double-quoted leaf-list value predicate", async () => {
    const schema = await compileModule(`module ll { yang-version 1.1;
      namespace "urn:ll"; prefix l;
      container root { leaf-list tag { type string; } }
    }`);
    const parsed = parseInstanceIdentifier(
      '/ns:root/ns:tag[. = "a"]',
      ctx("urn:ll"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        resolvesInstanceIdentifier(
          parseXml(`<root xmlns="urn:ll"><tag>a</tag></root>`),
          parsed.steps,
          schema,
        ),
      ).toBe(true);
    }
  });

  it("resolves a list step when the element carries the matching key", async () => {
    const schema = await compileModule(`module ls { yang-version 1.1;
      namespace "urn:ls"; prefix l;
      container root {
        list dev { key "name"; leaf name { type string; } leaf model { type string; } }
      }
    }`);
    const parsed = parseInstanceIdentifier(
      "/ns:root/ns:dev[ns:name = 'x']/ns:model",
      ctx("urn:ls"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        resolvesInstanceIdentifier(
          parseXml(
            `<root xmlns="urn:ls"><dev><name>x</name><model>m</model></dev></root>`,
          ),
          parsed.steps,
          schema,
        ),
      ).toBe(true);
    }
  });

  it("does not resolve a list step when the element lacks the key leaf", async () => {
    const schema = await compileModule(`module ls { yang-version 1.1;
      namespace "urn:ls"; prefix l;
      container root {
        list dev { key "name"; leaf name { type string; } leaf model { type string; } }
      }
    }`);
    const parsed = parseInstanceIdentifier(
      "/ns:root/ns:dev[ns:name = 'x']/ns:model",
      ctx("urn:ls"),
    );
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(
        resolvesInstanceIdentifier(
          parseXml(`<root xmlns="urn:ls"><dev><model>m</model></dev></root>`),
          parsed.steps,
          schema,
        ),
      ).toBe(false);
    }
  });
});

describe("cancellation and empty-document arms", () => {
  it("returns valid with no issues when the instance has no document element", async () => {
    const schema = await compileModule(`module t { yang-version 1.1;
      namespace "urn:t"; prefix t;
      container c { leaf a { type string; } }
    }`);
    const fake = { documentElement: null } as unknown as Document;
    const result = validateDataTree(schema, fake, {});
    expect(result.status).toBe("valid");
    expect(result.issues).toEqual([]);
  });

  it("yields an indeterminate verdict with a cancelled issue when the signal is already aborted", async () => {
    const schema = await compileModule(`module c { yang-version 1.1;
      namespace "urn:c"; prefix c;
      container root {
        list item { key "name"; leaf name { type string; } }
      }
    }`);
    const tree = parseXml(
      `<root xmlns="urn:c"><item><name>a</name></item><item><name>b</name></item></root>`,
    );
    const result = validateDataTree(schema, tree, {
      signal: AbortSignal.abort(),
    });
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((issue) => issue.code)).toContain("cancelled");
  });
});
