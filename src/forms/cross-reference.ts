/**
 * leafref/identityref cross-reference validation for the form model, extracted
 * from form-model.ts (ROADMAP: split the monolithic createFormModel closure).
 * Pure validation work with no closure state — no injected dependencies;
 * local form types arrive type-only from form-model.ts.
 */
import { childrenOf, childOf } from "../yang/parser.js";
import { CompiledYangSchema, isIdentityDerivedFrom } from "../yang/compiler.js";
import { findSchemaNodeByPath } from "../xpath/accessible-tree.js";
import {
  leafrefPathStatementOf,
  xmlNamespaceForPrefix,
} from "../xpath/yang-functions.js";
import { compileModuleExpression } from "../xpath/evaluate-constraints.js";
import type { FormField, FormError } from "./form-model.js";

/**
 * Compiled context that lets form validation check cross-reference types in
 * place of reporting them as pending: `leafref` values are resolved against
 * the anchor element's document with the declared path, and `identityref`
 * values are checked against the schema's identity derivation. Without a
 * context these types remain indeterminate with an explicit pending reason.
 * @public
 */
export interface FormCrossReference {
  /** Compiled schema the leafref paths are evaluated against. */
  schema: CompiledYangSchema;
  /**
   * Instance element the leafref path is evaluated from — normally the field's
   * own data node (or a probe in its parent list entry) so relative paths such
   * as `../route/name` resolve against real sibling data.
   */
  anchor?: Element;
}

/**
 * Returns false when the cross-reference check ran (whether it passed or
 * rejected the value) and true when the type still needs context that was not
 * supplied. Errors are reported through the shared error list.
 */
export function validateCrossReference(
  field: FormField,
  value: unknown,
  errors: FormError[],
  crossReference?: FormCrossReference,
): boolean {
  if (field.yangType !== "leafref" && field.yangType !== "identityref") {
    return false;
  }
  if (!crossReference) {
    return true;
  }
  if (field.multiple) {
    // Leaf-lists of leafref/identityref: every entry is checked against the
    // cross-reference context (RFC 7950 §9.10, §9.9).
    if (!Array.isArray(value)) {
      errors.push({
        code: "type.array",
        message: `${field.label} must be a list of values.`,
      });
      return false;
    }
    let pending = false;
    value.forEach((item, index) => {
      const before = errors.length;
      const verdict = validateCrossReference(
        { ...field, multiple: false },
        item,
        errors,
        crossReference,
      );
      if (verdict) {
        pending = true;
      } else {
        for (const failure of errors.slice(before)) {
          failure.message = `${failure.message} (entry ${index + 1})`;
        }
      }
    });
    return pending;
  }
  return validateSingleCrossReference(field, value, errors, crossReference);
}

function reachedByPath(
  crossReference: FormCrossReference,
  schemaNode: NonNullable<ReturnType<typeof findSchemaNodeByPath>>,
  pathArgument: string,
  text: string,
): Element[] | undefined {
  const compiled = compileModuleExpression(
    crossReference.schema,
    schemaNode.module,
    pathArgument,
    schemaNode.declaredIn ?? schemaNode.module,
  );
  if (!compiled) {
    return undefined;
  }
  try {
    return compiled
      .select({ node: crossReference.anchor! })
      .filter(
        (child): child is Element =>
          (child as Node).nodeType === 1 &&
          (child as Element).textContent === text,
      );
  } catch {
    return undefined;
  }
}

function validateLeafref(
  field: FormField,
  value: unknown,
  errors: FormError[],
  crossReference: FormCrossReference,
  schemaNode: NonNullable<ReturnType<typeof findSchemaNodeByPath>>,
): boolean {
  const text =
    typeof value === "string" || typeof value === "number"
      ? String(value)
      : undefined;
  if (text === undefined || text === "") {
    errors.push({
      code: "type.leafref",
      message: `${field.label} must be a node reference.`,
    });
    return false;
  }
  // Evaluate the declared path against the anchor element but match it
  // against the submitted value: unlike tree validation, the form value is
  // not committed to the element yet. The path may be declared through the
  // typedef chain (e.g. if:interface-ref), not only on the node's type.
  const pathArgument = leafrefPathStatementOf(schemaNode)?.argument;
  if (!pathArgument) {
    return true;
  }
  const reached = reachedByPath(crossReference, schemaNode, pathArgument, text);
  if (reached === undefined) {
    return true;
  }
  if (!reached.length) {
    errors.push({
      code: "constraint.leafref",
      message: `${field.label} does not reference an existing node.`,
    });
    return false;
  }
  return false;
}

function validateIdentityref(
  field: FormField,
  value: unknown,
  errors: FormError[],
  crossReference: FormCrossReference,
): boolean {
  // RFC 7950 section 9.10: an identityref evaluates to an identity derived
  // from one of the type's declared bases. Values may be module-qualified
  // ("module:name"), XML-prefixed (resolved through the anchor element's
  // in-scope xmlns bindings, RFC 7950 §9.10.4) or plain identity names.
  const bases = field.restrictions.bases
    .map((base) => resolveBaseRef(base, field.module, crossReference.schema))
    .filter((base): base is string => Boolean(base));
  if (!bases.length) {
    return true;
  }
  const text = typeof value === "string" ? value.trim() : "";
  if (!text) {
    errors.push({
      code: "type.identityref",
      message: `${field.label} must name an identity.`,
    });
    return false;
  }
  const derived = bases.some((base) =>
    matchesIdentityBase(
      crossReference.schema,
      text,
      base,
      crossReference.anchor,
    ),
  );
  if (!derived) {
    errors.push({
      code: "type.identityref",
      message: `${field.label} must be an identity derived from ${bases.join(", ")}.`,
    });
  }
  return false;
}

function validateSingleCrossReference(
  field: FormField,
  value: unknown,
  errors: FormError[],
  crossReference: FormCrossReference,
): boolean {
  if (field.yangType !== "leafref" && field.yangType !== "identityref") {
    return false;
  }
  if (field.yangType === "leafref") {
    if (!crossReference.anchor) {
      return true;
    }
    const schemaNode = findSchemaNodeByPath(crossReference.schema, field.path);
    if (schemaNode?.resolvedType !== "leafref") {
      return true;
    }
    return validateLeafref(field, value, errors, crossReference, schemaNode);
  }
  return validateIdentityref(field, value, errors, crossReference);
}

/** Resolve a base statement's prefix to the declaring module: qualified by module name or by an imported prefix. */
function resolveBaseRef(
  base: string,
  moduleName: string,
  schema: CompiledYangSchema,
): string | undefined {
  if (!base) {
    return undefined;
  }
  const separator = base.indexOf(":");
  if (separator < 0) {
    return `${moduleName}:${base}`;
  }
  const qualifier = base.slice(0, separator);
  if (schema.modules.some((module) => module.argument === qualifier)) {
    return base;
  }
  const owner = schema.modules.find((module) => module.argument === moduleName);
  const importedName =
    owner &&
    childrenOf(owner, "import").find(
      (importNode) => childOf(importNode, "prefix")?.argument === qualifier,
    )?.argument;
  return importedName
    ? `${importedName}:${base.slice(separator + 1)}`
    : undefined;
}

function matchesIdentityBase(
  schema: CompiledYangSchema,
  value: string,
  base: string,
  anchor?: Element,
): boolean {
  if (value.includes(":")) {
    // XML-prefixed values (RFC 7950 §9.10.4) resolve only through the anchor's
    // in-scope bindings; when the prefix is bound the qualified name decides.
    // Otherwise the value may still be a module-qualified name.
    const qualified = xmlQualifiedIdentity(schema, value, anchor);
    if (qualified) {
      return (
        qualified === base || isIdentityDerivedFrom(schema, qualified, base)
      );
    }
    return value === base || isIdentityDerivedFrom(schema, value, base);
  }
  return schema.identities.some(
    (identity) =>
      identity.name === value &&
      (identity.module === base.slice(0, base.indexOf(":")) ||
        isIdentityDerivedFrom(
          schema,
          `${identity.module}:${identity.name}`,
          base,
        )),
  );
}

/**
 * Resolve an XML-prefixed identityref value to "module:name" through the
 * anchor element's in-scope xmlns bindings (RFC 7950 §9.10.4). Returns
 * undefined when there is no anchor, the prefix is unbound (or bound to a
 * namespace outside the schema) — leaving other resolution paths to try.
 */
function xmlQualifiedIdentity(
  schema: CompiledYangSchema,
  value: string,
  anchor?: Element,
): string | undefined {
  if (!anchor || !value.includes(":")) {
    return undefined;
  }
  const separator = value.indexOf(":");
  const namespace = xmlNamespaceForPrefix(anchor, value.slice(0, separator));
  if (!namespace) {
    return undefined;
  }
  const owner = schema.modules.find(
    (module) => childOf(module, "namespace")?.argument === namespace,
  );
  return owner ? `${owner.argument}:${value.slice(separator + 1)}` : undefined;
}
