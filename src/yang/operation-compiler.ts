/**
 * Operation-compilation jail — the `compileOperation` closure extracted from
 * `compileYangModules` (ROADMAP Stage 10: one extraction per change). Owns
 * the keyword gate, the operation path and the RFC 7950 §6.2.1 operation
 * scope; `recordOperation` arrives injected — no module-level state.
 */
import type { YangModule, YangStatement } from "./ast.js";
import type { ScopeLevel } from "./family-index.js";
import type { CompiledOperation, MakeNode } from "./compiler.js";

export interface OperationCompilerDeps {
  operations: CompiledOperation[];
  makeNode: MakeNode;
  recordOperation: (
    operations: CompiledOperation[],
    module: YangModule,
    statement: YangStatement,
    parentSchemaPath: readonly { module: string; name: string }[],
    sourceModule: YangModule,
    operationPath: string,
    operationScope: readonly ScopeLevel[],
    makeNode: MakeNode,
  ) => void;
}

export type CompileOperation = (
  module: YangModule,
  statement: YangStatement,
  parentPath?: string,
  parentSchemaPath?: readonly { module: string; name: string }[],
  sourceModule?: YangModule,
) => void;

export function createOperationCompiler(
  deps: OperationCompilerDeps,
): CompileOperation {
  const { operations, makeNode, recordOperation } = deps;
  return (
    module,
    statement,
    parentPath = "",
    parentSchemaPath = [],
    sourceModule = module,
  ) => {
    if (
      statement.keyword !== "rpc" &&
      statement.keyword !== "action" &&
      statement.keyword !== "notification"
    ) {
      return;
    }
    const operationPath = `${parentPath}/${statement.argument ?? ""}`;
    // RFC 7950 §6.2.1: the operation and its input/output each scope the
    // definitions declared inside them to themselves and their descendants.
    const operationScope: ScopeLevel[] = [
      { statement, document: sourceModule },
    ];
    recordOperation(
      operations,
      module,
      statement,
      parentSchemaPath,
      sourceModule,
      operationPath,
      operationScope,
      makeNode,
    );
  };
}
