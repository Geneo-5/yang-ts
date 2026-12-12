/**
 * Form-field walker extracted from `createFormModel` (ROADMAP audit backlog:
 * one extraction per change). Owns the recursive leaf/leaf-list walk —
 * containers accumulate ancestor constraints, choices expand explicit cases,
 * mandatory leaves ride the case — plus the enum/bit disabled-option jail;
 * every dependency arrives through direct imports (type-only back to
 * `form-model.js`) — no module-level state, no back-reference to the model
 * except the injected types.
 */
import { childOf } from "../yang/parser.js";
import {
  CONTROL_BY_TYPE,
  optionsFromType,
  restrictionsFromType,
  resolvedOfNode,
  constraintsOfNode,
} from "./type-resolution.js";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../yang/compiler.js";
import type {
  FormChoice,
  FormChoiceCase,
  FormConstraint,
  FormField,
  FormOption,
} from "./form-model.js";

export interface WalkContext {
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

/** §7.9 — expand a choice into its explicit/implicit cases and register it. */
function walkChoice(
  schema: CompiledYangSchema,
  node: CompiledSchemaNode,
  context: WalkContext,
  inherited: { constraints: FormConstraint[]; readOnly: boolean },
  fields: FormField[],
  choices: FormChoice[],
): void {
  const path = `${context.parentPath}/${node.name}`;
  const caseList: FormChoiceCase[] = [];
  // §7.9: explicit cases plus every implicit case the compiler materialized.
  for (const caseNode of node.children) {
    if (caseNode.kind !== "case") {
      continue;
    }
    const caseFields: FormField[] = [];
    walkFields(
      schema,
      caseNode.children,
      {
        ...context,
        parentPath: context.parentPath,
        choicePath: path,
        caseName: caseNode.name,
      },
      {
        constraints: [...inherited.constraints, ...constraintsOfNode(caseNode)],
        readOnly: inherited.readOnly || !caseNode.config,
      },
      caseFields,
      choices,
    );
    fields.push(...caseFields);
    // The case's mandatory leaves: "required" only while the case is the
    // active one — read from the compiled node (field.required is forced
    // false inside a case).
    const requiredFieldPaths = caseNode.children
      .filter(
        (child) =>
          child.kind === "leaf" &&
          (child.properties["mandatory"]?.[0]?.argument ?? "") === "true",
      )
      .map((child) => `${context.parentPath}/${child.name}`);
    caseList.push({ name: caseNode.name, requiredFieldPaths });
  }
  const choice: FormChoice = {
    name: node.name,
    path,
    required: (node.properties["mandatory"]?.[0]?.argument ?? "") === "true",
    ...(childOf(node.source, "default")?.argument
      ? { defaultCase: childOf(node.source, "default")!.argument! }
      : {}),
    cases: caseList,
    source: node.source,
  };
  choices.push(choice);
}

/** Deduplicated help text: the node's own description plus typedef/type-layer descriptions. */
function descriptionOf(
  node: CompiledSchemaNode,
  resolved: ReturnType<typeof resolvedOfNode>,
): string {
  const descriptions = [
    childOf(node.source, "description")?.argument,
    ...node.typedefChain.map(
      (typedef) => childOf(typedef, "description")?.argument,
    ),
    ...resolved.layers.map((layer) => childOf(layer, "description")?.argument),
  ].filter(
    (value, index, all): value is string =>
      Boolean(value) && all.indexOf(value) === index,
  );
  return descriptions.join("\n\n");
}

/** Node if-features stay pending constraints: the feature verdict lives in the compiled schema (compiling with `enabledFeatures` drops the node entirely); a raw feature expression needs schema context again. */
function pendingFeatureConstraints(node: CompiledSchemaNode): FormConstraint[] {
  return node.featureRequirements.map(
    (requirement) =>
      ({
        kind: "if-feature",
        expression: requirement.expression,
        source: node.source,
      }) as FormConstraint,
  );
}

/** Truthy `units` argument of the node, if any. */
function unitsOf(node: CompiledSchemaNode): string | undefined {
  return childOf(node.source, "units")?.argument;
}

/** Truthy `default` argument of the node, if any. */
function defaultValueOf(node: CompiledSchemaNode): string | undefined {
  return node.properties["default"]?.[0]?.argument;
}

/** Truthy numeric argument (min-elements/max-elements) of the node, if any. */
function numericPropertyOf(
  node: CompiledSchemaNode,
  name: string,
): number | undefined {
  const argument = node.properties[name]?.[0]?.argument;
  return argument ? Number(argument) : undefined;
}

function mandatoryOf(node: CompiledSchemaNode, context: WalkContext): boolean {
  return (
    (node.properties["mandatory"]?.[0]?.argument ?? "") === "true" ||
    context.keyNames.has(node.name)
  );
}

function insideCaseOf(context: WalkContext): boolean {
  return context.caseName !== undefined && context.choicePath !== undefined;
}

/** §87: a mandatory leaf inside a case is required only while its case is active. */
function requiredOf(node: CompiledSchemaNode, context: WalkContext): boolean {
  return insideCaseOf(context) ? false : mandatoryOf(node, context);
}

function helpSpread(description: string): { help?: string } {
  return description ? { help: description } : {};
}

function unitsSpread(units: string | undefined): { units?: string } {
  return units ? { units } : {};
}

function defaultSpread(defaultValue: string | undefined): {
  defaultValue?: string;
} {
  return defaultValue ? { defaultValue } : {};
}

function elementsSpread(
  key: "minElements" | "maxElements",
  value: number | undefined,
): { minElements?: number; maxElements?: number } {
  return value !== undefined ? { [key]: value } : {};
}

function caseSpread(context: WalkContext): {
  casePath?: string;
  caseName?: string;
} {
  if (context.caseName !== undefined && context.choicePath !== undefined) {
    return { casePath: context.choicePath, caseName: context.caseName };
  }
  return {};
}

/** Build the FormField for one leaf/leaf-list node. */
function buildField(
  schema: CompiledYangSchema,
  node: CompiledSchemaNode,
  path: string,
  context: WalkContext,
  inherited: { constraints: FormConstraint[]; readOnly: boolean },
): FormField {
  const name = node.name;
  const resolved = resolvedOfNode(node, schema);
  const description = descriptionOf(node, resolved);
  const field: FormField = {
    name,
    path,
    module: node.module,
    scope: context.scope,
    control: CONTROL_BY_TYPE[resolved.name] ?? "unsupported",
    yangType: resolved.name,
    label: name,
    ...helpSpread(description),
    ...unitsSpread(unitsOf(node)),
    ...defaultSpread(defaultValueOf(node)),
    // §87: a mandatory leaf inside a case is required only while its case
    // is active — the choice's models carry it instead (see FormChoice).
    required: requiredOf(node, context),
    readOnly: inherited.readOnly || !node.config,
    multiple: node.kind === "leaf-list",
    ...elementsSpread("minElements", numericPropertyOf(node, "min-elements")),
    ...elementsSpread("maxElements", numericPropertyOf(node, "max-elements")),
    options: filterDisabledOptions(
      optionsFromType(resolved),
      node.featureDisabledValues,
    ),
    restrictions: restrictionsFromType(resolved),
    constraints: [
      ...inherited.constraints,
      ...pendingFeatureConstraints(node),
      ...constraintsOfNode(node),
    ],
    source: node.source,
    unresolvedType: resolved.unresolved,
    ...caseSpread(context),
  };
  return field;
}

export function walkFields(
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
      walkFields(
        schema,
        node.children,
        {
          ...context,
          parentPath: path,
          keyNames:
            node.kind === "list" ? new Set(node.keys) : context.keyNames,
        },
        {
          constraints: [...inherited.constraints, ...constraintsOfNode(node)],
          readOnly: inherited.readOnly || !node.config,
        },
        fields,
        choices,
      );
      continue;
    }
    if (node.kind === "choice") {
      walkChoice(schema, node, context, inherited, fields, choices);
      continue;
    }
    if (node.kind !== "leaf" && node.kind !== "leaf-list") {
      continue;
    }
    fields.push(buildField(schema, node, path, context, inherited));
  }
}

/** §48 — drop enum/bit options whose own `if-feature` is disabled (RFC 7950 §9.6.4/§9.7.4). */
export function filterDisabledOptions(
  options: FormOption[],
  disabled: readonly string[] | undefined,
): FormOption[] {
  if (!disabled?.length) {
    return options;
  }
  const disabledNames = new Set(disabled);
  return options.filter((option) => !disabledNames.has(option.value));
}
