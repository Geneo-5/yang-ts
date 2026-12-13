/**
 * Identifier-checks jail — the leafref / instance-identifier cluster extracted
 * from `validateDataTree` (ROADMAP Stage 10: one extraction per change).
 * Owns `requireInstanceDisabled`, `checkLeafrefs`, `validateParsedIdentifier`
 * and `checkInstanceIdentifiers`; every dependency arrives through
 * `IdentifierChecksDeps` — no module-level state.
 */
import { childOf } from "../yang/parser.js";
import {
  createLeafrefResolver,
  leafrefPathStatementOf,
} from "../xpath/yang-functions.js";
import {
  parseInstanceIdentifier,
  validateInstanceIdentifierSchema,
  resolvesInstanceIdentifier,
} from "./instance-identifier.js";
import { elementsOf } from "./tree-walk.js";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../yang/compiler.js";
import type { ValidationIssueCode } from "./validate-instance.js";

export interface IdentifierChecksChannels {
  issue: (
    code: ValidationIssueCode,
    schemaNode: CompiledSchemaNode,
    message: string,
  ) => void;
  markIndeterminate: () => void;
}

export interface IdentifierChecksDeps {
  schema: CompiledYangSchema;
  resolveLeafref: ReturnType<typeof createLeafrefResolver>;
  channels: IdentifierChecksChannels;
}

export interface IdentifierChecks {
  requireInstanceDisabled: (node: CompiledSchemaNode) => boolean;
  checkLeafrefs: (element: Element, schemaNode: CompiledSchemaNode) => void;
  checkInstanceIdentifiers: (
    element: Element,
    schemaNode: CompiledSchemaNode,
    store: Document,
  ) => void;
}

export function createIdentifierChecks(
  deps: IdentifierChecksDeps,
): IdentifierChecks {
  const { schema, resolveLeafref, channels } = deps;
  const { issue, markIndeterminate } = channels;

  // require-instance lives on the `type` statement (refine copies land on the node's properties).
  const requireInstanceDisabled = (node: CompiledSchemaNode): boolean =>
    (node.type
      ? childOf(node.type, "require-instance")?.argument
      : undefined) === "false" ||
    node.properties["require-instance"]?.[0]?.argument === "false";

  const validateParsedIdentifier = (
    value: string,
    schemaNode: CompiledSchemaNode,
    element: Element,
    store: Document,
    requireInstance: boolean,
  ): void => {
    const parsed = parseInstanceIdentifier(value, element);
    if (!parsed.ok) {
      issue(
        "instance-identifier-invalid",
        schemaNode,
        `instance-identifier '${schemaNode.path}' is not a valid instance-identifier: ${parsed.reason}`,
      );
      return;
    }
    const schemaError = validateInstanceIdentifierSchema(
      schema,
      parsed.steps,
      requireInstance ? schemaNode : undefined,
    );
    if (schemaError) {
      issue(
        "instance-identifier-invalid",
        schemaNode,
        `instance-identifier '${schemaNode.path}' is not valid for the schema: ${schemaError}`,
      );
      return;
    }
    if (
      requireInstance &&
      !resolvesInstanceIdentifier(store, parsed.steps, schema)
    ) {
      issue(
        "instance-identifier-dangling",
        schemaNode,
        `instance-identifier of '${schemaNode.path}' does not resolve in the instance`,
      );
    }
  };

  function checkLeafrefs(
    element: Element,
    schemaNode: CompiledSchemaNode,
  ): void {
    if (
      schemaNode.resolvedType === "leafref" &&
      !requireInstanceDisabled(schemaNode)
    ) {
      const targets = resolveLeafref(schemaNode, element);
      if (targets === undefined) {
        // A path that cannot even be compiled (constraint referencing an
        // unresolvable QName of its declaring module) leaves the constraint
        // undecidable: indeterminate, not dangling.
        if (leafrefPathStatementOf(schemaNode)) {
          markIndeterminate();
        }
      } else if (targets.length === 0) {
        issue(
          "leafref-dangling",
          schemaNode,
          `leafref '${schemaNode.path}' does not resolve in the instance`,
        );
      }
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") {
        checkLeafrefs(element, child);
        continue;
      }
      for (const entry of elementsOf(element, child)) {
        checkLeafrefs(entry, child);
      }
    }
  }

  function checkInstanceIdentifiers(
    element: Element,
    schemaNode: CompiledSchemaNode,
    store: Document,
  ): void {
    if (
      schemaNode.resolvedType === "instance-identifier" &&
      schemaNode.kind === "leaf"
    ) {
      validateParsedIdentifier(
        element.textContent ?? "",
        schemaNode,
        element,
        store,
        !requireInstanceDisabled(schemaNode),
      );
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") {
        checkInstanceIdentifiers(element, child, store);
        continue;
      }
      for (const entry of elementsOf(element, child)) {
        checkInstanceIdentifiers(entry, child, store);
      }
    }
  }

  return { requireInstanceDisabled, checkLeafrefs, checkInstanceIdentifiers };
}
