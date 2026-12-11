/**
 * Scoped symbol index — the typedef/grouping family-index cluster extracted
 * from `compileYangModules` (ROADMAP audit backlog: one extraction per change).
 * Owns the per-module-family top-level symbol index (RFC 7950 §6.2.1) and the
 * scoped symbol lookup; every dependency arrives through `FamilyIndexDeps` —
 * no module-level state, no back-reference to the compiler except the
 * injected helpers.
 */
import type { YangModule, YangStatement } from "./ast.js";

/** One enclosing grouping level of a scope chain, with its declaring document for prefix resolution. */
export interface ScopeLevel {
  statement: YangStatement;
  document: YangModule;
}
export interface SymbolEntry {
  statement: YangStatement;
  document: YangModule;
  scope: readonly ScopeLevel[];
}
export interface FamilyIndex {
  typedefs: Map<string, SymbolEntry>;
  groupings: Map<string, SymbolEntry>;
}

export interface FamilyIndexDeps {
  parentModuleFor: (context: YangModule) => YangModule;
  moduleId: (module: YangModule) => string;
  submodulesFor: (module: YangModule) => YangModule[];
}

export interface FamilyIndexAccess {
  familyIndexOf: (module: YangModule) => FamilyIndex;
  findSymbol: (
    kind: "typedef" | "grouping",
    scope: readonly ScopeLevel[],
    module: YangModule,
    name: string,
  ) => SymbolEntry | undefined;
}

export function createFamilyIndex(deps: FamilyIndexDeps): FamilyIndexAccess {
  const { parentModuleFor, moduleId, submodulesFor } = deps;
  // Per-module-family index of TOP-LEVEL symbols (RFC 7950 §6.2.1): built
  // once instead of walking whole documents per reference.
  const familyIndexes = new Map<string, FamilyIndex>();
  const familyIndexOf = (module: YangModule): FamilyIndex => {
    const parent = parentModuleFor(module);
    const key = moduleId(parent);
    let index = familyIndexes.get(key);
    if (!index) {
      index = { typedefs: new Map(), groupings: new Map() };
      for (const source of [parent, ...submodulesFor(parent)]) {
        for (const child of source.children) {
          if (child.keyword === "typedef" && child.argument) {
            index.typedefs.set(child.argument, {
              statement: child,
              document: source,
              scope: [],
            });
          }
          if (child.keyword === "grouping" && child.argument) {
            index.groupings.set(child.argument, {
              statement: child,
              document: source,
              scope: [],
            });
          }
        }
      }
      familyIndexes.set(key, index);
    }
    return index;
  };
  /**
   * Scoped symbol lookup (RFC 7950 §6.2.1): declarations nested in an
   * enclosing grouping are visible only within that grouping, innermost
   * shadows outer and shadows top-level; a module's own prefix and its
   * imports resolve in the declaring document.
   */
  const findSymbol = (
    kind: "typedef" | "grouping",
    scope: readonly ScopeLevel[],
    module: YangModule,
    name: string,
  ): SymbolEntry | undefined => {
    for (let index = scope.length - 1; index >= 0; index--) {
      const found = scope[index]!.statement.children.find(
        (child) => child.keyword === kind && child.argument === name,
      );
      if (found) {
        return {
          statement: found,
          document: scope[index]!.document,
          scope: scope.slice(0, index + 1),
        };
      }
    }
    return familyIndexOf(module)[
      kind === "typedef" ? "typedefs" : "groupings"
    ].get(name);
  };
  return { familyIndexOf, findSymbol };
}
