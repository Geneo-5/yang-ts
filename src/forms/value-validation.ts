/**
 * Built-in value validation extracted from `createFormModel`'s sibling
 * (ROADMAP audit backlog: one extraction per change). Owns the value
 * primitives (integer bounds, fixed-point scaling, canonical base64), the
 * interval jail and the built-in type jail; `validateCrossReference` arrives
 * through `ValueValidationDeps` — no module-level state, no back-reference
 * to the form model except the injected checker.
 */
import { compileXsdPattern } from "../types/xsd-pattern.js";
import type {
  FormConstraint,
  FormCrossReference,
  FormError,
  FormField,
  FormValidationResult,
} from "./form-model.js";

export interface ValueValidationDeps {
  validateCrossReference: (
    field: FormField,
    value: unknown,
    errors: FormError[],
    crossReference?: FormCrossReference,
  ) => boolean;
}

function absent(value: unknown): boolean {
  return value === undefined || value === null || value === "";
}
export function intBounds(type: string): [bigint, bigint] | undefined {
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
export function decimalScaled(
  value: string,
  fractionDigits: number,
): bigint | undefined {
  if (!/^[+-]?(?:0|[1-9]\d*)(?:\.\d+)?$/.test(value)) {
    return undefined;
  }
  const negative = value.startsWith("-");
  const unsigned = value.replace(/^[+-]/, "");
  const [whole = "0", fraction = ""] = unsigned.split(".");
  if (fraction.length > fractionDigits) {
    return undefined;
  }
  const scaled =
    BigInt(whole) * 10n ** BigInt(fractionDigits) +
    BigInt(
      (fraction + "0".repeat(fractionDigits)).slice(0, fractionDigits) || "0",
    );
  return negative ? -scaled : scaled;
}
function canonicalBase64PaddingValid(value: string, padding: number): boolean {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  if (padding === 2) {
    return (alphabet.indexOf(value[value.length - 3] ?? "") & 15) === 0;
  }
  if (padding === 1) {
    return (alphabet.indexOf(value[value.length - 2] ?? "") & 3) === 0;
  }
  return true;
}
export function base64OctetLength(value: string): number | undefined {
  if (
    value.length % 4 !== 0 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      value,
    )
  ) {
    return undefined;
  }
  const padding = value.endsWith("==") ? 2 : value.endsWith("=") ? 1 : 0;
  if (!canonicalBase64PaddingValid(value, padding)) {
    return undefined;
  }
  return (value.length / 4) * 3 - padding;
}
interface EffectiveIntervalConstraint {
  expression: string;
  minimum: bigint;
  maximum: bigint;
}
function inheritedIntervals(
  expressions: readonly string[],
  minimum: bigint,
  maximum: bigint,
  decimalDigits?: number,
): EffectiveIntervalConstraint[] {
  let inheritedMinimum = minimum;
  let inheritedMaximum = maximum;
  const constraints: EffectiveIntervalConstraint[] = [];
  const parse = (endpoint: string): bigint | undefined => {
    if (endpoint === "min") {
      return inheritedMinimum;
    }
    if (endpoint === "max") {
      return inheritedMaximum;
    }
    return decimalDigits === undefined
      ? /^[+-]?\d+$/.test(endpoint)
        ? BigInt(endpoint)
        : undefined
      : decimalScaled(endpoint, decimalDigits);
  };
  // The caller passes base-most first so derived restrictions narrow them.
  for (const expression of expressions) {
    constraints.push({
      expression,
      minimum: inheritedMinimum,
      maximum: inheritedMaximum,
    });
    const parseable = (endpoint: string): boolean =>
      endpoint === "min" ||
      endpoint === "max" ||
      (decimalDigits === undefined
        ? /^[+-]?\d+$/.test(endpoint)
        : decimalScaled(endpoint, decimalDigits) !== undefined);
    const intervals = expression.split("|").map((part) => {
      // RFC 7950 range syntax allows whitespace around the ".." separator.
      const [lowText = "", highText] = part.trim().split("..");
      const highTrimmed = (highText ?? lowText).trim();
      return [parse(lowText.trim()), parse(highTrimmed)] as const;
    });
    // An unparsable endpoint is invalid syntax (RFC 7950 §9.2.4): the
    // expression's garbage must not widen the inherited bounds for the next
    // derived restriction.
    if (
      intervals.some((interval, index) => {
        const endpoints = expression.split("|")[index]!.trim().split("..");
        return endpoints.some((endpoint) => !parseable(endpoint.trim()));
      })
    ) {
      constraints.push({
        expression,
        minimum: inheritedMinimum,
        maximum: inheritedMaximum,
      });
      continue;
    }
    const lows = intervals
      .map((interval) => interval[0])
      .filter((value): value is bigint => value !== undefined);
    const highs = intervals
      .map((interval) => interval[1])
      .filter((value): value is bigint => value !== undefined);
    if (lows.length) {
      inheritedMinimum = lows.reduce((a, b) => (a < b ? a : b));
    }
    if (highs.length) {
      inheritedMaximum = highs.reduce((a, b) => (a > b ? a : b));
    }
  }
  return constraints;
}
function parseIntervalEndpoint(
  endpoint: string,
  decimalDigits: number | undefined,
  bounds: readonly [bigint, bigint] | undefined,
): bigint | undefined {
  if (endpoint === "min") {
    return bounds?.[0];
  }
  if (endpoint === "max") {
    return bounds?.[1];
  }
  return decimalDigits === undefined
    ? /^[+-]?\d+$/.test(endpoint)
      ? BigInt(endpoint)
      : undefined
    : decimalScaled(endpoint, decimalDigits);
}
function intervalEndpointUsable(
  endpoint: string,
  decimalDigits: number | undefined,
  bounds: readonly [bigint, bigint] | undefined,
): boolean {
  // An endpoint that is neither min/max nor parseable for the scale makes
  // the interval unusable: it matches nothing (fail closed) instead of
  // standing for unbounded and silently satisfying every value.
  return (
    endpoint === "min" ||
    endpoint === "max" ||
    parseIntervalEndpoint(endpoint, decimalDigits, bounds) !== undefined
  );
}
function intervalPartMatches(
  value: bigint,
  part: string,
  decimalDigits: number | undefined,
  bounds: readonly [bigint, bigint] | undefined,
): boolean {
  const [lowText = "", highText] = part.trim().split("..");
  const low = lowText.trim();
  const high = (highText ?? low).trim();
  if (
    !intervalEndpointUsable(low, decimalDigits, bounds) ||
    !intervalEndpointUsable(high, decimalDigits, bounds)
  ) {
    return false;
  }
  const lo = parseIntervalEndpoint(low, decimalDigits, bounds);
  const hi = parseIntervalEndpoint(high, decimalDigits, bounds);
  return (lo === undefined || value >= lo) && (hi === undefined || value <= hi);
}
function inIntervals(
  value: bigint,
  expression: string,
  decimalDigits?: number,
  bounds?: readonly [bigint, bigint],
): boolean {
  return expression
    .split("|")
    .some((part) => intervalPartMatches(value, part, decimalDigits, bounds));
}

function validateUnionType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean | undefined {
  const members = field.restrictions.unionMembers ?? [];
  if (!members.length) {
    return undefined;
  }
  let indeterminate = false;
  for (const member of members) {
    const candidate: FormField = {
      ...field,
      yangType: member.name,
      control: member.control,
      options: member.options,
      unresolvedType: member.unresolved,
      restrictions: member.restrictions,
    };
    const branchErrors: FormError[] = [];
    const result = validateType(candidate, value, branchErrors);
    if (result === true) {
      return true;
    }
    if (result === undefined) {
      indeterminate = true;
    }
  }
  if (indeterminate) {
    return undefined;
  }
  errors.push({
    code: "type.union",
    message: `${field.label} does not match any member type.`,
  });
  return false;
}

function validateBooleanType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean {
  if (
    value === true ||
    value === false ||
    value === "true" ||
    value === "false"
  ) {
    return true;
  }
  errors.push({
    code: "type.boolean",
    message: `${field.label} must be true or false.`,
  });
  return false;
}

function validateEnumerationType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean {
  if (field.options.some((option) => option.value === value)) {
    return true;
  }
  errors.push({
    code: "type.enum",
    message: `Choose one of: ${field.options.map((option) => option.label).join(", ")}.`,
  });
  return false;
}

function validateBitsType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean {
  const selected = Array.isArray(value)
    ? value.map(String)
    : typeof value === "string"
      ? value.trim().split(/\s+/).filter(Boolean)
      : [];
  const allowed = new Set(field.options.map((option) => option.value));
  const invalid = selected.filter((bit) => !allowed.has(bit));
  if (invalid.length) {
    errors.push({
      code: "type.bits",
      message: `Unknown bit${invalid.length > 1 ? "s" : ""}: ${invalid.join(", ")}.`,
    });
    return false;
  }
  if (new Set(selected).size !== selected.length) {
    errors.push({
      code: "type.bits.duplicate",
      message: "A bit may only be selected once.",
    });
    return false;
  }
  return true;
}

function validateBinaryType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean {
  if (typeof value !== "string") {
    errors.push({
      code: "type.binary",
      message: `${field.label} must be base64 text.`,
    });
    return false;
  }
  const octets = base64OctetLength(value);
  if (octets === undefined) {
    errors.push({
      code: "type.binary.base64",
      message: `${field.label} must use canonical base64 encoding.`,
    });
    return false;
  }
  for (const constraint of inheritedIntervals(
    [...field.restrictions.lengths].reverse(),
    0n,
    (1n << 64n) - 1n,
  )) {
    if (
      !inIntervals(BigInt(octets), constraint.expression, undefined, [
        constraint.minimum,
        constraint.maximum,
      ])
    ) {
      errors.push({
        code: "constraint.length",
        message: `${field.label} has a decoded length outside ${constraint.expression} octets.`,
      });
      return false;
    }
  }
  return true;
}

function validateStringType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean {
  if (typeof value !== "string") {
    errors.push({
      code: "type.string",
      message: `${field.label} must be text.`,
    });
    return false;
  }
  const length = BigInt([...value].length);
  for (const constraint of inheritedIntervals(
    [...field.restrictions.lengths].reverse(),
    0n,
    (1n << 64n) - 1n,
  )) {
    if (
      !inIntervals(length, constraint.expression, undefined, [
        constraint.minimum,
        constraint.maximum,
      ])
    ) {
      errors.push({
        code: "constraint.length",
        message: `${field.label} has a length outside ${constraint.expression}.`,
      });
      return false;
    }
  }
  for (const patternRestriction of field.restrictions.patterns) {
    // RFC 7950 section 9.4.6.2: `modifier invert-match` inverts the
    // satisfaction of this one pattern (not the whole conjunction).
    const invert = patternRestriction.invertMatch;
    const pattern = compileXsdPattern(patternRestriction.expression);
    if (!pattern) {
      continue;
    } // pending patterns surface through unsupportedPattern
    const matched = pattern.test(value);
    if (invert ? matched : !matched) {
      errors.push({
        code: "constraint.pattern",
        message: invert
          ? `${field.label} matches the forbidden pattern '${patternRestriction.expression}'.`
          : `${field.label} does not match pattern '${patternRestriction.expression}'.`,
      });
      return false;
    }
  }
  return true;
}

function withinDeclaredRanges(
  field: FormField,
  scaled: bigint,
  minimum: bigint,
  maximum: bigint,
  decimalDigits: number | undefined,
  errors: FormError[],
): boolean {
  for (const constraint of inheritedIntervals(
    [...field.restrictions.ranges].reverse(),
    minimum,
    maximum,
    decimalDigits,
  )) {
    if (
      !inIntervals(scaled, constraint.expression, decimalDigits, [
        constraint.minimum,
        constraint.maximum,
      ])
    ) {
      errors.push({
        code: "constraint.range",
        message: `${field.label} must be within ${constraint.expression}.`,
      });
      return false;
    }
  }
  return true;
}
function validateIntegerType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean {
  if (typeof value === "number" && !Number.isSafeInteger(value)) {
    errors.push({
      code: "type.integer.precision",
      message: `${field.label} must be supplied as a string when it exceeds JavaScript's safe integer range.`,
    });
    return false;
  }
  const text = typeof value === "bigint" ? value.toString() : String(value);
  if (!/^[+-]?\d+$/.test(text)) {
    errors.push({
      code: "type.integer",
      message: `${field.label} must be an integer.`,
    });
    return false;
  }
  const integer = BigInt(text);
  const [minimum, maximum] = intBounds(field.yangType)!;
  if (integer < minimum || integer > maximum) {
    errors.push({
      code: "constraint.range",
      message: `${field.label} is outside the ${field.yangType} range.`,
    });
    return false;
  }
  return withinDeclaredRanges(
    field,
    integer,
    minimum,
    maximum,
    undefined,
    errors,
  );
}

function decimal64DigitsValid(
  digits: number | undefined,
  value: unknown,
): digits is number {
  return (
    digits !== undefined &&
    digits >= 1 &&
    digits <= 18 &&
    (typeof value === "string" || typeof value === "number")
  );
}
function validateDecimal64Type(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean {
  const digits = field.restrictions.fractionDigits;
  if (!decimal64DigitsValid(digits, value)) {
    errors.push({
      code: "type.decimal64",
      message: `${field.label} must be a decimal value.`,
    });
    return false;
  }
  const scaled = decimalScaled(String(value), digits);
  if (scaled === undefined) {
    errors.push({
      code: "type.decimal64.precision",
      message: `${field.label} supports at most ${digits} fractional digits.`,
    });
    return false;
  }
  const decimalMinimum = -(1n << 63n);
  const decimalMaximum = (1n << 63n) - 1n;
  if (scaled < decimalMinimum || scaled > decimalMaximum) {
    errors.push({
      code: "constraint.decimal64.range",
      message: `${field.label} is outside the decimal64 range for ${digits} fraction digits.`,
    });
    return false;
  }
  return withinDeclaredRanges(
    field,
    scaled,
    decimalMinimum,
    decimalMaximum,
    digits,
    errors,
  );
}

function dispatchBuiltinType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean | undefined {
  switch (field.yangType) {
    case "union":
      return validateUnionType(field, value, errors);
    case "boolean":
      return validateBooleanType(field, value, errors);
    case "enumeration":
      return validateEnumerationType(field, value, errors);
    case "bits":
      return validateBitsType(field, value, errors);
    case "binary":
      return validateBinaryType(field, value, errors);
    case "string":
      return validateStringType(field, value, errors);
  }
  return undefined;
}
function validateType(
  field: FormField,
  value: unknown,
  errors: FormError[],
): boolean | undefined {
  if (
    field.unresolvedType ||
    (field.control === "unsupported" && field.yangType !== "union")
  ) {
    return undefined;
  }
  const builtin = dispatchBuiltinType(field, value, errors);
  if (builtin !== undefined) {
    return builtin;
  }
  if (intBounds(field.yangType)) {
    return validateIntegerType(field, value, errors);
  }
  if (field.yangType === "decimal64") {
    return validateDecimal64Type(field, value, errors);
  }
  return undefined;
}

function absentResult(field: FormField): FormValidationResult {
  const errors: FormError[] = [];
  // §87: a mandatory leaf inside a choice case is required only while its
  // case is the active one; choice exclusivity is the UI's/validator's call
  // (model.choices carries the cases' mandatory field paths).
  if (field.required && field.casePath === undefined) {
    errors.push({
      code: "required",
      message: `${field.label} is required.`,
    });
  }
  if (
    field.multiple &&
    field.minElements !== undefined &&
    field.minElements > 0
  ) {
    errors.push({
      code: "constraint.min-elements",
      message: `${field.label} needs at least ${field.minElements} value(s).`,
    });
  }
  const pending = field.constraints;
  return {
    status: errors.length
      ? "invalid"
      : pending.length
        ? "indeterminate"
        : "valid",
    errors,
    pending,
  };
}

function pushElementConstraintErrors(
  field: FormField,
  value: unknown[],
  errors: FormError[],
): void {
  if (field.minElements !== undefined && value.length < field.minElements) {
    errors.push({
      code: "constraint.min-elements",
      message: `${field.label} needs at least ${field.minElements} value(s).`,
    });
  }
  if (field.maxElements !== undefined && value.length > field.maxElements) {
    errors.push({
      code: "constraint.max-elements",
      message: `${field.label} allows at most ${field.maxElements} value(s).`,
    });
  }
  if (
    new Set(value.map((item) => JSON.stringify(item))).size !== value.length
  ) {
    errors.push({
      code: "constraint.unique",
      message: `${field.label} cannot contain duplicate values.`,
    });
  }
}
function multipleResult(
  field: FormField,
  value: unknown[],
  errors: FormError[],
): boolean | undefined {
  pushElementConstraintErrors(field, value, errors);
  const single = { ...field, multiple: false };
  let unknown = false;
  let result: boolean | undefined;
  for (const item of value) {
    const valid = validateType(single, item, errors);
    if (valid === false) {
      result = false;
    }
    if (valid === undefined) {
      unknown = true;
    }
  }
  if (result !== false) {
    result = unknown ? undefined : true;
  }
  return result;
}

function unsupportedPatternDetected(field: FormField): boolean {
  const hasPattern = field.restrictions.patterns.length > 0;
  return (
    hasPattern &&
    (field.yangType !== "string" ||
      field.restrictions.patterns.some(
        (patternRestriction) =>
          !compileXsdPattern(patternRestriction.expression),
      ))
  );
}
function appendPendingConstraints(
  pending: FormConstraint[],
  field: FormField,
  crossReferencePending: boolean,
  unsupportedPattern: boolean,
): void {
  if (crossReferencePending) {
    pending.push({
      kind: "unsupported",
      expression: `${field.yangType} requires cross-reference/schema validation`,
      source: field.source,
    });
  }
  if (unsupportedPattern) {
    pending.push({
      kind: "unsupported",
      expression: "pattern requires XML Schema regular-expression evaluation",
      source: field.source,
    });
  }
  if (field.unresolvedType) {
    pending.push({
      kind: "unsupported",
      expression: `type '${field.yangType}' was not resolved`,
      source: field.source,
    });
  }
}
function applyCrossReferenceVerdict(
  result: boolean | undefined,
  field: FormField,
  crossReferencePending: boolean,
): boolean | undefined {
  // A cross-reference type has no generic value check of its own; when the
  // context-backed cross-reference check ran, it is the value's verdict.
  if (
    result === undefined &&
    (field.yangType === "leafref" || field.yangType === "identityref") &&
    !crossReferencePending
  ) {
    return true;
  }
  return result;
}
function finalValidationResult(
  errors: FormError[],
  pending: FormConstraint[],
  result: boolean | undefined,
  unsupportedConstraint: boolean,
): FormValidationResult {
  if (errors.length) {
    return { status: "invalid", errors, pending };
  }
  if (result === undefined || pending.length || unsupportedConstraint) {
    return { status: "indeterminate", errors, pending };
  }
  return { status: "valid", errors, pending };
}
export function createValueValidator(deps: ValueValidationDeps) {
  const { validateCrossReference } = deps;

  /** Validate requiredness and the built-in type/restrictions we can evaluate safely. */
  function validateFormValue(
    field: FormField,
    value: unknown,
    crossReference?: FormCrossReference,
  ): FormValidationResult {
    const errors: FormError[] = [];
    if (absent(value)) {
      return absentResult(field);
    }
    let result: boolean | undefined;
    if (field.multiple) {
      if (!Array.isArray(value)) {
        errors.push({
          code: "type.array",
          message: `${field.label} must be a list of values.`,
        });
        result = false;
      } else {
        result = multipleResult(field, value, errors);
      }
    } else {
      result = validateType(field, value, errors);
    }
    const crossReferencePending = validateCrossReference(
      field,
      value,
      errors,
      crossReference,
    );
    result = applyCrossReferenceVerdict(result, field, crossReferencePending);
    const unsupportedPattern = unsupportedPatternDetected(field);
    const pending = [...field.constraints];
    appendPendingConstraints(
      pending,
      field,
      crossReferencePending,
      unsupportedPattern,
    );
    const unsupportedConstraint =
      unsupportedPattern ||
      crossReferencePending ||
      field.yangType === "instance-identifier";
    return finalValidationResult(
      errors,
      pending,
      result,
      unsupportedConstraint,
    );
  }

  return validateFormValue;
}
