/**
 * Compiled-node type resolution for the form model, extracted from
 * form-model.ts (ROADMAP: split the monolithic createFormModel closure).
 * Pure type/restriction work with no closure state — no injected
 * dependencies; local form types arrive type-only from form-model.ts.
 */
import { YangModule, YangStatement } from "../yang/ast.js";
import { childOf, childrenOf } from "../yang/parser.js";
import {
  CompiledSchemaNode,
  CompiledYangSchema,
  documentOf,
} from "../yang/compiler.js";
import { BUILTIN_TYPES } from "../types/builtins.js";
import type {
  FormControlKind,
  FormOption,
  FormPatternRestriction,
  FormBitRestriction,
  FormFieldRestrictions,
  FormConstraint,
} from "./form-model.js";

export interface ResolvedType {
  name: string;
  layers: YangStatement[];
  unresolved: boolean;
  unionTypes?: ResolvedType[];
}

const BUILTIN = BUILTIN_TYPES;
export const CONTROL_BY_TYPE: Record<string, FormControlKind> = {
  boolean: "boolean",
  enumeration: "enum",
  bits: "bits",
  string: "text",
  binary: "text",
  int8: "number",
  int16: "number",
  int32: "number",
  int64: "number",
  uint8: "number",
  uint16: "number",
  uint32: "number",
  uint64: "number",
  decimal64: "number",
};

function unionResult(
  name: string,
  typeStatement: YangStatement,
  owner: YangModule,
  allModules: readonly YangModule[],
  stack: Set<string>,
): ResolvedType {
  const unionTypes = childrenOf(typeStatement, "type").map((child) =>
    resolveType(owner, child, allModules, stack),
  );
  return {
    name,
    layers: [typeStatement],
    unresolved: unionTypes.some((type) => type.unresolved),
    unionTypes,
  };
}

function qualifiedTarget(
  name: string,
  owner: YangModule,
  allModules: readonly YangModule[],
): { targetModule: YangModule; typedefName: string } | undefined {
  const [prefix, localName] = name.split(":", 2);
  const typedefName = localName ?? "";
  const importedName = childrenOf(owner, "import").find(
    (importNode) => childOf(importNode, "prefix")?.argument === prefix,
  )?.argument;
  if (!importedName) {
    return undefined;
  }
  const targetModule =
    allModules.find((module) => module.argument === importedName) ?? owner;
  if (targetModule.argument !== importedName) {
    return undefined;
  }
  return { targetModule, typedefName };
}

function resolveType(
  owner: YangModule,
  typeStatement: YangStatement,
  allModules: readonly YangModule[],
  stack: Set<string>,
): ResolvedType {
  const name = typeStatement.argument ?? "";
  if (BUILTIN.has(name)) {
    if (name === "union") {
      return unionResult(name, typeStatement, owner, allModules, stack);
    }
    return { name, layers: [typeStatement], unresolved: false };
  }

  let targetModule = owner;
  let typedefName = name;
  if (name.includes(":")) {
    const qualified = qualifiedTarget(name, owner, allModules);
    if (!qualified) {
      return { name, layers: [typeStatement], unresolved: true };
    }
    targetModule = qualified.targetModule;
    typedefName = qualified.typedefName;
  }

  const key = `${targetModule.argument}:${typedefName}`;
  if (stack.has(key)) {
    return { name, layers: [typeStatement], unresolved: true };
  }
  const typedef = findTypedef(targetModule, typedefName);
  const baseType = typedef && childOf(typedef, "type");
  if (!baseType) {
    return { name, layers: [typeStatement], unresolved: true };
  }
  const nextStack = new Set(stack);
  nextStack.add(key);
  const resolved = resolveType(targetModule, baseType, allModules, nextStack);
  return { ...resolved, layers: [typeStatement, ...resolved.layers] };
}

function findTypedef(
  module: YangModule,
  name: string,
): YangStatement | undefined {
  const visit = (node: YangStatement): YangStatement | undefined => {
    for (const child of node.children) {
      if (child.keyword === "typedef" && child.argument === name) {
        return child;
      }
      const nested = visit(child);
      if (nested) {
        return nested;
      }
    }
    return undefined;
  };
  return visit(module);
}

function pushRangeLength(
  layer: YangStatement,
  ranges: string[],
  lengths: string[],
): void {
  for (const statement of childrenOf(layer, "range")) {
    ranges.push(statement.argument ?? "");
  }
  for (const statement of childrenOf(layer, "length")) {
    lengths.push(statement.argument ?? "");
  }
}

function pushPatterns(
  layer: YangStatement,
  patterns: FormPatternRestriction[],
): void {
  for (const statement of childrenOf(layer, "pattern")) {
    patterns.push({
      expression: statement.argument ?? "",
      invertMatch: childOf(statement, "modifier")?.argument === "invert-match",
    });
  }
}

function layerRestrictions(
  layer: YangStatement,
  ranges: string[],
  lengths: string[],
  patterns: FormPatternRestriction[],
  bases: string[],
): number | undefined {
  pushRangeLength(layer, ranges, lengths);
  pushPatterns(layer, patterns);
  for (const statement of childrenOf(layer, "base")) {
    bases.push(statement.argument ?? "");
  }
  const digits = childOf(layer, "fraction-digits")?.argument;
  return digits !== undefined ? Number(digits) : undefined;
}

function bitsRestriction(resolved: ResolvedType): FormBitRestriction[] {
  // Positions default to the declaration order of the base bits type (the
  // last layer, restricted derivation never repositions bits).
  const bitsLayer = [...resolved.layers]
    .reverse()
    .find((layer) => layer.argument === "bits");
  return bitsLayer
    ? childrenOf(bitsLayer, "bit").map((bit, index) => {
        const explicit = childOf(bit, "position")?.argument;
        return {
          name: bit.argument ?? "",
          position: explicit !== undefined ? Number(explicit) : index,
        };
      })
    : [];
}

function unionMembersFor(resolved: ResolvedType) {
  return resolved.unionTypes?.map((member) => ({
    name: member.name,
    control: CONTROL_BY_TYPE[member.name] ?? ("unsupported" as const),
    options: optionsFromType(member),
    unresolved: member.unresolved,
    restrictions: restrictionsFromType(member),
  }));
}

/** Extract the serializable restriction descriptor from the resolved type layers. */
export function restrictionsFromType(
  resolved: ResolvedType,
): FormFieldRestrictions {
  const ranges: string[] = [];
  const lengths: string[] = [];
  const patterns: FormPatternRestriction[] = [];
  const bases: string[] = [];
  let fractionDigits: number | undefined;
  for (const layer of resolved.layers) {
    const digits = layerRestrictions(layer, ranges, lengths, patterns, bases);
    if (fractionDigits === undefined && digits !== undefined) {
      fractionDigits = digits;
    }
  }
  const bits = bitsRestriction(resolved);
  const unionMembers = unionMembersFor(resolved);
  return {
    ranges,
    lengths,
    patterns,
    ...(fractionDigits !== undefined ? { fractionDigits } : {}),
    bases,
    bits,
    ...(unionMembers ? { unionMembers } : {}),
  };
}

export function optionsFromType(type: ResolvedType): FormOption[] {
  const optionList = (keyword: "enum" | "bit"): FormOption[] => {
    let baseIndex = -1;
    const baseTypeName = keyword === "enum" ? "enumeration" : "bits";
    for (let index = type.layers.length - 1; index >= 0; index--) {
      if (type.layers[index]?.argument === baseTypeName) {
        baseIndex = index;
        break;
      }
    }
    if (baseIndex < 0) {
      return [];
    }
    let options = childrenOf(type.layers[baseIndex]!, keyword).map(
      (option) => ({
        value: option.argument ?? "",
        label: option.argument ?? "",
        ...(childOf(option, "description")?.argument
          ? { description: childOf(option, "description")!.argument! }
          : {}),
      }),
    );
    for (let index = baseIndex - 1; index >= 0; index--) {
      const restrictedNames = childrenOf(type.layers[index]!, keyword).map(
        (option) => option.argument ?? "",
      );
      if (restrictedNames.length) {
        const allowed = new Set(restrictedNames);
        options = options.filter((option) => allowed.has(option.value));
      }
    }
    return options;
  };
  const enums = optionList("enum");
  if (enums.length) {
    return enums;
  }
  const bits = optionList("bit");
  if (bits.length) {
    return bits;
  }
  return [];
}

/** The type layers of a compiled field: the node's own `type` first, then each typedef's base type, derived-most first. */
function typeLayersOf(node: CompiledSchemaNode): YangStatement[] {
  const typedefTypes = node.typedefChain
    .map((typedef) => childOf(typedef, "type"))
    .filter((type): type is YangStatement => Boolean(type));
  return node.type ? [node.type, ...typedefTypes] : typedefTypes;
}

/**
 * §87 — Resolve a compiled node's type through the compiler-derived chain and
 * express it in the form-model `ResolvedType` shape (union members keep being
 * resolved from the parse tree because the compiler stores only the union's
 * built-in name, not its member chains).
 */
export function resolvedOfNode(
  node: CompiledSchemaNode,
  schema: CompiledYangSchema,
): ResolvedType {
  const name = node.resolvedType ?? "";
  if (name === "union" && node.type) {
    const ownerDocument =
      documentOf(schema, node.declaredIn) ?? documentOf(schema, node.module);
    const allModules = [...schema.modules, ...schema.submodules];
    const unionTypes = ownerDocument
      ? childrenOf(node.type, "type").map((member) =>
          resolveType(ownerDocument, member, allModules, new Set()),
        )
      : [];
    return { name, layers: typeLayersOf(node), unresolved: false, unionTypes };
  }
  return { name, layers: typeLayersOf(node), unresolved: !name };
}

/** Compiled constraint statements (must/when) and feature requirements of one node, in field-constraint shape. */
export function constraintsOfNode(node: CompiledSchemaNode): FormConstraint[] {
  const out: FormConstraint[] = [];
  for (const statement of node.must) {
    const errorMessage = childOf(statement, "error-message")?.argument;
    out.push({
      kind: "must",
      expression: statement.argument ?? "",
      ...(errorMessage ? { errorMessage } : {}),
      source: statement,
    });
  }
  for (const statement of node.whenConstraints) {
    out.push({
      kind: "when",
      expression: statement.argument ?? "",
      source: statement,
    });
  }
  return out;
}
