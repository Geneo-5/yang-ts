import { YangModule, YangStatement } from "../yang/ast.js";
import { compileYangModules, CompiledYangSchema } from "../yang/compiler.js";
import { buildOperationFields } from "./operation-fields.js";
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

/** Verdict of a field value: valid, invalid, or indeterminate (unevaluable — never silently passed).
 * @public
 */
export type FormValidationStatus = "valid" | "invalid" | "indeterminate";
/** The native control a field maps to: text, number, boolean, enum, bits, or unsupported (free-form fallback).
 * @public
 */
export type FormControlKind =
  "text" | "number" | "boolean" | "enum" | "bits" | "unsupported";

/**
 * One selectable value of a constrained leaf: its value, label and optional
 * description.
 * @public
 */
export interface FormOption {
  value: string;
  label: string;
  description?: string;
}
/**
 * A pending YANG constraint surfaced on a form field —
 * `must`/`when`/feature-gate/unsupported — with its expression and source
 * link.
 * @public
 */
export interface FormConstraint {
  kind: "must" | "when" | "if-feature" | "unsupported";
  expression: string;
  errorMessage?: string;
  source: YangStatement;
}
/**
 * A `pattern` restriction carried on a field: the regex expression and
 * whether the match is inverted.
 * @public
 */
export interface FormPatternRestriction {
  expression: string;
  invertMatch: boolean;
}
/**
 * One named bit of a `bits` restriction: its bit name and position.
 * @public
 */
export interface FormBitRestriction {
  name: string;
  position: number;
}
/**
 * One member of a union: its name, control, options, unresolved flag and
 * restrictions.
 * @public
 */
export interface FormUnionMember {
  name: string;
  control: FormControlKind;
  options: FormOption[];
  unresolved: boolean;
  restrictions: FormFieldRestrictions;
}
/**
 * Serializable type restrictions carried on the field itself, so copies, clones and reactive proxies keep validating.
 * @public
 */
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
  /** union member descriptors when the field's type is a union.
   * @public
   */
  unionMembers?: FormUnionMember[];
}
/**
 * A hard validation error: machine-readable code, human message and optional
 * source link.
 * @public
 */
export interface FormError {
  code: string;
  message: string;
  source?: YangStatement;
}
/**
 * The verdict of {@link validateFormValue}: status, hard errors and pending
 * constraints.
 * @public
 */
export interface FormValidationResult {
  status: FormValidationStatus;
  errors: FormError[];
  pending: FormConstraint[];
}
/** One form field: its control, type restrictions, constraints and source link — the unit the React layer renders.
 * @public
 */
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
/**
 * One `case` of a choice: the mandatory values a submitted entry must carry when the case is the active one.
 * @public
 */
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
 * @public
 */
export interface FormChoice {
  name: string;
  path: string;
  required: boolean;
  defaultCase?: string;
  cases: readonly FormChoiceCase[];
  source: YangStatement;
}
/**
 * Framework-neutral form metadata for a compiled schema: module, fields,
 * operations, choice structure and an honest completeness marker.
 * @public
 */
export interface FormModel {
  module: string;
  fields: FormField[];
  operations: FormRpcOperation[];
  /** Per top-level node module map (`name` → module): qualifiers for RESTCONF JSON bodies of multi-module schemas. */
  topModules?: Readonly<Record<string, string>>;
  choices: readonly FormChoice[];
  /** Module-level limitations are explicit; callers should not imply full YANG validation.
   * @public
   */
  completeness: "type-validation-with-pending-yang-constraints";
}
/** One RPC or action exposed by the model: its label, input/output fields and source link.
 * @public
 */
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
/**
 * Options for `createFormModel`: imported modules for raw-module
 * compilation and the module to model in a compiled multi-module schema.
 * @public
 */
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
 * @remarks
 * Builds a flat form model (fields, choices, constraints) from a compiled schema or a parsed module — the entry point for generated forms.
 *
 * @param input - A compiled schema, or a parsed module (compiled internally with its import closure).
 * @param options - `module` filter (single module) / `modules` import closure for raw-module input.
 * @returns Flat form model: fields, choices, operations, completeness.
 *
 * @example
 * ```ts
 * const model = createFormModel(schema);
 * ```
 *
 * @public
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
  // Operations — extracted to ./operation-fields.ts; shares `fields` and
  // `choices` with the data-field walk by reference.
  const operations = buildOperationFields({ schema, fields, choices });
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

/** Compile a raw module (with its import closure) so the form model walks compiled nodes (§87).
 * @public
 */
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

/** Validate requiredness and the built-in type/restrictions we can evaluate safely.
 *
 * @remarks
 * Validates a single field value against its constraints. Pure — no I/O.
 *
 * @param field - The field to validate.
 * @param value - Raw field value.
 * @param crossReference - Optional cross-field reference (other fields + values) for `must`/`when`-style checks.
 * @returns Validation verdict: `valid` | `invalid` | `pending` plus issues.
 *
 * @example
 * ```ts
 * const verdict = validateFormValue(field, value);
 * ```
 *
 * @public
 */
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
 * @public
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

/** Canonical string form of a field value — the exact form the RESTCONF body carries (or `undefined` when unevaluable).
 * @remarks
 * Renders a value in the canonical on-the-wire form for `field` (e.g. bits as a space-separated list).
 *
 * @param field - The form field whose value is rendered.
 * @param value - The raw value to render.
 * @returns The canonical wire form, or `undefined` when the value cannot be evaluated.
 *
 * @example
 * ```ts
 * const wire = canonicalFormOf(field, value);
 * ```
 *
 * @public
 */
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
