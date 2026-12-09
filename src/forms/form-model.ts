import { YangModule, YangStatement } from "../yang/ast.js";
import { childOf, childrenOf } from "../yang/parser.js";
import { compileYangModules, CompiledOperation, CompiledSchemaNode, CompiledYangSchema } from "../yang/compiler.js";
import type { YangModuleSet } from "../yang/module-set.js";
import { base64OctetLength, createValueValidator, decimalScaled, intBounds } from "./value-validation.js";
import { CONTROL_BY_TYPE, restrictionsFromType, optionsFromType, resolvedOfNode, constraintsOfNode } from "./type-resolution.js";
import { validateCrossReference, type FormCrossReference } from "./cross-reference.js";
export type { FormCrossReference } from "./cross-reference.js";

export type FormValidationStatus = "valid" | "invalid" | "indeterminate";
export type FormControlKind = "text" | "number" | "boolean" | "enum" | "bits" | "unsupported";

export interface FormOption { value: string; label: string; description?: string }
export interface FormConstraint {
  kind: "must" | "when" | "if-feature" | "unsupported";
  expression: string;
  errorMessage?: string;
  source: YangStatement;
}
export interface FormPatternRestriction { expression: string; invertMatch: boolean }
export interface FormBitRestriction { name: string; position: number }
export interface FormUnionMember {
  name: string;
  control: FormControlKind;
  options: FormOption[];
  unresolved: boolean;
  restrictions: FormFieldRestrictions;
}
/** Serializable type restrictions carried on the field itself, so copies, clones and reactive proxies keep validating. */
export interface FormFieldRestrictions {
  /** range expressions in layer order (declared `type` first). */
  ranges: string[];
  /** length expressions in layer order (declared `type` first). */
  lengths: string[];
  /** patterns in declaration order with their per-pattern modifier (RFC 7950 §9.4.6.2). */
  patterns: FormPatternRestriction[];
  /** decimal64 fraction digits from the first layer that declares one. */
  fractionDigits?: number;
  /** identityref base arguments in declaration order (raw; resolved against the schema at validation). */
  bases: string[];
  /** bits with RFC 7950 §9.7.6 positions: explicit or declaration order in the base bits type. */
  bits: FormBitRestriction[];
  /** union member descriptors when the field's type is a union. */
  unionMembers?: FormUnionMember[];
}
export interface FormError { code: string; message: string; source?: YangStatement }
export interface FormValidationResult {
  status: FormValidationStatus;
  errors: FormError[];
  pending: FormConstraint[];
}
export interface FormField {
  name: string;
  path: string;
  module: string;
  scope: "data" | "rpc-input" | "rpc-output" | "action-input" | "action-output";
  control: FormControlKind;
  yangType: string;
  label: string;
  help?: string;
  units?: string;
  defaultValue?: string;
  required: boolean;
  readOnly: boolean;
  multiple: boolean;
  minElements?: number;
  maxElements?: number;
  options: FormOption[];
  restrictions: FormFieldRestrictions;
  constraints: FormConstraint[];
  source: YangStatement;
  /** True when the field type/typedef chain could not be resolved from the supplied modules. */
  unresolvedType: boolean;
  /** Schema path of the `choice` the field belongs to through a `case` (absent outside choices). */
  casePath?: string;
  /** Name of the immediate `case` holding the field (absent outside choices). */
  caseName?: string;
}
/** One `case` of a choice: the mandatory values a submitted entry must carry when the case is the active one. */
export interface FormChoiceCase {
  name: string;
  requiredFieldPaths: readonly string[];
}
/**
 * RFC 7950 §7.9 choice metadata: at most one case of a choice is active, so a
 * mandatory leaf of a case is required only when its case is the active one.
 * UIs and validators use the cases' `requiredFieldPaths` with the active-case
 * state instead of the fields' own `required` flags (those stay `false` inside
 * a case).
 */
export interface FormChoice {
  name: string;
  path: string;
  required: boolean;
  defaultCase?: string;
  cases: readonly FormChoiceCase[];
  source: YangStatement;
}
export interface FormModel {
  module: string;
  fields: FormField[];
  operations: FormRpcOperation[];
  /** Per top-level node module map (`name` → module): qualifiers for RESTCONF JSON bodies of multi-module schemas. */
  topModules?: Readonly<Record<string, string>>;
  choices: readonly FormChoice[];
  /** Module-level limitations are explicit; callers should not imply full YANG validation. */
  completeness: "type-validation-with-pending-yang-constraints";
}
export interface FormRpcOperation {
  kind: "rpc" | "action";
  name: string;
  module: string;
  /** Data-node ancestors of an action (empty for RPCs): module + name, no keys — fill keys per instance at invocation. */
  parentPath: readonly { module: string; name: string }[];
  label: string;
  help?: string;
  hasInput: boolean;
  hasOutput: boolean;
  inputFields: FormField[];
  outputFields: FormField[];
  source: YangStatement;
}
export interface FormModelOptions {
  /** Imported modules available for typedef resolution when a raw module is supplied. Include the complete import closure. */
  modules?: readonly YangModule[];
  /** When a compiled multi-module schema is supplied: model only this module's top-level trees (default: all roots). */
  module?: string;
}

interface WalkContext {
  scope: FormField["scope"];
  parentPath: string;
  keyNames: Set<string>;
  choicePath?: string;
  caseName?: string;
}

/**
 * §87 — Walk compiled schema nodes (uses/augments/deviations already applied
 * by the compiler) collecting leaf/leaf-list form fields. Ancestors' must/
 * when/if-feature constraints accumulate into each field, wrapped with the
 * node they are held on (RFC 7950 §7.5.3/§7.21.5 evaluation contexts).
 */
// eslint-disable-next-line complexity -- ROADMAP refactor candidate (40); ceiling tightens as it splits
function walkFields(
  schema: CompiledYangSchema,
  nodes: readonly CompiledSchemaNode[],
  context: WalkContext,
  inherited: { constraints: FormConstraint[]; readOnly: boolean },
  fields: FormField[],
  choices: FormChoice[],
): void {
  for (const node of nodes) {
    const path = `${context.parentPath}/${node.name}${node.kind === "list" ? "[*]" : ""}`;
    if (node.kind === "container" || node.kind === "list") {
      walkFields(schema, node.children, { ...context, parentPath: path, keyNames: node.kind === "list" ? new Set(node.keys) : context.keyNames },
        { constraints: [...inherited.constraints, ...constraintsOfNode(node)], readOnly: inherited.readOnly || !node.config },
        fields, choices);
      continue;
    }
    if (node.kind === "choice") {
      const caseList: FormChoiceCase[] = [];
      // §7.9: explicit cases plus every implicit case the compiler materialized.
      for (const caseNode of node.children) {
        if (caseNode.kind !== "case") continue;
        const caseFields: FormField[] = [];
        walkFields(schema, caseNode.children, { ...context, parentPath: context.parentPath, choicePath: path, caseName: caseNode.name },
          { constraints: [...inherited.constraints, ...constraintsOfNode(caseNode)], readOnly: inherited.readOnly || !caseNode.config },
          caseFields, choices);
        fields.push(...caseFields);
        // The case's mandatory leaves: "required" only while the case is the
        // active one — read from the compiled node (field.required is forced
        // false inside a case).
        const requiredFieldPaths = caseNode.children
          .filter(child => child.kind === "leaf" && (child.properties["mandatory"]?.[0]?.argument ?? "") === "true")
          .map(child => `${context.parentPath}/${child.name}`);
        caseList.push({ name: caseNode.name, requiredFieldPaths });
      }
      const choice: FormChoice = {
        name: node.name, path, required: (node.properties["mandatory"]?.[0]?.argument ?? "") === "true",
        ...(childOf(node.source, "default")?.argument ? { defaultCase: childOf(node.source, "default")!.argument! } : {}),
        cases: caseList, source: node.source,
      };
      choices.push(choice);
      continue;
    }
    if (node.kind !== "leaf" && node.kind !== "leaf-list") continue;

    const name = node.name;
    const resolved = resolvedOfNode(node, schema);
    const descriptions = [
      childOf(node.source, "description")?.argument,
      ...node.typedefChain.map(typedef => childOf(typedef, "description")?.argument),
      ...resolved.layers.map(layer => childOf(layer, "description")?.argument),
    ].filter((value, index, all): value is string => Boolean(value) && all.indexOf(value) === index);
    const description = descriptions.join("\n\n");
    const inheritedConstraints = [...inherited.constraints,
      // Node if-features stay pending constraints: the feature verdict lives
      // in the compiled schema (compiling with `enabledFeatures` drops the
      // node entirely); a raw feature expression needs schema context again.
      ...node.featureRequirements.map(requirement =>
        ({ kind: "if-feature", expression: requirement.expression, source: node.source } as FormConstraint))];
    const insideCase = context.caseName !== undefined && context.choicePath !== undefined;
    const mandatory = (node.properties["mandatory"]?.[0]?.argument ?? "") === "true" || context.keyNames.has(name);
    const field: FormField = {
      name, path, module: node.module, scope: context.scope, control: CONTROL_BY_TYPE[resolved.name] ?? "unsupported", yangType: resolved.name,
      label: name,
      ...(description ? { help: description } : {}),
      ...(childOf(node.source, "units")?.argument ? { units: childOf(node.source, "units")!.argument! } : {}),
      ...(node.properties["default"]?.[0]?.argument ? { defaultValue: node.properties["default"][0]!.argument! } : {}),
      // §87: a mandatory leaf inside a case is required only while its case
      // is active — the choice's models carry it instead (see FormChoice).
      required: insideCase ? false : mandatory,
      readOnly: inherited.readOnly || !node.config,
      multiple: node.kind === "leaf-list",
      ...(node.properties["min-elements"]?.[0]?.argument ? { minElements: Number(node.properties["min-elements"][0]!.argument) } : {}),
      ...(node.properties["max-elements"]?.[0]?.argument ? { maxElements: Number(node.properties["max-elements"][0]!.argument) } : {}),
      options: filterDisabledOptions(optionsFromType(resolved), node.featureDisabledValues),
      restrictions: restrictionsFromType(resolved),
      constraints: [...inheritedConstraints, ...constraintsOfNode(node)],
      source: node.source, unresolvedType: resolved.unresolved,
      ...(insideCase ? { casePath: context.choicePath, caseName: context.caseName } : {}),
    };
    fields.push(field);
  }
}

/** §48 — drop enum/bit options whose own `if-feature` is disabled (RFC 7950 §9.6.4/§9.7.4). */
function filterDisabledOptions(options: FormOption[], disabled: readonly string[] | undefined): FormOption[] {
  if (!disabled?.length) return options;
  const disabledNames = new Set(disabled);
  return options.filter(option => !disabledNames.has(option.value));
}

/**
 * Build framework-neutral form metadata from a compiled schema (§87) or, for
 * compatibility, from a parsed module (compiled on the fly with any supplied
 * `options.modules`). The compiled path carries `uses` expansions, augments,
 * deviations, rpc AND action operations, choice/case structure and the
 * compiler's feature knowledge (feature-gated enum/bit options are dropped);
 * feature-gated nodes survive as `if-feature` pending constraints unless the
 * schema was compiled with an `enabledFeatures` set.
 */
export function createFormModel(input: CompiledYangSchema | YangModule, options: FormModelOptions = {}): FormModel {
  const schema = isCompiledSchema(input) ? input : schemaOfModule(input, options);
  const roots = options.module ? schema.roots.filter(root => root.module === options.module) : schema.roots;
  const fields: FormField[] = [];
  const choices: FormChoice[] = [];
  walkFields(schema, roots, { scope: "data", parentPath: "", keyNames: new Set() }, { constraints: [], readOnly: false }, fields, choices);
  const topModules: Record<string, string> = {};
  for (const root of roots) topModules[root.name] = root.module;
  const operations: FormRpcOperation[] = schema.operations
    .filter((operation): operation is CompiledOperation & { kind: "rpc" | "action" } => operation.kind !== "notification")
    .map(operation => {
    const scopeInput = operation.kind === "rpc" ? "rpc-input" : "action-input";
    const scopeOutput = operation.kind === "rpc" ? "rpc-output" : "action-output";
    const inputRoot = { scope: scopeInput, parentPath: `${operation.path}/input`, keyNames: new Set<string>() } as const;
    const outputRoot = { scope: scopeOutput, parentPath: `${operation.path}/output`, keyNames: new Set<string>() } as const;
    const inputFields: FormField[] = [];
    const outputFields: FormField[] = [];
    walkFields(schema, operation.input, inputRoot, { constraints: [], readOnly: false }, inputFields, choices);
    walkFields(schema, operation.output, outputRoot, { constraints: [], readOnly: false }, outputFields, choices);
    fields.push(...inputFields, ...outputFields);
    const description = childOf(operation.source, "description")?.argument;
    return {
      kind: operation.kind, name: operation.name, module: operation.module, parentPath: operation.parentSchemaPath, label: operation.name,
      ...(description ? { help: description } : {}),
      hasInput: childrenOf(operation.source, "input").length > 0,
      hasOutput: childrenOf(operation.source, "output").length > 0,
      inputFields, outputFields, source: operation.source,
    };
  });
  return {
    module: options.module ?? roots[0]?.module ?? "",
    fields, operations, choices,
    ...(options.module ? {} : { topModules }),
    completeness: "type-validation-with-pending-yang-constraints",
  };
}

function isCompiledSchema(input: CompiledYangSchema | YangModule): input is CompiledYangSchema {
  return (input as Partial<CompiledYangSchema>).roots !== undefined && (input as Partial<CompiledYangSchema>).operations !== undefined;
}

/** Compile a raw module (with its import closure) so the form model walks compiled nodes (§87). */
function schemaOfModule(module: YangModule, options: FormModelOptions): CompiledYangSchema {
  const seen = new Set<string>();
  const modules = [module, ...(options.modules ?? [])].filter(candidate => {
    const name = candidate.argument ?? "";
    if (seen.has(name)) return false;
    seen.add(name);
    return true;
  });
  const moduleSet: YangModuleSet = { roots: [module], modules, submodules: [], diagnostics: [] };
  return compileYangModules(moduleSet, {});
}

/** Validate requiredness and the built-in type/restrictions we can evaluate safely. */
export function validateFormValue(
  field: FormField,
  value: unknown,
  crossReference?: FormCrossReference,
): FormValidationResult {
  return valueValidator(field, value, crossReference);
}

const valueValidator = createValueValidator({ validateCrossReference });

/**
 * RFC 6991 canonical lexical representation of a form value for its field's
 * type: integers drop sign padding and leading zeros, decimal64 re-renders
 * with exactly its `fraction-digits`, boolean normalizes JavaScript booleans,
 * bits re-join the selection ordered by bit position, and binary strips
 * insignificant base64 whitespace. Returns `undefined` when the value is not
 * a valid lexical form for the type or the type has no canonical check here
 * (leafref needs its target context; identityref and instance-identifier
 * intentionally have no canonical form under RFC 7950 §§9.10.4/9.13.3).
 */
// eslint-disable-next-line complexity -- ROADMAP refactor candidate (40); ceiling tightens as it splits
export function canonicalFormOf(field: FormField, value: unknown): string | undefined {
  if (field.unresolvedType || value === undefined || value === null) return undefined;
  switch (field.yangType) {
    case "boolean":
      if (value === true || value === "true") return "true";
      if (value === false || value === "false") return "false";
      return undefined;
    case "enumeration":
      return field.options.some(option => option.value === value) ? String(value) : undefined;
    case "bits": {
      const selected = Array.isArray(value) ? value.map(String)
        : typeof value === "string" ? value.trim().split(/\s+/).filter(Boolean) : [];
      const allowed = new Set(field.options.map(option => option.value));
      if (!selected.length || selected.some(bit => !allowed.has(bit)) || new Set(selected).size !== selected.length) return undefined;
      return sortByBitPosition(field, selected).join(" ");
    }
    case "binary": {
      if (typeof value !== "string") return undefined;
      const compact = value.replace(/\s+/g, "");
      return base64OctetLength(compact) !== undefined ? compact : undefined;
    }
    case "decimal64": {
      if (typeof value !== "string" && typeof value !== "number") return undefined;
      const digits = Number(inheritedFractionDigits(field));
      if (!Number.isInteger(digits) || digits < 1 || digits > 18) return undefined;
      const scaled = decimalScaled(typeof value === "number" ? String(value) : value, digits);
      if (scaled === undefined) return undefined;
      const negative = scaled < 0n;
      const magnitude = negative ? -scaled : scaled;
      const digitsText = magnitude.toString().padStart(digits + 1, "0");
      const whole = digitsText.slice(0, -digits);
      const fraction = digitsText.slice(-digits);
      return `${negative ? "-" : ""}${whole}.${fraction}`;
    }
    default: {
      // RFC 7950 gives identityref and instance-identifier no canonical form.
      // A leafref's form is its target leaf's canonical form, which requires
      // instance-tree context this field-only helper does not carry.
      if (["leafref", "identityref", "instance-identifier"].includes(field.yangType)) return undefined;
      const bounds = intBounds(field.yangType);
      if (!bounds) return typeof value === "string" || typeof value === "number" ? String(value) : undefined;
      if (typeof value === "number" && !Number.isSafeInteger(value)) return undefined;
      const text = typeof value === "bigint" ? value.toString() : String(value);
      if (!/^[+-]?\d+$/.test(text)) return undefined;
      const integer = BigInt(text);
      if (integer < bounds[0] || integer > bounds[1]) return undefined;
      return integer.toString();
    }
  }
}

function inheritedFractionDigits(field: FormField): string | undefined {
  return field.restrictions.fractionDigits !== undefined ? String(field.restrictions.fractionDigits) : undefined;
}

/** RFC 6991 canonical bits order: ascending bit position, declaration order as the default position. */
function sortByBitPosition(field: FormField, selected: string[]): string[] {
  const positions = new Map(field.restrictions.bits.map(bit => [bit.name, bit.position] as const));
  return selected.slice().sort((left, right) => (positions.get(left) ?? 0) - (positions.get(right) ?? 0));
}
