import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  evaluateCandidates,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import { finiteDomainOf } from "../src/internal.js";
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

describe("contextual candidate evaluation", () => {
  it("filters enum candidates against the surrounding data (end-to-end)", async () => {
    const schema = await compileModule(`module probe { yang-version 1.1;
      namespace "urn:probe"; prefix p;
      container session {
        leaf transport {
          type enumeration { enum tcp; enum udp; }
        }
        leaf echo {
          type enumeration { enum ping; enum discard; }
          must "../transport = 'tcp' or . = 'discard'";
        }
      }
    }`);
    const find = (path: string) =>
      schema.roots[0]!.children.find((node) => node.name === path)!;
    expect(finiteDomainOf(find("echo"))).toEqual({
      domain: "enum",
      values: ["ping", "discard"],
    });

    const withTcp = evaluateCandidates(
      schema,
      instance(
        `<session xmlns="urn:probe"><transport>tcp</transport><echo>ping</echo></session>`,
      ),
      "/session/echo",
    );
    expect(withTcp.candidates.map((candidate) => candidate.status)).toEqual([
      "allowed",
      "allowed",
    ]);

    const withUdp = evaluateCandidates(
      schema,
      instance(
        `<session xmlns="urn:probe"><transport>udp</transport><echo>ping</echo></session>`,
      ),
      "/session/echo",
    );
    const ping = withUdp.candidates.find(
      (candidate) => candidate.value === "ping",
    )!;
    expect(ping.status).toBe("blocked");
    expect(ping.reasons[0]!.code).toBe("must-unmet");
    expect(ping.reasons[0]!.source.keyword).toBe("must");
    expect(
      withUdp.candidates.find((candidate) => candidate.value === "discard")!
        .status,
    ).toBe("allowed");
  });

  it("narrows enum candidates through typedef restrictions", async () => {
    const schema = await compileModule(`module kinds { yang-version 1.1;
      namespace "urn:kinds"; prefix k;
      typedef base-mode { type enumeration { enum auto; enum manual; enum hybrid; } }
      typedef half-mode { type base-mode { enum manual; enum hybrid; } }
      container gear {
        leaf mode { type half-mode { enum manual; } }
      }
    }`);
    expect(finiteDomainOf(schema.roots[0]!.children[0]!)).toEqual({
      domain: "enum",
      values: ["manual"],
    });
  });

  it("probes when-gated absent leaves with each candidate", async () => {
    const schema = await compileModule(`module gated { yang-version 1.1;
      namespace "urn:gated"; prefix g;
      leaf active { type boolean; }
      leaf frequency {
        when "../active = 'true'";
        type enumeration { enum slow; enum fast; }
      }
    }`);
    const off = evaluateCandidates(
      schema,
      instance(`<gated xmlns="urn:gated"><active>false</active></gated>`),
      "/frequency",
    );
    expect(off.candidates.map((candidate) => candidate.status)).toEqual([
      "blocked",
      "blocked",
    ]);
    expect(off.candidates[0]!.reasons[0]!.code).toBe("when-unmet");

    const on = evaluateCandidates(
      schema,
      instance(`<gated xmlns="urn:gated"><active>true</active></gated>`),
      "/frequency",
    );
    expect(on.candidates.map((candidate) => candidate.status)).toEqual([
      "allowed",
      "allowed",
    ]);
  });

  it("toggles bits candidates into the requested selection", async () => {
    const schema = await compileModule(`module flags { yang-version 1.1;
      namespace "urn:flags"; prefix f;
      container feature {
        leaf mask {
          type bits { bit alpha; bit beta; }
          must "not(contains(., 'alpha')) or ../enabled = 'true'";
        }
        leaf enabled { type boolean; }
      }
    }`);
    const result = evaluateCandidates(
      schema,
      instance(
        `<feature xmlns="urn:flags"><mask></mask><enabled>true</enabled></feature>`,
      ),
      "/feature/mask",
      { bitsSelection: ["beta"] },
    );
    expect(result.domain).toBe("bits");
    expect(result.candidates.map((candidate) => candidate.value)).toEqual([
      "alpha",
      "beta",
    ]);
    expect(result.candidates.map((candidate) => candidate.status)).toEqual([
      "allowed",
      "allowed",
    ]);

    const disabled = evaluateCandidates(
      schema,
      instance(
        `<feature xmlns="urn:flags"><mask></mask><enabled>false</enabled></feature>`,
      ),
      "/feature/mask",
      { bitsSelection: ["beta"] },
    );
    const alpha = disabled.candidates.find(
      (candidate) => candidate.value === "alpha",
    )!;
    expect(alpha.status).toBe("blocked");
    expect(alpha.reasons[0]!.code).toBe("must-unmet");
    // The probe value was restored after evaluation.
    expect(alpha.reasons[0]!.source.keyword).toBe("must");
  });

  it("keeps candidates indeterminate when a must cannot be evaluated", async () => {
    const schema = await compileModule(`module unsure { yang-version 1.1;
      namespace "urn:unsure"; prefix u;
      leaf level {
        type enumeration { enum low; enum high; }
        must "does-not-exist(.)";
      }
    }`);
    const result = evaluateCandidates(
      schema,
      instance(`<level xmlns="urn:unsure">low</level>`),
      "/level",
    );
    expect(result.candidates.map((candidate) => candidate.status)).toEqual([
      "indeterminate",
      "indeterminate",
    ]);
    expect(result.candidates[0]!.reasons[0]!.code).toBe(
      "constraint-indeterminate",
    );
  });

  it("reports a boolean domain and an empty result for other types", async () => {
    const schema = await compileModule(`module plain { yang-version 1.1;
      namespace "urn:plain"; prefix p;
      leaf on { type boolean; }
      leaf name { type string; }
      container box { leaf inner { type string; } }
    }`);
    const on = evaluateCandidates(
      schema,
      instance(`<on xmlns="urn:plain">true</on>`),
      "/on",
    );
    expect(on.domain).toBe("boolean");
    expect(on.candidates.map((candidate) => candidate.value)).toEqual([
      "true",
      "false",
    ]);
    expect(
      evaluateCandidates(
        schema,
        instance(`<name xmlns="urn:plain">x</name>`),
        "/name",
      ).domain,
    ).toBe("none");
    expect(
      evaluateCandidates(
        schema,
        instance(`<box xmlns="urn:plain"/>`),
        "/box/missing",
      ).domain,
    ).toBe("none");
  });
});

/** Stage 7b P1 (ROADMAP §154): candidate probing must see defaults and respect bits order. */
describe("candidate probing on the accessible tree", () => {
  it("sees declared defaults of absent siblings when probing candidates", async () => {
    const schema = await compileModule(`module cand-defaults { yang-version 1.1;
      namespace "urn:cand"; prefix c;
      container top {
        leaf mode {
          type enumeration { enum auto; enum manual; }
          must "../lanes = '1'";
        }
        leaf lanes { type string; default "1"; }
      }
    }`);
    // lanes is absent from the document: the accessible tree injects its
    // declared default so the must is met for both candidates. Pre-fix the
    // raw clone kept lanes missing and every candidate was blocked.
    const result = evaluateCandidates(
      schema,
      instance(`<top xmlns="urn:cand"><mode>manual</mode></top>`),
      "/top/mode",
    );
    expect(
      result.candidates.map((candidate) => [candidate.value, candidate.status]),
    ).toEqual([
      ["auto", "allowed"],
      ["manual", "allowed"],
    ]);
  });

  it("orders joined bits by bit position, like canonicalFormOf", async () => {
    const schema = await compileModule(`module cand-bits { yang-version 1.1;
      namespace "urn:candbits"; prefix b;
      container flags {
        leaf mask {
          type bits {
            bit alpha { position 2; }
            bit bravo { position 1; }
            bit charlie { position 0; }
          }
          must "current() = 'bravo alpha'";
        }
      }
    }`);
    const result = evaluateCandidates(
      schema,
      instance(`<flags xmlns="urn:candbits"><mask>bravo</mask></flags>`),
      "/flags/mask",
      { bitsSelection: ["bravo"] },
    );
    // Candidate alpha joins the selection as 'bravo alpha' (positions 1, 2);
    // pre-fix the join was alphabetical ('alpha bravo') and the must blocked it.
    const alpha = result.candidates.find(
      (candidate) => candidate.value === "alpha",
    )!;
    expect(alpha.status).toBe("allowed");
    expect(alpha.reasons).toEqual([]);
  });
});

/** Stage 7b P1 (ROADMAP §48 remainder): if-feature on enum/bit values (RFC 7950 §9.6.4/§9.7.4). */
describe("feature-gated enum and bit values", () => {
  const compileWith = async (text: string, features?: string[]) =>
    compileYangModules(
      await resolveModuleSet([parseYang(text)], {
        async loadModule() {
          return undefined;
        },
      }),
      { ...(features ? { enabledFeatures: new Set(features) } : {}) },
    );

  const schemaModule = `module gated-values { yang-version 1.1;
    namespace "urn:gv"; prefix v;
    feature exotic;
    container rack {
      leaf mode {
        type enumeration { enum auto; enum legacy { if-feature exotic; } enum turbo; }
      }
      leaf mask {
        type bits { bit plain { position 0; } bit fancy { position 1; if-feature exotic; } }
      }
    }
  }`;

  it("drops enum values whose if-feature is disabled", async () => {
    const schema = await compileWith(schemaModule, []);
    expect(schema.diagnostics).toEqual([]);
    const leaf = schema.roots
      .find((node) => node.name === "rack")!
      .children.find((node) => node.name === "mode")!;
    // Pre-fix the gated `legacy` value stayed a candidate although `exotic`
    // is disabled.
    expect(finiteDomainOf(leaf).values).toEqual(["auto", "turbo"]);
  });

  it("keeps enum values whose if-feature is enabled", async () => {
    const schema = await compileWith(schemaModule, ["gated-values:exotic"]);
    const leaf = schema.roots
      .find((node) => node.name === "rack")!
      .children.find((node) => node.name === "mode")!;
    expect(finiteDomainOf(leaf).values).toEqual(["auto", "legacy", "turbo"]);
  });

  it("drops bit values whose if-feature is disabled and keeps positions", async () => {
    const schema = await compileWith(schemaModule, []);
    const leaf = schema.roots
      .find((node) => node.name === "rack")!
      .children.find((node) => node.name === "mask")!;
    const domain = finiteDomainOf(leaf);
    // Pre-fix the gated `fancy` bit stayed in the domain.
    expect(domain.values).toEqual(["plain"]);
    expect(domain.positions?.get("plain")).toBe(0);
    // Candidate probing only offers the surviving bits.
    const result = evaluateCandidates(
      schema,
      instance(`<rack xmlns="urn:gv"><mask>plain</mask></rack>`),
      "/rack/mask",
    );
    expect(result.candidates.map((candidate) => candidate.value)).toEqual([
      "plain",
    ]);
  });
});
