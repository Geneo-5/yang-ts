import { describe, expect, it, vi } from "vitest";
import { createOperationCompiler } from "../src/yang/operation-compiler.js";
import type { YangModule, YangStatement } from "../src/yang/ast.js";
import type { CompiledOperation } from "../src/yang/compiler.js";

const LOCATION = { offset: 0, line: 1, column: 1 };

function moduleStub(): YangModule {
  return {
    keyword: "module",
    argument: "jail",
    children: [],
    location: LOCATION,
  };
}

function statement(keyword: string, argument?: string): YangStatement {
  return argument === undefined
    ? { keyword, children: [], location: LOCATION }
    : { keyword, argument, children: [], location: LOCATION };
}

function deps() {
  const operations: CompiledOperation[] = [];
  const recordOperation = vi.fn();
  const makeNode = vi.fn();
  return { operations, recordOperation, makeNode };
}

describe("createOperationCompiler jail", () => {
  it("ignores statements that are not rpc/action/notification", () => {
    const { operations, recordOperation, makeNode } = deps();
    const compile = createOperationCompiler({
      operations,
      makeNode,
      recordOperation,
    });

    compile(moduleStub(), statement("leaf", "v"));

    expect(recordOperation).not.toHaveBeenCalled();
    expect(operations).toEqual([]);
  });

  it("falls back to an empty argument in the operation path", () => {
    const { operations, recordOperation, makeNode } = deps();
    const compile = createOperationCompiler({
      operations,
      makeNode,
      recordOperation,
    });

    compile(moduleStub(), statement("action"), "parent");

    const operationPath = recordOperation.mock.calls[0]![5];
    expect(operationPath).toBe("parent/");
  });

  it("scopes an rpc to itself and hands the scope to recordOperation", () => {
    const { operations, recordOperation, makeNode } = deps();
    const compile = createOperationCompiler({
      operations,
      makeNode,
      recordOperation,
    });
    const rpc = statement("rpc", "ping");

    compile(moduleStub(), rpc, "parent", [{ module: "m", name: "n" }]);

    expect(recordOperation).toHaveBeenCalledTimes(1);
    const [
      ops,
      module,
      passedStatement,
      parentSchemaPath,
      ,
      operationPath,
      scope,
      passedMakeNode,
    ] = recordOperation.mock.calls[0]!;
    expect(ops).toBe(operations);
    expect(module.argument).toBe("jail");
    expect(passedStatement).toBe(rpc);
    expect(parentSchemaPath).toEqual([{ module: "m", name: "n" }]);
    expect(operationPath).toBe("parent/ping");
    expect(scope).toHaveLength(1);
    expect(scope[0]!.statement).toBe(rpc);
    expect(passedMakeNode).toBe(makeNode);
  });
});
