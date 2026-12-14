import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
  validateDataTree,
} from "../src/index.js";
import { parseXml } from "./dom.js";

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

describe("tree-walk — choice arms", () => {
  it("reports missing-choice for a mandatory choice with no case selected", async () => {
    const schema = await compileModule(`module ch { yang-version 1.1;
      namespace "urn:ch"; prefix c;
      container c {
        choice sel {
          mandatory true;
          case a { leaf la { type string; } }
          case b { leaf lb { type string; } }
        }
      }
    }`);
    const result = validateDataTree(schema, instance(`<c xmlns="urn:ch"/>`));
    expect(result.issues.map((i) => i.code)).toEqual(["missing-choice"]);
  });

  it("stays quiet for a non-mandatory choice with no case selected", async () => {
    const schema = await compileModule(`module ch { yang-version 1.1;
      namespace "urn:ch"; prefix c;
      container c {
        choice sel {
          case a { leaf la { type string; } }
          case b { leaf lb { type string; } }
        }
      }
    }`);
    const result = validateDataTree(schema, instance(`<c xmlns="urn:ch"/>`));
    expect(result.issues).toEqual([]);
  });

  it("goes indeterminate for a mandatory choice gated by when", async () => {
    const schema = await compileModule(`module ch { yang-version 1.1;
      namespace "urn:ch"; prefix c;
      container c {
        leaf flag { type boolean; }
        choice sel {
          mandatory true;
          when "../flag";
          case a { leaf la { type string; } }
        }
      }
    }`);
    const result = validateDataTree(
      schema,
      instance(`<c xmlns="urn:ch"><flag>false</flag></c>`),
    );
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((i) => i.code)).not.toContain("missing-choice");
  });

  it("walks a nested choice inside a case", async () => {
    const schema = await compileModule(`module ch { yang-version 1.1;
      namespace "urn:ch"; prefix c;
      container c {
        choice outer {
          case a {
            choice inner {
              mandatory true;
              case ia { leaf lia { type string; } }
              case ib { leaf lib { type string; } }
            }
          }
          case b { leaf lb { type string; } }
        }
      }
    }`);
    // Nothing selected: outer inactive, inner walked with enforce=false.
    const quiet = validateDataTree(schema, instance(`<c xmlns="urn:ch"/>`));
    expect(quiet.issues).toEqual([]);
    // Inner case selected: outer active, inner walked with enforce=true.
    const selected = validateDataTree(
      schema,
      instance(`<c xmlns="urn:ch"><lib>y</lib></c>`),
    );
    expect(selected.issues).toEqual([]);
    // Outer selected via case a but inner mandatory member absent.
    const innerMissing = validateDataTree(
      schema,
      instance(`<c xmlns="urn:ch"><lb>x</lb></c>`),
    );
    // lb belongs to case b, not case a — outer is active via b.
    expect(innerMissing.status).not.toBe("invalid");
  });
});

describe("tree-walk — when arms", () => {
  it("allows an absent when-gated node whose probe is unmet", async () => {
    const schema = await compileModule(`module w { yang-version 1.1;
      namespace "urn:w"; prefix w;
      container c {
        leaf flag { type boolean; }
        leaf gated { type string; mandatory true; when "../flag = 'true'"; }
      }
    }`);
    const result = validateDataTree(
      schema,
      instance(`<c xmlns="urn:w"><flag>false</flag></c>`),
    );
    expect(result.issues).toEqual([]);
  });

  it("reports missing-mandatory for an absent when-gated node whose probe is met", async () => {
    const schema = await compileModule(`module w { yang-version 1.1;
      namespace "urn:w"; prefix w;
      container c {
        leaf flag { type boolean; }
        leaf gated { type string; mandatory true; when "../flag = 'true'"; }
      }
    }`);
    const result = validateDataTree(
      schema,
      instance(`<c xmlns="urn:w"><flag>true</flag></c>`),
    );
    expect(result.issues.map((i) => i.code)).toEqual(["missing-mandatory"]);
  });

  it("reports when-unexpected-node for a present node whose when is false", async () => {
    const schema = await compileModule(`module w { yang-version 1.1;
      namespace "urn:w"; prefix w;
      container c {
        leaf flag { type boolean; }
        leaf gated { type string; when "../flag = 'true'"; }
      }
    }`);
    const result = validateDataTree(
      schema,
      instance(`<c xmlns="urn:w"><flag>false</flag><gated>x</gated></c>`),
    );
    expect(result.issues.map((i) => i.code)).toContain("when-unexpected-node");
  });
});

describe("tree-walk — container / descendant arms", () => {
  it("enforces mandatory descendants of an absent presence-less container", async () => {
    const schema = await compileModule(`module cv { yang-version 1.1;
      namespace "urn:cv"; prefix c;
      container top {
        container gate {
          leaf req { type string; mandatory true; }
        }
      }
    }`);
    const result = validateDataTree(schema, instance(`<top xmlns="urn:cv"/>`));
    expect(result.issues.map((i) => i.code)).toContain("missing-mandatory");
  });

  it("skips descendant verdicts for an absent presence-bearing container", async () => {
    const schema = await compileModule(`module cv { yang-version 1.1;
      namespace "urn:cv"; prefix c;
      container top {
        container gate {
          presence "yes";
          leaf req { type string; mandatory true; }
        }
      }
    }`);
    const result = validateDataTree(schema, instance(`<top xmlns="urn:cv"/>`));
    expect(result.issues).toEqual([]);
  });

  it("skips descendant verdicts for a when-gated container", async () => {
    const schema = await compileModule(`module cv { yang-version 1.1;
      namespace "urn:cv"; prefix c;
      container top {
        leaf flag { type boolean; }
        container gate {
          when "../flag = 'true'";
          leaf req { type string; mandatory true; }
        }
      }
    }`);
    const result = validateDataTree(
      schema,
      instance(`<top xmlns="urn:cv"><flag>true</flag></top>`),
    );
    expect(result.issues).toEqual([]);
  });

  it("reports a mandatory choice descendant as missing-choice", async () => {
    const schema = await compileModule(`module cv { yang-version 1.1;
      namespace "urn:cv"; prefix c;
      container top {
        container gate {
          choice sel {
            mandatory true;
            case a { leaf la { type string; } }
          }
        }
      }
    }`);
    const result = validateDataTree(schema, instance(`<top xmlns="urn:cv"/>`));
    expect(result.issues.map((i) => i.code)).toContain("missing-choice");
  });

  it("stays quiet for a non-mandatory choice descendant", async () => {
    const schema = await compileModule(`module cv { yang-version 1.1;
      namespace "urn:cv"; prefix c;
      container top {
        container gate {
          choice sel {
            case a { leaf la { type string; } }
          }
        }
      }
    }`);
    const result = validateDataTree(schema, instance(`<top xmlns="urn:cv"/>`));
    expect(result.issues).toEqual([]);
  });

  it("goes indeterminate for a mandatory when-gated choice descendant", async () => {
    const schema = await compileModule(`module cv { yang-version 1.1;
      namespace "urn:cv"; prefix c;
      container top {
        leaf flag { type boolean; }
        container gate {
          choice sel {
            mandatory true;
            when "../flag = 'true'";
            case a { leaf la { type string; } }
          }
        }
      }
    }`);
    const result = validateDataTree(
      schema,
      instance(`<top xmlns="urn:cv"><flag>false</flag></top>`),
    );
    expect(result.status).toBe("indeterminate");
  });

  it("skips state descendants when includeState is false", async () => {
    const schema = await compileModule(`module cv { yang-version 1.1;
      namespace "urn:cv"; prefix c;
      container top {
        container gate {
          leaf state { type string; config false; mandatory true; }
        }
      }
    }`);
    const skipped = validateDataTree(
      schema,
      instance(`<top xmlns="urn:cv"/>`),
      { includeState: false },
    );
    expect(skipped.issues).toEqual([]);
    const enforced = validateDataTree(
      schema,
      instance(`<top xmlns="urn:cv"/>`),
    );
    expect(enforced.issues.map((i) => i.code)).toContain("missing-mandatory");
  });
});

describe("tree-walk — unique arms", () => {
  it("skips entries whose prefixed unique leaf is absent", async () => {
    const schema = compileYangModules(
      await resolveModuleSet(
        [
          parseYang(`module other { yang-version 1.1;
            namespace "urn:other"; prefix o;
            leaf model { type string; }
          }`),
          parseYang(`module main { yang-version 1.1;
            import other { prefix o; }
            namespace "urn:main"; prefix m;
            container top {
              list item {
                unique "o:a/b";
                leaf model { type string; }
              }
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
    expect(schema.diagnostics).toEqual([]);
    const result = validateDataTree(
      schema,
      instance(
        `<top xmlns="urn:main"><item><model>m</model></item><item><model>m</model></item></top>`,
      ),
    );
    // The prefixed step never matches (entries carry urn:main leaves), so no
    // unique-violation is reported.
    expect(result.issues.map((i) => i.code)).not.toContain("unique-violation");
  });
});

describe("tree-walk — cancellation", () => {
  it("stops the walk when the deadline is spent", async () => {
    const schema = await compileModule(`module cc { yang-version 1.1;
      namespace "urn:cc"; prefix c;
      container c { leaf v { type string; } }
    }`);
    const result = validateDataTree(
      schema,
      instance(`<c xmlns="urn:cc"><v>x</v></c>`),
      { deadlineMs: 0 },
    );
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((i) => i.code)).toContain("cancelled");
  });

  it("yields a cancelled issue for an aborted signal", async () => {
    const schema = await compileModule(`module cc { yang-version 1.1;
      namespace "urn:cc"; prefix c;
      container c { leaf v { type string; } }
    }`);
    const controller = new AbortController();
    controller.abort();
    const result = validateDataTree(
      schema,
      instance(`<c xmlns="urn:cc"><v>x</v></c>`),
      { signal: controller.signal },
    );
    expect(result.status).toBe("indeterminate");
    expect(result.issues.map((i) => i.code)).toContain("cancelled");
  });
});
