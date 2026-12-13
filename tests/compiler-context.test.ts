import { describe, expect, it } from "vitest";
import {
  createCompilerContext,
  metadataOf,
  newestRevisionPerName,
  resolveQName,
} from "../src/yang/compiler-context.js";
import type { YangModule, YangStatement } from "../src/yang/ast.js";
import type { CompilerDiagnostic } from "../src/yang/compiler.js";

const LOCATION = { offset: 0, line: 1, column: 1 };

function stmt(
  keyword: string,
  argument?: string,
  children: YangStatement[] = [],
): YangStatement {
  return argument === undefined
    ? { keyword, children, location: LOCATION }
    : { keyword, argument, children, location: LOCATION };
}

function moduleWith(
  argument: string,
  revision?: string,
  children: YangStatement[] = [],
): YangModule {
  const body = revision ? [stmt("revision", revision), ...children] : children;
  return { keyword: "module", argument, children: body, location: LOCATION };
}

describe("metadataOf", () => {
  it("groups metadata substatements by keyword", () => {
    const statement = stmt("leaf", "v", [
      stmt("metadata", undefined, [
        stmt("description", "first"),
        stmt("description", "second"),
        stmt("units", "celsius"),
      ]),
    ]);

    const metadata = metadataOf(statement);

    expect(metadata?.description?.map((item) => item.argument)).toEqual([
      "first",
      "second",
    ]);
    expect(metadata?.units?.map((item) => item.argument)).toEqual(["celsius"]);
  });

  it("returns undefined when there is no metadata", () => {
    expect(metadataOf(stmt("leaf", "v"))).toBeUndefined();
  });
});

describe("newestRevisionPerName", () => {
  it("keeps the newest revision per module name", () => {
    const old = moduleWith("lib", "2023-01-01");
    const newer = moduleWith("lib", "2024-06-01");
    const other = moduleWith("other", "2022-01-01");

    const kept = newestRevisionPerName([old, newer, other]);

    expect(kept).toContain(newer);
    expect(kept).not.toContain(old);
    expect(kept).toContain(other);
  });
});

describe("resolveQName", () => {
  it("resolves a single-part qname in the context module", () => {
    const context = moduleWith("jail");

    expect(resolveQName(context, "leaf", [context])).toEqual({
      module: context,
      name: "leaf",
    });
  });

  it("rejects qnames with more than two colon-separated parts", () => {
    const context = moduleWith("jail");

    expect(resolveQName(context, "a:b:c", [context])).toBeUndefined();
  });

  it("resolves an own-prefix qname in the context module", () => {
    const context = moduleWith("jail", undefined, [stmt("prefix", "j")]);

    expect(resolveQName(context, "j:leaf", [context])).toEqual({
      module: context,
      name: "leaf",
    });
  });

  it("rejects a two-part qname whose prefix is not imported", () => {
    const context = moduleWith("jail");

    expect(resolveQName(context, "x:leaf", [context])).toBeUndefined();
  });

  it("pins an imported qname to the revision-date in the import", () => {
    const oldLib = moduleWith("lib", "2023-01-01");
    const newLib = moduleWith("lib", "2024-06-01");
    const context = moduleWith("jail", undefined, [
      stmt("import", "lib", [
        stmt("prefix", "l"),
        stmt("revision-date", "2023-01-01"),
      ]),
    ]);

    expect(
      resolveQName(context, "l:leaf", [oldLib, newLib, context])?.module,
    ).toBe(oldLib);
  });

  it("picks the newest revision when the import carries no revision-date", () => {
    const oldLib = moduleWith("lib", "2023-01-01");
    const newLib = moduleWith("lib", "2024-06-01");
    const context = moduleWith("jail", undefined, [
      stmt("import", "lib", [stmt("prefix", "l")]),
    ]);

    expect(
      resolveQName(context, "l:leaf", [oldLib, newLib, context])?.module,
    ).toBe(newLib);
  });
});

describe("newestRevisionPerName edge arms", () => {
  it("keeps the existing revision when it is at least as new", () => {
    const kept = moduleWith("lib", "2024-06-01");
    const older = moduleWith("lib", "2023-01-01");

    const result = newestRevisionPerName([kept, older]);

    expect(result).toContain(kept);
    expect(result).not.toContain(older);
  });

  it("groups argument-less modules under an empty name", () => {
    const argumentless = {
      keyword: "module",
      children: [],
      location: LOCATION,
    } as unknown as YangModule;

    const result = newestRevisionPerName([argumentless]);

    expect(result).toContain(argumentless);
  });
});

describe("createCompilerContext colon/ghost arms", () => {
  function jailWith(...typedefs: YangStatement[]) {
    return moduleWith("jail", undefined, typedefs);
  }

  it("returns undefined for a colon-prefixed quiet resolution whose prefix does not resolve", () => {
    const jail = jailWith();
    const context = createCompilerContext({
      moduleSet: {
        roots: [jail],
        modules: [jail],
        submodules: [],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics: [],
    });

    expect(
      context.resolveBuiltinQuietly(jail, stmt("type", "x:t")),
    ).toBeUndefined();
  });

  it("returns context for a canonicalModule whose belongs-to parent is missing", () => {
    const ghost = moduleWith("sub", undefined, [stmt("belongs-to", "ghost")]);
    const context = createCompilerContext({
      moduleSet: {
        roots: [ghost],
        modules: [ghost],
        submodules: [ghost],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics: [],
    });

    expect(context.canonicalModule(ghost)).toBe(ghost);
  });

  it("merges a chain from a document without an argument", () => {
    const typedef = stmt("typedef", "t", [stmt("type", "string")]);
    const argumentless = {
      keyword: "module",
      children: [typedef],
      location: LOCATION,
    } as YangModule;
    const context = createCompilerContext({
      moduleSet: {
        roots: [argumentless],
        modules: [argumentless],
        submodules: [],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics: [],
    });

    const resolution = context.resolveType(argumentless, typedef);

    expect(resolution.name).toBe("string");
    expect(resolution.chainModules).toEqual([""]);
  });

  it("treats an argument-less type statement as non-builtin in both resolvers", () => {
    const jail = jailWith();
    const context = createCompilerContext({
      moduleSet: {
        roots: [jail],
        modules: [jail],
        submodules: [],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics: [],
    });

    expect(context.resolveBuiltinQuietly(jail, stmt("type"))).toBeUndefined();
    expect(context.resolveType(jail, stmt("type")).chain).toEqual([]);
  });
});

describe("createCompilerContext resolveType", () => {
  it("returns an empty chain for a typedef whose base carries no type", () => {
    const broken = stmt("typedef", "broken");
    const jail = moduleWith("jail", undefined, [broken]);
    const context = createCompilerContext({
      moduleSet: {
        roots: [jail],
        modules: [jail],
        submodules: [],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics: [],
    });

    const resolution = context.resolveType(jail, broken);

    expect(resolution.chain).toEqual([]);
    expect(resolution.name).toBeUndefined();
  });
});

describe("createCompilerContext resolveBuiltinQuietly", () => {
  function jailWith(...typedefs: YangStatement[]) {
    return moduleWith("jail", undefined, typedefs);
  }

  it("returns undefined for a typedef whose base carries no type", () => {
    const broken = stmt("typedef", "broken");
    const jail = jailWith(broken);
    const context = createCompilerContext({
      moduleSet: {
        roots: [jail],
        modules: [jail],
        submodules: [],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics: [],
    });

    expect(
      context.resolveBuiltinQuietly(jail, stmt("type", "broken")),
    ).toBeUndefined();
  });

  it("returns undefined when the quiet chain cycles", () => {
    const a = stmt("typedef", "a", [stmt("type", "b")]);
    const b = stmt("typedef", "b", [stmt("type", "a")]);
    const jail = jailWith(a, b);
    const context = createCompilerContext({
      moduleSet: {
        roots: [jail],
        modules: [jail],
        submodules: [],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics: [],
    });

    expect(
      context.resolveBuiltinQuietly(jail, stmt("type", "a")),
    ).toBeUndefined();
  });
});

describe("createCompilerContext resolveType", () => {
  it("reports a typedef cycle and returns an empty chain", () => {
    const typedef = stmt("typedef", "t", [stmt("type", "t")]);
    const jail = moduleWith("jail", undefined, [typedef]);
    const diagnostics: CompilerDiagnostic[] = [];
    const context = createCompilerContext({
      moduleSet: {
        roots: [jail],
        modules: [jail],
        submodules: [],
        diagnostics: [],
      },
      enabledFeatures: undefined,
      diagnostics,
    });

    const resolution = context.resolveType(jail, typedef);

    // The cycle is reported; the outer frame still prepends itself to the
    // (empty) inner chain, and no built-in name survives.
    expect(diagnostics.some((item) => item.code === "typedef-cycle")).toBe(
      true,
    );
    expect(resolution.name).toBeUndefined();
    expect(resolution.chain).toEqual([typedef]);
  });
});
