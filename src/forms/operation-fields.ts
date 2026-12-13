/**
 * Operation-fields jail — the filter/map cluster that turns compiled
 * rpc/action operations into `FormRpcOperation` descriptors extracted from
 * `createFormModel` (ROADMAP Stage 10: one extraction per change). Owns the
 * notification filter, the rpc/action scope selection, the input/output field
 * walks and the help-text extraction; `fields` and `choices` arrive by
 * reference because both are shared with the data-field walk.
 */
import { childOf, childrenOf } from "../yang/parser.js";
import { walkFields } from "./form-walk.js";
import type {
  CompiledOperation,
  CompiledYangSchema,
} from "../yang/compiler.js";
import type { FormChoice, FormField, FormRpcOperation } from "./form-model.js";

export interface OperationFieldsDeps {
  schema: CompiledYangSchema;
  /** Shared with the data-field walk — input/output fields are pushed in. */
  fields: FormField[];
  /** Shared with the data-field walk — case metadata is pushed in. */
  choices: FormChoice[];
}

export function buildOperationFields(
  deps: OperationFieldsDeps,
): FormRpcOperation[] {
  const { schema, fields, choices } = deps;
  return schema.operations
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
}
