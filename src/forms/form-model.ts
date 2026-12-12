import { YangModule, YangStatement } from "../yang/ast.js";
import { childOf, childrenOf } from "../yang/parser.js";
import {
  compileYangModules,
  CompiledOperation,
  CompiledYangSchema,
} from "../yang/compiler.js";
import type { YangModuleSet } from "../yang/module-set.js";
import {
  base64OctetLength,
  createValueValidator,
  decimalScaled,
  intBounds,
} from "./value-validation.js";
import { walkFields } from "./form-walk.js";
import {
  validateCrossReference,
  type FormCrossReference,
} from "./cross-reference.js";
export type { FormCrossReference } from "./cross-reference.js";

export type FormValidationStatus = "valid" | "invalid" | "indeterminate";
export type FormControlKind =
  "text" | "number" | "boolean" | "enum" | "bits" | "unsupported";

export interface FormOption {
  value: string;
  label: string;
  description?: string;
}
export interface FormConstraint {
  kind: "must" | "when" | "if-feature" | "unsupported";
  expression: string;
  errorMessage?: string;
  source: YangStatement;
}
export interface FormPatternRestriction {
  expression: string;
  invertMatch: boolean;
}
export interface FormBitRestriction {
  name: string;
  position: number;
}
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
export interface FormError {
  code: string;
  message: string;
  source?: YangStatement;
}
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

/**
 * Build framework-neutral form metadata from a compiled schema (§87) or, for
 * compatibility, from a parsed module (compiled on the fly with any supplied
 * `options.modules`). The compiled path carries `uses` expansions, augments,
 * deviations, rpc AND action operations, choice/case structure and the
 * compiler's feature knowledge (feature-gated enum/bit options are dropped);
 * feature-gated nodes survive as `if-feature` pending constraints unless the
 * schema was compiled with an `enabledFeatures` set.
 */
export function createFormModel(
  input: CompiledYangSchema | YangModule,
  options: FormModelOptions = {},
): FormModel {
  const schema = isCompiledSchema(input)
    ? input
    : schemaOfModule(input, options);
  const roots = options.module
    ? schema.roots.filter((root) => root.module === options.module)
    : schema.roots;
  const fields: FormField[] = [];
  const choices: FormChoice[] = [];
  walkFields(
    schema,
    roots,
    { scope: "data", parentPath: "", keyNames: new Set() },
    { constraints: [], readOnly: false },
    fields,
    choices,
  );
  const topModules: Record<string, string> = {};
  for (const root of roots) {
    topModules[root.name] = root.module;
  }
  const operations: FormRpcOperation[] = schema.operations
    .filter(
      (
        operation,
      ): operation is CompiledOperation & { kind: "rpc" | "action" } =>
        operation.kind !== "notification",
    )
    .map((operation) => {
      const scopeInput =
        operation.kind === "rpc" ? "rpc-input" : "action-input";
      const scopeOutput =
        operation.kind === "rpc" ? "rpc-output" : "action-output";
      const inputRoot = {
        scope: scopeInput,
        parentPath: `${operation.path}/input`,
        keyNames: new Set<string>(),
      } as const;
      const outputRoot = {
        scope: scopeOutput,
        parentPath: `${operation.path}/output`,
        keyNames: new Set<string>(),
      } as const;
      const inputFields: FormField[] = [];
      const outputFields: FormField[] = [];
      walkFields(
        schema,
        operation.input,
        inputRoot,
        { constraints: [], readOnly: false },
        inputFields,
        choices,
      );
      walkFields(
        schema,
        operation.output,
        outputRoot,
        { constraints: [], readOnly: false },
        outputFields,
        choices,
      );
      fields.push(...inputFields, ...outputFields);
      const description = childOf(operation.source, "description")?.argument;
      return {
        kind: operation.kind,
        name: operation.name,
        module: operation.module,
        parentPath: operation.parentSchemaPath,
        label: operation.name,
        ...(description ? { help: description } : {}),
        hasInput: childrenOf(operation.source, "input").length > 0,
        hasOutput: childrenOf(operation.source, "output").length > 0,
        inputFields,
        outputFields,
        source: operation.source,
      };
    });
  return {
    module: options.module ?? roots[0]?.module ?? "",
    fields,
    operations,
    choices,
    ...(options.module ? {} : { topModules }),
    completeness: "type-validation-with-pending-yang-constraints",
  };
}

function isCompiledSchema(
  input: CompiledYangSchema | YangModule,
): input is CompiledYangSchema {
  return (
    (input as Partial<CompiledYangSchema>).roots !== undefined &&
    (input as Partial<CompiledYangSchema>).operations !== undefined
  );
}

/** Compile a raw module (with its import closure) so the form model walks compiled nodes (§87). */
function schemaOfModule(
  module: YangModule,
  options: FormModelOptions,
): CompiledYangSchema {
  const seen = new Set<string>();
  const modules = [module, ...(options.modules ?? [])].filter((candidate) => {
    const name = candidate.argument ?? "";
    if (seen.has(name)) {
      return false;
    }
    seen.add(name);
    return true;
  });
  const moduleSet: YangModuleSet = {
    roots: [module],
    modules,
    submodules: [],
    diagnostics: [],
  };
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

function canonicalBoolean(value: unknown): string | undefined {
  if (value === true || value === "true") {
    return "true";
  }
  if (value === false || value === "false") {
    return "false";
  }
  return undefined;
}

function canonicalEnumeration(
  field: FormField,
  value: unknown,
): string | undefined {
  return field.options.some((option) => option.value === value)
    ? String(value)
    : undefined;
}

function canonicalBits(field: FormField, value: unknown): string | undefined {
  const selected = Array.isArray(value)
    ? value.map(String)
    : typeof value === "string"
      ? value.trim().split(/\s+/).filter(Boolean)
      : [];
  const allowed = new Set(field.options.map((option) => option.value));
  if (
    !selected.length ||
    selected.some((bit) => !allowed.has(bit)) ||
    new Set(selected).size !== selected.length
  ) {
    return undefined;
  }
  return sortByBitPosition(field, selected).join(" ");
}

function canonicalBinary(value: unknown): string | undefined {
  if (typeof value !== "string") {
    return undefined;
  }
  const compact = value.replace(/\s+/g, "");
  return base64OctetLength(compact) !== undefined ? compact : undefined;
}

function canonicalDecimal64(
  field: FormField,
  value: unknown,
): string | undefined {
  if (typeof value !== "string" && typeof value !== "number") {
    return undefined;
  }
  const digits = Number(inheritedFractionDigits(field));
  if (!Number.isInteger(digits) || digits < 1 || digits > 18) {
    return undefined;
  }
  const scaled = decimalScaled(
    typeof value === "number" ? String(value) : value,
    digits,
  );
  if (scaled === undefined) {
    return undefined;
  }
  const negative = scaled < 0n;
  const magnitude = negative ? -scaled : scaled;
  const digitsText = magnitude.toString().padStart(digits + 1, "0");
  const whole = digitsText.slice(0, -digits);
  const fraction = digitsText.slice(-digits);
  return `${negative ? "-" : ""}${whole}.${fraction}`;
}

function integerCanonical(
  value: unknown,
  bounds: readonly [bigint, bigint],
): string | undefined {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    return undefined;
  }
  const text = typeof value === "bigint" ? value.toString() : String(value);
  if (!/^[+-]?\d+$/.test(text)) {
    return undefined;
  }
  const integer = BigInt(text);
  if (integer < bounds[0] || integer > bounds[1]) {
    return undefined;
  }
  return integer.toString();
}

function canonicalIntegerLike(
  field: FormField,
  value: unknown,
): string | undefined {
  // RFC 7950 gives identityref and instance-identifier no canonical form.
  // A leafref's form is its target leaf's canonical form, which requires
  // instance-tree context this field-only helper does not carry.
  if (
    ["leafref", "identityref", "instance-identifier"].includes(field.yangType)
  ) {
    return undefined;
  }
  const bounds = intBounds(field.yangType);
  if (!bounds) {
    return typeof value === "string" || typeof value === "number"
      ? String(value)
      : undefined;
  }
  return integerCanonical(value, bounds);
}

export function canonicalFormOf(
  field: FormField,
  value: unknown,
): string | undefined {
  if (field.unresolvedType || value === undefined || value === null) {
    return undefined;
  }
  switch (field.yangType) {
    case "boolean":
      return canonicalBoolean(value);
    case "enumeration":
      return canonicalEnumeration(field, value);
    case "bits":
      return canonicalBits(field, value);
    case "binary":
      return canonicalBinary(value);
    case "decimal64":
      return canonicalDecimal64(field, value);
    default:
      return canonicalIntegerLike(field, value);
  }
}

function inheritedFractionDigits(field: FormField): string | undefined {
  return field.restrictions.fractionDigits !== undefined
    ? String(field.restrictions.fractionDigits)
    : undefined;
}

/** RFC 6991 canonical bits order: ascending bit position, declaration order as the default position. */
function sortByBitPosition(field: FormField, selected: string[]): string[] {
  const positions = new Map(
    field.restrictions.bits.map((bit) => [bit.name, bit.position] as const),
  );
  return selected
    .slice()
    .sort(
      (left, right) => (positions.get(left) ?? 0) - (positions.get(right) ?? 0),
    );
}
