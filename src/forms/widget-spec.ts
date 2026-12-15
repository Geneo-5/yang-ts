/**
 * 10.4.11 — the auto-widget decision. Given a node addressable by path — a
 * `FormField.path` or a `FormModel.choices[].path`, the same strings
 * `restconfErrorToFieldPath` and the §212 binding helpers exchange — pick the
 * right widget from the node's YANG type and carry the constraint data the
 * balise needs. Pure: no React, no DOM, no network; non-React hosts consume
 * the spec themselves.
 *
 * Honesty rules (Principles): syntax recognition is not semantic support — an
 * unresolved or unknown type yields an explicit `unsupported` spec carrying
 * the reason; DOM bounds are only ever attributes that cannot admit values
 * the YANG rule forbids — a multi-interval or unparsable restriction layer
 * omits them entirely, never a widening attribute.
 */
import type {
  FormChoice,
  FormField,
  FormModel,
  FormOption,
} from "./form-model.js";
import { compileXsdPattern } from "../types/xsd-pattern.js";

/** The native widget a YANG field maps to — switch, presence, radio-group, select, checkbox-group, number, text, or unsupported.
 * @public
 */
export type YangWidget =
  | "switch"
  | "presence"
  | "radio-group"
  | "select"
  | "checkbox-group"
  | "number"
  | "text"
  | "unsupported";

/** Options for the `yangFieldSpec` builder — currently just the radio-vs-select threshold.
 * @public
 */
export interface YangFieldSpecOptions {
  /** Enum/case count at or below which a radio-group wins over a select (default 4).
   * @public
   */
  radioThreshold?: number;
}

/** The rendering spec for one addressed path — widget, label, help, constraints and verdict — consumed by the React layer.
 * @public
 */
export interface YangFieldSpec {
  /** The addressed path — a FormField.path or a FormModel.choices[].path. */
  path: string;
  /** "field" = a leaf/leaf-list; "choice" = a choice registry entry. */
  target: "field" | "choice";
  /** Native widget the spec maps to. */
  widget: YangWidget;
  /** Human-readable label. */
  label: string;
  /** Optional longer help text. */
  help?: string;
  /** True when the field must be present. */
  required: boolean;
  /** True when the field is read-only. */
  readOnly: boolean;
  /** Field only: a leaf-list (one value per instance; the host mounts one balise per entry). */
  multiple?: boolean;
  /** Field only: the resolved YANG type. */
  yangType?: string;
  /** Field only: enum/bit options (radio-group / select / checkbox-group), bits ordered by RFC 6991 position. */
  options?: readonly FormOption[];
  /** Field only (number): effective min/max — intersection of every single-interval range layer, clamped to the builtin bounds. Omitted when any layer is multi-interval, unparsable or inverted. */
  min?: number;
  /** Field only (number): effective max — see `min` for the intersection rule. Omitted under the same conditions. */
  max?: number;
  /** Field only (number): always 1. */
  step?: number;
  /** Field only (text): numeric for int64/uint64, decimal for decimal64. */
  inputmode?: "numeric" | "decimal";
  /** Field only (text): the TRANSLATED JS regex — set only with exactly one non-inverted, translatable pattern. The authoritative check stays `validateFormValue`. */
  pattern?: string;
  /** Field only (text, string): effective single-interval length intersection. Omitted when any layer is multi-interval, unparsable or a bound exceeds 2^53. Binary carries none — its length unit is octets, not characters. */
  minLength?: number;
  /** Effective single-interval max length (omitted when multi-interval/unparsable/over 2^53). */
  maxLength?: number;
  /** Choice only: the §7.9 metadata (cases, required, defaultCase). */
  choice?: FormChoice;
  /** Choice only: a non-required choice offers an explicit "none" (deselect); a required one does not. */
  /** Choice only: a non-required choice offers an explicit "none" (deselect). */
  offersNone?: boolean;
  /** Unsupported only: why the spec cannot render. */
  /** Unsupported only: why the spec cannot render. */
  reason?: string;
}

const NUMBER_WIDGET_TYPES = new Set([
  "int8",
  "int16",
  "int32",
  "uint8",
  "uint16",
  "uint32",
]);
const TEXT_INPUTMODE_TYPES: Record<string, "numeric" | "decimal"> = {
  int64: "numeric",
  uint64: "numeric",
  decimal64: "decimal",
};
const TEXT_TYPES = new Set([
  "string",
  "binary",
  "union",
  "leafref",
  "identityref",
  "instance-identifier",
]);
const MAX_DOM_BOUND = BigInt("9007199254740991"); // 2^53 - 1: beyond it a DOM attribute corrupts

function builtinBounds(type: string): readonly [bigint, bigint] | undefined {
  const signed: Record<string, number> = {
    int8: 8,
    int16: 16,
    int32: 32,
    int64: 64,
  };
  const unsigned: Record<string, number> = {
    uint8: 8,
    uint16: 16,
    uint32: 32,
    uint64: 64,
  };
  if (signed[type]) {
    const bits = BigInt(signed[type]!);
    return [-(1n << (bits - 1n)), (1n << (bits - 1n)) - 1n];
  }
  if (unsigned[type]) {
    const bits = BigInt(unsigned[type]!);
    return [0n, (1n << bits) - 1n];
  }
  return undefined;
}

/** Parse one range endpoint against the builtin bounds (`min`/`max` resolve to them). */
function parseRangeEndpoint(
  endpoint: string,
  builtin: readonly [bigint, bigint],
): bigint | undefined {
  if (endpoint === "min") {
    return builtin[0];
  }
  if (endpoint === "max") {
    return builtin[1];
  }
  return /^[+-]?\d+$/.test(endpoint) ? BigInt(endpoint) : undefined;
}

/** Intersect every single-interval layer; any multi-interval, unparsable or inverted layer omits the bounds entirely. */
function intersectSingleIntervalLayers(
  expressions: readonly string[],
  parseEndpoint: (text: string) => bigint | undefined,
  initialMinimum: bigint,
  initialMaximum: bigint,
): { min: bigint; max: bigint } | undefined {
  let minimum = initialMinimum;
  let maximum = initialMaximum;
  for (const expression of expressions) {
    const intervals = expression.split("|");
    if (intervals.length !== 1) {
      return undefined;
    } // multi-interval → no DOM bounds
    const halves = intervals[0]!.trim().split("..");
    if (halves.length !== 2) {
      return undefined;
    } // not a single interval → no DOM bounds
    const low = parseEndpoint(halves[0]!.trim());
    const high = parseEndpoint(halves[1]!.trim());
    if (low === undefined || high === undefined) {
      return undefined;
    } // unparsable → no DOM bounds
    minimum = low > minimum ? low : minimum;
    maximum = high < maximum ? high : maximum;
  }
  if (minimum > maximum) {
    return undefined;
  } // empty intersection → no DOM bounds
  return { min: minimum, max: maximum };
}
/**
 * Effective [min, max] for a number widget: the intersection of every
 * single-interval range layer, clamped to the builtin's own bounds. ANY
 * multi-interval, unparsable or inverted layer omits the bounds entirely —
 * a DOM min/max admits exactly [min, max], so guessing would widen.
 */
function effectiveNumericBounds(
  field: FormField,
): { min: number; max: number } | undefined {
  const builtin = builtinBounds(field.yangType);
  if (!builtin) {
    return undefined;
  }
  const intersection = intersectSingleIntervalLayers(
    field.restrictions.ranges,
    (endpoint) => parseRangeEndpoint(endpoint, builtin),
    builtin[0],
    builtin[1],
  );
  if (!intersection) {
    return undefined;
  }
  return { min: Number(intersection.min), max: Number(intersection.max) };
}

/** Effective [min, max] for a string's length: same intersection rule, base 0..2^64-1. */
function effectiveLengthBounds(
  field: FormField,
): { min: number; max: number } | undefined {
  const lengths = field.restrictions.lengths;
  if (!lengths.length) {
    return undefined;
  } // no attribute — the builtin string admits any length
  const intersection = intersectSingleIntervalLayers(
    lengths,
    (text) => (/^\d+$/.test(text) ? BigInt(text) : undefined),
    0n,
    (1n << 64n) - 1n,
  );
  if (!intersection) {
    return undefined;
  }
  if (intersection.min > MAX_DOM_BOUND || intersection.max > MAX_DOM_BOUND) {
    return undefined;
  } // beyond 2^53 → omit, never corrupt
  return { min: Number(intersection.min), max: Number(intersection.max) };
}

/** The DOM pattern rides only with exactly one non-inverted, translatable pattern (JS-regex vs XSD-regex). */
function domPattern(field: FormField): string | undefined {
  const patterns = field.restrictions.patterns;
  if (patterns.length !== 1) {
    return undefined;
  }
  const only = patterns[0]!;
  if (only.invertMatch) {
    return undefined;
  }
  const compiled = compileXsdPattern(only.expression);
  if (!compiled) {
    return undefined;
  }
  const source = compiled.source; // "^(?:<translated>)$" by construction
  if (!source.startsWith("^(?:") || !source.endsWith(")$")) {
    return undefined;
  }
  return source.slice(4, -2);
}

/** Bits ride in RFC 6991 position order (explicit or declaration order), not option-declaration order. */
function orderedBits(field: FormField): readonly FormOption[] {
  const positions = new Map(
    field.restrictions.bits.map((bit) => [bit.name, bit.position] as const),
  );
  return field.options
    .map((option, index) => ({
      option,
      position: positions.get(option.value) ?? index,
    }))
    .sort((left, right) => left.position - right.position)
    .map((entry) => entry.option);
}

function choiceSpec(
  model: FormModel,
  choice: FormChoice,
  radioThreshold: number,
): YangFieldSpec {
  return {
    path: choice.path,
    target: "choice",
    widget: choice.cases.length <= radioThreshold ? "radio-group" : "select",
    label: choice.name,
    required: choice.required,
    readOnly: false,
    choice,
    offersNone: !choice.required,
  };
}

function fieldBase(field: FormField): YangFieldSpec {
  return {
    path: field.path,
    target: "field",
    widget: "unsupported",
    label: field.label,
    ...(field.help ? { help: field.help } : {}),
    required: field.required,
    readOnly: field.readOnly,
    ...(field.multiple ? { multiple: true } : {}),
    yangType: field.yangType,
  };
}
function enumerationSpec(
  base: YangFieldSpec,
  field: FormField,
  radioThreshold: number,
): YangFieldSpec {
  return {
    ...base,
    widget: field.options.length <= radioThreshold ? "radio-group" : "select",
    options: field.options,
  };
}
function numberSpec(base: YangFieldSpec, field: FormField): YangFieldSpec {
  const bounds = effectiveNumericBounds(field);
  return {
    ...base,
    widget: "number",
    step: 1,
    ...(bounds ? { min: bounds.min, max: bounds.max } : {}),
  };
}
function stringSpec(base: YangFieldSpec, field: FormField): YangFieldSpec {
  const length = effectiveLengthBounds(field);
  const pattern = domPattern(field);
  return {
    ...base,
    widget: "text",
    ...(pattern ? { pattern } : {}),
    ...(length ? { minLength: length.min, maxLength: length.max } : {}),
  };
}
function fieldWidgetSpec(
  base: YangFieldSpec,
  field: FormField,
  type: string,
  radioThreshold: number,
): YangFieldSpec {
  if (type === "boolean") {
    return { ...base, widget: "switch" };
  }
  if (type === "empty") {
    return { ...base, widget: "presence" };
  }
  if (type === "enumeration") {
    return enumerationSpec(base, field, radioThreshold);
  }
  if (type === "bits") {
    return { ...base, widget: "checkbox-group", options: orderedBits(field) };
  }
  if (NUMBER_WIDGET_TYPES.has(type)) {
    return numberSpec(base, field);
  }
  if (TEXT_INPUTMODE_TYPES[type]) {
    return { ...base, widget: "text", inputmode: TEXT_INPUTMODE_TYPES[type] };
  }
  if (type === "string") {
    return stringSpec(base, field);
  }
  if (TEXT_TYPES.has(type)) {
    // binary carries no character bounds (its length unit is octets); union,
    // leafref, identityref and instance-identifier are plain text.
    return { ...base, widget: "text" };
  }
  return {
    ...base,
    widget: "unsupported",
    reason: `unsupported YANG type '${type}'`,
  };
}
function fieldSpec(field: FormField, radioThreshold: number): YangFieldSpec {
  const base = fieldBase(field);
  if (field.unresolvedType || !field.yangType) {
    return {
      ...base,
      widget: "unsupported",
      reason: "type could not be resolved from the supplied modules",
    };
  }
  return fieldWidgetSpec(base, field, field.yangType, radioThreshold);
}

/**
 * The auto-widget decision for one node addressable by path. A path naming a
 * `FormModel.choices` entry yields the CASE-SELECTOR spec; a path naming a
 * `FormField` yields the field spec; anything else returns `undefined` —
 * never a guessed verdict.
 * @remarks
 * Picks the widget spec (text, number, select, radio, ...) for a field, applying thresholds such as `radioThreshold`.
 *
 * @param model - The form model whose fields and choices are inspected.
 * @param path - The field or choice path to spec.
 * @param options - Spec options (e.g. the radio threshold).
 * @returns The widget spec for the path, or `undefined` when the path matches nothing.
 *
 * @example
 * ```ts
 * const spec = yangFieldSpec(model, '/top/temperature');
 * ```
 *
 * @public
 */
export function yangFieldSpec(
  model: FormModel,
  path: string,
  options: YangFieldSpecOptions = {},
): YangFieldSpec | undefined {
  const radioThreshold = options.radioThreshold ?? 4;
  const choice = model.choices.find((candidate) => candidate.path === path);
  if (choice) {
    return choiceSpec(model, choice, radioThreshold);
  }
  const field = model.fields.find((candidate) => candidate.path === path);
  if (!field) {
    return undefined;
  }
  return fieldSpec(field, radioThreshold);
}
