import { describe, expect, it } from "vitest";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
} from "../src/index.js";
import {
  compileYangXPath,
  createYangFunctionLibrary,
  createLeafrefResolver,
  leafrefPathLayerOf,
  leafrefPathStatementOf,
  xmlNamespaceForPrefix,
} from "../src/internal.js";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
  YangStatement,
} from "../src/internal.js";
import { parseXml, findNode } from "./dom.js";

const loc = { offset: 0, line: 1, column: 1 };

function stmt(
  keyword: string,
  argument?: string,
  children: YangStatement[] = [],
): YangStatement {
  const statement: YangStatement = { keyword, children, location: loc };
  if (argument !== undefined) {
    statement.argument = argument;
  }
  return statement;
}

function schemaNode(
  overrides: Partial<CompiledSchemaNode> & { module: string },
): CompiledSchemaNode {
  return {
    kind: "leaf",
    name: "ref",
    namespace: "urn:app",
    declaredIn: overrides.module,
    path: "/device/ref",
    config: false,
    keys: [],
    typedefChain: [],
    typedefChainModules: [],
    must: [],
    whenConstraints: [],
    whenHolders: [],
    ifFeatures: [],
    featureRequirements: [],
    properties: {},
    deviations: [],
    source: stmt("leaf", "ref"),
    children: [],
    ...overrides,
  };
}

function emptySchema(modules: YangStatement[] = []): CompiledYangSchema {
  return {
    roots: [],
    operations: [],
    identities: [],
    diagnostics: [],
    modules: modules as never,
    submodules: [],
    mountPoints: {},
  };
}

async function compile(source: string) {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet);
}

const realisticSrc = `module app { yang-version 1.1;
  namespace "urn:app"; prefix a;
  identity interface-type;
  identity ethernetCsmacd { base interface-type; }
  typedef speed { type enumeration { enum auto { value 0; } enum ten { value 10; } } }
  typedef flags { type bits { bit up; bit broadcast { position 2; } bit multicast; } }
  typedef type-ref { type identityref { base interface-type; } }
  typedef ref-typedef { type leafref { path "../name"; } }
  container device {
    leaf name { type string; }
    leaf ref { type ref-typedef; }
    leaf kind { type type-ref; }
    leaf speed { type speed; }
    leaf flags { type flags; }
    list interfaces { key name;
      leaf name { type string; }
    }
    leaf target { type instance-identifier; }
  }
}`;

const realisticDoc = `<device xmlns="urn:app" xmlns:a="urn:app"><name>dev</name><ref>dev</ref><kind>ethernetCsmacd</kind><speed>ten</speed><flags>up broadcast</flags><interfaces><interface><name>eth0</name></interface></interfaces><target>/a:device[a:name='dev']</target></device>`;

async function realisticSetup(docXml = realisticDoc) {
  const schema = await compile(realisticSrc);
  const document = parseXml(docXml);
  const root = document.documentElement!;
  const library = createYangFunctionLibrary({
    schema,
    module: "app",
    prefixModules: { a: "app", y: "app" },
  });
  const evaluate = (expression: string) =>
    compileYangXPath(expression, "urn:app", {
      a: "urn:app",
      yang: "urn:ietf:params:xml:ns:yang:1",
    }).evaluateBoolean({ node: root, functions: library });
  return { schema, document, root, library, evaluate };
}

describe("leafrefPathLayerOf / leafrefPathStatementOf", () => {
  it("returns undefined for non-leafref nodes", () => {
    expect(
      leafrefPathLayerOf(schemaNode({ module: "app", resolvedType: "string" })),
    ).toBeUndefined();
    expect(
      leafrefPathStatementOf(
        schemaNode({ module: "app", resolvedType: "string" }),
      ),
    ).toBeUndefined();
  });

  it("falls back to the typedef layer when the node carries no own type", () => {
    const typedef = stmt("typedef", "ref-typedef", [
      stmt("type", "leafref", [stmt("path", "../name")]),
    ]);
    const node = schemaNode({
      module: "app",
      resolvedType: "leafref",
      typedefChain: [typedef],
      typedefChainModules: ["types"],
    });
    const layer = leafrefPathLayerOf(node);
    expect(layer?.module).toBe("types");
    expect(layer?.layer.argument).toBe("leafref");
  });

  it("skips typedefs that carry no type statement", () => {
    const typedef = stmt("typedef", "bare", []);
    const node = schemaNode({
      module: "app",
      resolvedType: "leafref",
      typedefChain: [typedef],
      typedefChainModules: ["types"],
    });
    expect(leafrefPathLayerOf(node)).toBeUndefined();
  });

  it("falls back to the node module when the typedef chain module is missing", () => {
    const typedef = stmt("typedef", "ref-typedef", [
      stmt("type", "leafref", [stmt("path", "../name")]),
    ]);
    const node = schemaNode({
      module: "app",
      resolvedType: "leafref",
      typedefChain: [typedef],
      typedefChainModules: [],
    });
    expect(leafrefPathLayerOf(node)?.module).toBe("app");
  });
});

describe("createLeafrefResolver", () => {
  it("returns undefined when the node has no leafref layer", () => {
    const resolver = createLeafrefResolver(emptySchema());
    expect(
      resolver(
        schemaNode({ module: "app", resolvedType: "string" }),
        parseXml("<x/>").documentElement!,
      ),
    ).toBeUndefined();
  });

  it("returns undefined when the leafref layer carries no path argument", () => {
    const node = schemaNode({
      module: "app",
      resolvedType: "leafref",
      type: stmt("type", "leafref", []),
    });
    expect(
      createLeafrefResolver(emptySchema())(
        node,
        parseXml("<x/>").documentElement!,
      ),
    ).toBeUndefined();
  });

  it("falls back to the node module when the declaring module is absent from the schema", async () => {
    const { schema, root } = await realisticSetup();
    // The typedef declares the path in a module absent from the schema, so
    // the owner falls back to the node module ("app").
    const typedef = stmt("typedef", "ref-typedef", [
      stmt("type", "leafref", [stmt("path", "../name")]),
    ]);
    const forced = schemaNode({
      module: "app",
      declaredIn: "app",
      resolvedType: "leafref",
      typedefChain: [typedef],
      typedefChainModules: ["ghost"],
    });
    const element = root.getElementsByTagName("ref")[0] as Element;
    const resolver = createLeafrefResolver(schema);
    const resolved = resolver(forced, element);
    expect(resolved?.map((node) => (node as Element).localName)).toEqual([
      "name",
    ]);
  });

  it("returns undefined when neither declaring nor node module is present", () => {
    const node = schemaNode({
      module: "ghost",
      declaredIn: "ghost",
      resolvedType: "leafref",
      type: stmt("type", "leafref", [stmt("path", "../name")]),
    });
    expect(
      createLeafrefResolver(emptySchema())(
        node,
        parseXml("<x/>").documentElement!,
      ),
    ).toBeUndefined();
  });

  it("returns undefined when the owner carries no namespace and the path cannot compile", () => {
    const owner = stmt("module", "app", []);
    const schema = emptySchema([owner]);
    const node = schemaNode({
      module: "app",
      declaredIn: "app",
      resolvedType: "leafref",
      type: stmt("type", "leafref", [stmt("path", "../name[")]),
    });
    expect(
      createLeafrefResolver(schema)(node, parseXml("<x/>").documentElement!),
    ).toBeUndefined();
  });

  it("resolves through the virtualRoot option without disturbing the filtered result", async () => {
    const { schema, root } = await realisticSetup();
    const device = findNode(schema.roots, "device")!;
    const refNode = device.children.find((child) => child.name === "ref")!;
    const element = root.getElementsByTagName("ref")[0] as Element;
    const resolver = createLeafrefResolver(schema, { virtualRoot: root });
    const resolved = resolver(refNode, element);
    expect(resolved?.map((node) => (node as Element).localName)).toEqual([
      "name",
    ]);
  });
});

describe("library defensive arms", () => {
  it("throws when a string argument is missing", async () => {
    const { library, root } = await realisticSetup();
    expect(() =>
      library["re-match"]!(
        { contextNode: root },
        undefined as never,
        { stringValue: () => "x" } as never,
      ),
    ).toThrow(/missing an argument/);
  });

  it("throws when a node-set argument is missing", async () => {
    const { library, root } = await realisticSetup();
    expect(() =>
      library["deref"]!({ contextNode: root }, undefined as never),
    ).toThrow(/missing an argument/);
  });

  it("accepts toArray and first wrappers and rejects shapeless ones", async () => {
    const { library, root } = await realisticSetup();
    const refEl = root.getElementsByTagName("ref")[0] as Element;
    const viaToArray = library["deref"]!({ contextNode: root }, {
      toArray: () => [refEl],
    } as never) as Node[];
    expect(viaToArray.map((node) => (node as Element).localName)).toEqual([
      "name",
    ]);
    const viaFirst = library["deref"]!({ contextNode: root }, {
      first: () => refEl,
    } as never) as Node[];
    expect(viaFirst.map((node) => (node as Element).localName)).toEqual([
      "name",
    ]);
    const shapeless = library["deref"]!(
      { contextNode: root },
      {} as never,
    ) as Node[];
    expect(shapeless).toEqual([]);
  });

  it("returns an empty set for non-element deref targets", async () => {
    const { library, root } = await realisticSetup();
    const nameEl = root.getElementsByTagName("name")[0]!;
    const textNode = nameEl.firstChild!;
    const result = library["deref"]!({ contextNode: root }, {
      toArray: () => [textNode],
    } as never) as Node[];
    expect(result).toEqual([]);
  });

  it("returns an empty set for elements the schema cannot place", () => {
    const library = createYangFunctionLibrary({
      schema: emptySchema(),
      module: "ghost",
    });
    const foreign = parseXml(
      `<other xmlns="urn:other"><x>1</x></other>`,
    ).getElementsByTagName("x")[0] as Element;
    const result = library["deref"]!({ contextNode: foreign }, {
      toArray: () => [foreign],
    } as never) as Node[];
    expect(result).toEqual([]);
  });
});

describe("derived-from / derived-from-or-self arms", () => {
  it("rejects non-element members", async () => {
    const { library, root } = await realisticSetup();
    const nameEl = root.getElementsByTagName("name")[0]!;
    const textNode = nameEl.firstChild!;
    expect(
      library["derived-from"]!(
        { contextNode: root },
        { toArray: () => [textNode] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(false);
    expect(
      library["derived-from-or-self"]!(
        { contextNode: root },
        { toArray: () => [textNode] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(false);
  });

  it("rejects members whose schema node is not an identityref", async () => {
    const { library, root } = await realisticSetup();
    const speedEl = root.getElementsByTagName("speed")[0] as Element;
    expect(
      library["derived-from"]!(
        { contextNode: root },
        { toArray: () => [speedEl] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(false);
    expect(
      library["derived-from-or-self"]!(
        { contextNode: root },
        { toArray: () => [speedEl] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(false);
  });

  it("rejects identityref members whose qualified value cannot be resolved", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app"><name>dev</name><kind>zzz:foo</kind></device>`,
    );
    const kindEl = root.getElementsByTagName("kind")[0] as Element;
    expect(
      library["derived-from"]!(
        { contextNode: root },
        { toArray: () => [kindEl] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(false);
    expect(
      library["derived-from-or-self"]!(
        { contextNode: root },
        { toArray: () => [kindEl] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(false);
  });

  it("filters prefixed bases whose prefix is neither bound nor mapped", async () => {
    const { library, root } = await realisticSetup();
    const kindEl = root.getElementsByTagName("kind")[0] as Element;
    expect(
      library["derived-from"]!(
        { contextNode: root },
        { toArray: () => [kindEl] } as never,
        { stringValue: () => "x:interface-type" } as never,
      ),
    ).toBe(false);
  });

  it("resolves XML-prefixed identityref values through the document bindings", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app" xmlns:a="urn:app"><name>dev</name><kind>a:ethernetCsmacd</kind></device>`,
    );
    const kindEl = root.getElementsByTagName("kind")[0] as Element;
    expect(
      library["derived-from"]!(
        { contextNode: root },
        { toArray: () => [kindEl] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(true);
  });

  it("resolves prefixed identityref values through the prefix map when unbound in the document", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app"><name>dev</name><kind>y:ethernetCsmacd</kind></device>`,
    );
    const kindEl = root.getElementsByTagName("kind")[0] as Element;
    expect(
      library["derived-from"]!(
        { contextNode: root },
        { toArray: () => [kindEl] } as never,
        { stringValue: () => "app:interface-type" } as never,
      ),
    ).toBe(true);
  });

  it("rejects unprefixed identityref values when the library module is absent", () => {
    const library = createYangFunctionLibrary({
      schema: emptySchema(),
      module: "ghost",
    });
    const document = parseXml(
      `<device xmlns="urn:app"><interfaces><interface><kind>ethernetCsmacd</kind></interface></interfaces></device>`,
    );
    const kindEl = document.getElementsByTagName("kind")[0] as Element;
    expect(
      library["derived-from"]!(
        { contextNode: document.documentElement! },
        { toArray: () => [kindEl] } as never,
        { stringValue: () => "ghost:interface-type" } as never,
      ),
    ).toBe(false);
  });
});

describe("enum-value arms", () => {
  it("returns NaN for non-element targets", async () => {
    const { library, root } = await realisticSetup();
    const nameEl = root.getElementsByTagName("name")[0]!;
    const textNode = nameEl.firstChild!;
    expect(
      Number.isNaN(
        library["enum-value"]!({ contextNode: root }, {
          toArray: () => [textNode],
        } as never) as number,
      ),
    ).toBe(true);
  });

  it("returns NaN for elements the schema cannot place", async () => {
    const { library } = await realisticSetup();
    const foreign = parseXml(
      `<other xmlns="urn:other"><x>1</x></other>`,
    ).getElementsByTagName("x")[0] as Element;
    expect(
      Number.isNaN(
        library["enum-value"]!({ contextNode: foreign }, {
          toArray: () => [foreign],
        } as never) as number,
      ),
    ).toBe(true);
  });

  it("returns NaN when the member is absent from the enumeration type", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app"><name>dev</name><speed>hundred</speed></device>`,
    );
    const speedEl = root.getElementsByTagName("speed")[0] as Element;
    expect(
      Number.isNaN(
        library["enum-value"]!({ contextNode: root }, {
          toArray: () => [speedEl],
        } as never) as number,
      ),
    ).toBe(true);
  });
});

describe("bit-is-set arms", () => {
  it("throws for bits not uniquely defined in the schema", async () => {
    const { evaluate } = await realisticSetup();
    expect(() => evaluate("yang:bit-is-set(flags, 'nonexistent')")).toThrow(
      /not uniquely defined/,
    );
  });
});

describe("instance-identifier arms", () => {
  it("returns an empty set for blank expressions", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app"><name>dev</name><target>   </target></device>`,
    );
    const targetEl = root.getElementsByTagName("target")[0] as Element;
    expect(
      library["deref"]!({ contextNode: root }, {
        toArray: () => [targetEl],
      } as never),
    ).toEqual([]);
  });

  it("returns an empty set for oversized expressions", async () => {
    const big = `/a:device[a:name='${"x".repeat(16_400)}']`;
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app" xmlns:a="urn:app"><name>dev</name><target>${big}</target></device>`,
    );
    const targetEl = root.getElementsByTagName("target")[0] as Element;
    expect(
      library["deref"]!({ contextNode: root }, {
        toArray: () => [targetEl],
      } as never),
    ).toEqual([]);
  });

  it("returns an empty set when the expression cannot compile", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app"><name>dev</name><target>///</target></device>`,
    );
    const targetEl = root.getElementsByTagName("target")[0] as Element;
    expect(
      library["deref"]!({ contextNode: root }, {
        toArray: () => [targetEl],
      } as never),
    ).toEqual([]);
  });

  it("resolves through the nearest namespace binding when prefixes repeat", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app" xmlns:r="urn:wrong"><name>dev</name><target xmlns:r="urn:app">/r:device[r:name='dev']</target></device>`,
    );
    const targetEl = root.getElementsByTagName("target")[0] as Element;
    const result = library["deref"]!({ contextNode: root }, {
      toArray: () => [targetEl],
    } as never) as Node[];
    expect(result.map((node) => (node as Element).localName)).toEqual([
      "device",
    ]);
  });

  it("ignores non-namespace attributes while collecting bindings", async () => {
    const { library, root } = await realisticSetup(
      `<device xmlns="urn:app" xmlns:a="urn:app" priority="high"><name>dev</name><target>/a:device[a:name='dev']</target></device>`,
    );
    const targetEl = root.getElementsByTagName("target")[0] as Element;
    const result = library["deref"]!({ contextNode: root }, {
      toArray: () => [targetEl],
    } as never) as Node[];
    expect(result.map((node) => (node as Element).localName)).toEqual([
      "device",
    ]);
  });

  it("clears the compile cache once it fills", async () => {
    const { library, root } = await realisticSetup();
    for (let index = 0; index < 513; index++) {
      const expression = `/a:device[a:name='n${index}']`;
      const clone = parseXml(
        `<device xmlns="urn:app" xmlns:a="urn:app"><target>${expression}</target></device>`,
      ).getElementsByTagName("target")[0] as Element;
      expect(
        library["deref"]!({ contextNode: root }, {
          toArray: () => [clone],
        } as never),
      ).toEqual([]);
    }
  });
});

describe("xmlNamespaceForPrefix", () => {
  it("walks from a non-element node up to the nearest binding", async () => {
    const { root } = await realisticSetup();
    const nameEl = root.getElementsByTagName("name")[0]!;
    const textNode = nameEl.firstChild!;
    expect(xmlNamespaceForPrefix(textNode, "a")).toBe("urn:app");
    expect(xmlNamespaceForPrefix(nameEl, "a")).toBe("urn:app");
    expect(xmlNamespaceForPrefix(nameEl, "")).toBe("urn:app");
  });
});
