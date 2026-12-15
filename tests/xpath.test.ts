import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import {
  compileYangXPath,
  createYangFunctionLibrary,
  qualifyYangXPathNodeTests,
} from "../src/internal.js";
import { parseXml } from "./dom.js";
import * as xpathRuntime from "xpath";

describe("browser-compatible YANG XPath 1.0 adapter", () => {
  it("qualifies unprefixed node tests without changing functions, operators or literals", () => {
    expect(
      qualifyYangXPathNodeTests(
        "count(item[@kind='item']) > 0 and child::item",
        "__yang_ns",
      ),
    ).toBe("count(__yang_ns:item[@kind='item']) > 0 and child::__yang_ns:item");
  });

  it("evaluates prefixed and current-module node tests with custom functions", () => {
    const document = parseXml(`<root xmlns="urn:base">
      <value>7</value><foreign xmlns="urn:other"><value>12</value></foreign>
    </root>`);
    const expression = compileYangXPath(
      "number(value) = 7 and count(other:foreign/other:value) = 1 and yang:is-positive(value)",
      "urn:base",
      { other: "urn:other", yang: "urn:yang:functions" },
    );
    expect(expression.qualifiedSource).toContain("__yang_ns:value");
    expect(
      expression.evaluateBoolean({
        node: document.documentElement,
        functions: {
          "is-positive": (_context, value) =>
            Boolean(value && value.numberValue() > 0),
        },
      }),
    ).toBe(true);
  });

  it("keeps unprefixed names bound to the current module namespace", () => {
    const document = parseXml(`<root xmlns="urn:base"><value>1</value>
      <nested xmlns="urn:other"><value>2</value></nested>
    </root>`);
    const expression = compileYangXPath("count(value)", "urn:base");
    expect(expression.evaluateNumber({ node: document.documentElement })).toBe(
      1,
    );
  });

  it("navigates a YANG-shaped data tree with list predicates and relative paths", () => {
    const document =
      parseXml(`<interfaces xmlns="urn:ietf:params:xml:ns:yang:ietf-interfaces">
      <interface><name>eth0</name><enabled>true</enabled></interface>
      <interface><name>eth1</name><enabled>false</enabled></interface>
    </interfaces>`);
    const xpath = compileYangXPath(
      "count(interface[enabled='true']) = 1 and string(interface[enabled='true']/name) = 'eth0'",
      "urn:ietf:params:xml:ns:yang:ietf-interfaces",
    );
    expect(xpath.evaluateBoolean({ node: document.documentElement })).toBe(
      true,
    );
  });

  it("provides the RFC 7950 function library over a compiled schema", async () => {
    const types = parseYang(`module types { yang-version 1.1;
      namespace "urn:types"; prefix t;
      identity interface-type;
      identity ethernetCsmacd { base interface-type; }
      identity subinterface { base interface-type; }
      typedef speed { type enumeration { enum auto { value 0; } enum ten { value 10; } enum hundred { value 100; } } }
      typedef flags { type bits { bit up; bit broadcast { position 2; } bit multicast; } }
      typedef type-ref { type identityref { base interface-type; } }
    }`);
    const interfaces = parseYang(`module interfaces { yang-version 1.1;
      namespace "urn:if"; prefix i; import types { prefix t; }
      container interfaces {
        list interface { key name; leaf name { type string; } leaf type { type t:type-ref; } leaf speed { type t:speed; } leaf flags { type t:flags; } }
        leaf selected { type string; }
      }
    }`);
    const moduleSet = await resolveModuleSet([types, interfaces], {
      async loadModule() {
        return undefined;
      },
    });
    const compiled = compileYangModules(moduleSet);
    const module = interfaces;
    const library = createYangFunctionLibrary({
      schema: compiled,
      module: module.argument,
      prefixModules: { t: "types", y: "types" },
    });

    const document = parseXml(`<interfaces xmlns="urn:if" xmlns:t="urn:types">
      <interface><name>eth0</name><type>types:ethernetCsmacd</type><speed>ten</speed><flags>up broadcast</flags></interface>
      <control>eth0</control>
    </interfaces>`);
    const root = document.documentElement!;
    const evaluate = (expression: string) =>
      compileYangXPath(expression, "urn:if", {
        t: "urn:types",
        yang: "urn:ietf:params:xml:ns:yang:1",
      }).evaluateBoolean({ node: root, functions: library });

    // current() inside a predicate refers to the original context node.
    expect(evaluate("count(interface[name=current()/control]) = 1")).toBe(true);
    // re-match applies an implicitly-anchored XML Schema pattern.
    expect(evaluate("yang:re-match(interface/name, '[a-z]+[0-9]')")).toBe(true);
    expect(evaluate("yang:re-match(interface/name, '[a-z]+')")).toBe(false);
    // derived-from follows the identity hierarchy; derived-from-or-self includes the base itself.
    expect(
      evaluate("yang:derived-from(interface/type, 't:interface-type')"),
    ).toBe(true);
    expect(
      evaluate("yang:derived-from(interface/type, 't:subinterface')"),
    ).toBe(false);
    expect(
      evaluate("yang:derived-from(interface/type, 't:ethernetCsmacd')"),
    ).toBe(false);
    expect(
      evaluate("yang:derived-from-or-self(interface/type, 't:ethernetCsmacd')"),
    ).toBe(true);
    // enum-value resolves declared positions, including implicit numbering and bit positions.
    expect(evaluate("yang:enum-value(interface/speed) = 10")).toBe(true);
    expect(
      evaluate(
        "yang:bit-is-set(interface/flags, 'broadcast') and yang:bit-is-set(interface/flags, 'up')",
      ),
    ).toBe(true);
    expect(evaluate("yang:bit-is-set(interface/flags, 'multicast')")).toBe(
      false,
    );
    // Unsupported patterns fail the expression instead of silently matching.
    expect(() => evaluate("yang:re-match(interface/name, '\\f')")).toThrow();
  });
});

describe("public select and evaluateString", () => {
  it("selects and stringifies through the public path", () => {
    const document = parseXml(
      `<root xmlns="urn:base"><value>1</value><value>2</value></root>`,
    );
    const expression = compileYangXPath("value", "urn:base");
    expect(expression.select({ node: document.documentElement })).toHaveLength(
      2,
    );
    expect(expression.evaluateString({ node: document.documentElement })).toBe(
      "1",
    );
  });
});

describe("virtualRoot transport wrapper arms", () => {
  const JAIL_XML = `<data xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <interfaces xmlns="urn:if">
    <interface><name>eth0</name><enabled>true</enabled></interface>
  </interfaces>
  <graft xmlns="urn:if"><interface><name>grafted</name><enabled>false</enabled></interface></graft>
</data>`;

  function jailFixture() {
    const document = parseXml(JAIL_XML);
    const wrapper = document.documentElement!;
    const jail = wrapper.children[0] as Element;
    return { wrapper, jail };
  }

  it("anchors absolute paths at the wrapper and traverses it upward", () => {
    const { wrapper, jail } = jailFixture();
    const absolute = compileYangXPath(
      "/interfaces/interface[enabled='true']/name",
      "urn:if",
    );
    expect(absolute.evaluateString({ node: jail, virtualRoot: wrapper })).toBe(
      "eth0",
    );
    const upward = compileYangXPath("../graft/interface/name", "urn:if");
    expect(upward.evaluateString({ node: jail, virtualRoot: wrapper })).toBe(
      "grafted",
    );
  });

  it("treats the wrapper as the XPath root", () => {
    const { wrapper, jail } = jailFixture();
    expect(
      compileYangXPath("name(/)", "urn:if").evaluateString({
        node: jail,
        virtualRoot: wrapper,
      }),
    ).toBe("data");
    expect(
      compileYangXPath("count(/*)", "urn:if").evaluateNumber({
        node: jail,
        virtualRoot: wrapper,
      }),
    ).toBe(2);
  });

  it("selects through the manual context with toArray", () => {
    const { wrapper, jail } = jailFixture();
    const nodes = compileYangXPath("//interface", "urn:if").select({
      node: jail,
      virtualRoot: wrapper,
    });
    expect(nodes).toHaveLength(2);
  });

  it("evaluates custom functions through the manual context (record form)", () => {
    const { wrapper, jail } = jailFixture();
    const expression = compileYangXPath(
      "shout(interface/name) = 'ETH0' and flag() and num() = 7 and node()/name = 'eth0'",
      "urn:if",
    );
    expect(
      expression.evaluateBoolean({
        node: jail,
        virtualRoot: wrapper,
        functions: {
          shout: (_context, value) =>
            String(value && value.stringValue()).toUpperCase(),
          flag: () => true,
          num: () => 7,
          node: () => jail,
        },
      }),
    ).toBe(true);
  });

  it("evaluates custom functions through the manual context (function form)", () => {
    const { wrapper, jail } = jailFixture();
    const found = compileYangXPath("shout(interface/name) = 'ETH0'", "urn:if");
    expect(
      found.evaluateBoolean({
        node: jail,
        virtualRoot: wrapper,
        functions: (name) =>
          name === "shout"
            ? (_context, value) =>
                String(value && value.stringValue()).toUpperCase()
            : undefined,
      }),
    ).toBe(true);
    const notFound = compileYangXPath("count(interface) = 1", "urn:if");
    expect(
      notFound.evaluateBoolean({
        node: jail,
        virtualRoot: wrapper,
        functions: () => undefined,
      }),
    ).toBe(true);
  });

  it("falls back to current() in the function form when the library declines", () => {
    const { wrapper, jail } = jailFixture();
    expect(
      compileYangXPath(
        "current()/interface/name = 'eth0'",
        "urn:if",
      ).evaluateBoolean({
        node: jail,
        virtualRoot: wrapper,
        functions: () => undefined,
      }),
    ).toBe(true);
  });

  it("falls back to current() and to built-ins inside the manual context", () => {
    const { wrapper, jail } = jailFixture();
    expect(
      compileYangXPath(
        "current()/interface/name = 'eth0'",
        "urn:if",
      ).evaluateBoolean({
        node: jail,
        virtualRoot: wrapper,
        functions: {},
      }),
    ).toBe(true);
    expect(
      compileYangXPath("count(interface) = 1", "urn:if").evaluateBoolean({
        node: jail,
        virtualRoot: wrapper,
        functions: {},
      }),
    ).toBe(true);
  });

  it("passes library-typed custom-function results through unchanged", () => {
    const { wrapper, jail } = jailFixture();
    // Runtime-verified exports absent from the package typings — same cast as src/xpath/xpath.ts.
    const { XNodeSet, XString, XBoolean, XNumber } =
      xpathRuntime as unknown as {
        XNodeSet: new () => { addArray: (nodes: Node[]) => void };
        XString: new (value: string) => unknown;
        XBoolean: new (value: boolean) => unknown;
        XNumber: new (value: number) => unknown;
      };
    const nodeSet = new XNodeSet();
    nodeSet.addArray([jail]);
    const cases: Array<
      [string, (_context: unknown, _value?: unknown) => unknown]
    > = [
      ["ret() = 'x'", () => new XString("x")],
      ["ret()", () => new XBoolean(true)],
      ["ret() = 3", () => new XNumber(3)],
      ["ret()/interface/name = 'eth0'", () => nodeSet],
    ];
    for (const [expression, ret] of cases) {
      expect(
        compileYangXPath(expression, "urn:if").evaluateBoolean({
          node: jail,
          virtualRoot: wrapper,
          functions: { ret: ret as never },
        }),
      ).toBe(true);
    }
  });

  it("propagates a null or undefined custom-function result as a failure", () => {
    const { wrapper, jail } = jailFixture();
    for (const ret of [() => null, () => undefined]) {
      expect(() =>
        compileYangXPath("ret() = 'x'", "urn:if").evaluateBoolean({
          node: jail,
          virtualRoot: wrapper,
          functions: { ret: ret as never },
        }),
      ).toThrow();
    }
  });

  it("resolves imported prefixes from the merge and DOM prefixes from the node", () => {
    const importedDocument =
      parseXml(`<data xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <jail xmlns="urn:jail" xmlns:ext="urn:ext"><ext:g>b</ext:g></jail>
</data>`);
    const importedWrapper = importedDocument.documentElement!;
    const importedJail = importedWrapper.children[0] as Element;
    expect(
      compileYangXPath("ext:g = 'b'", "urn:jail", {
        ext: "urn:ext",
      }).evaluateBoolean({
        node: importedJail,
        virtualRoot: importedWrapper,
      }),
    ).toBe(true);

    const domDocument =
      parseXml(`<data xmlns="urn:ietf:params:xml:ns:netconf:base:1.0">
  <jail xmlns="urn:jail" xmlns:f="urn:jail"><f:leaf>a</f:leaf></jail>
</data>`);
    const domWrapper = domDocument.documentElement!;
    const domJail = domWrapper.children[0] as Element;
    expect(
      compileYangXPath("f:leaf = 'a'", "urn:jail").evaluateBoolean({
        node: domJail,
        virtualRoot: domWrapper,
      }),
    ).toBe(true);
  });

  it("increments the generated prefix when the expression already mentions it", () => {
    const expression = compileYangXPath(
      "count(item[@x='__yang_ns:foo'])",
      "urn:base",
    );
    expect(expression.qualifiedSource).toContain("__yang_ns1:item");
  });
});
