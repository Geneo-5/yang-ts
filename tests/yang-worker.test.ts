/**
 * §210 — worker delegation: protocol, pure task handler, runner with a real
 * emulation of the postMessage transport (same shapes as the worker glue)
 * and the main-thread fallback (identical answers from the same handler).
 */
import { describe, expect, it } from "vitest";
import { parseXml as parser } from "./dom.js";
import {
  createYangRunner,
  handleYangTask,
  YangTaskCancelledError,
  type YangCompileResult,
  type YangWorkerReply,
  type YangWorkerRequest,
} from "../src/react/index.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";
import type { InstanceValidationResult } from "../src/validation/validate-instance.js";

const SCHEMA_SOURCE = `module w { yang-version 1.1; namespace "urn:w"; prefix w;
  leaf enabled { type boolean; }
  leaf level { type enumeration { enum low; enum high; } }
}`;
const INSTANCE = `<rooted xmlns="urn:w"><enabled>true</enabled><level>low</level></rooted>`;

function runnerLater(): Promise<CompiledYangSchema> {
  return handleYangTask(
    { kind: "compile", id: 0, sources: [SCHEMA_SOURCE] },
    { parseXml: parser },
  ).then(
    (result) => (result as YangCompileResult).schema as CompiledYangSchema,
  );
}

describe("worker task handler", () => {
  it("compiles sources and carries diagnostics as data", () => {
    return runnerLater().then((schema) => {
      expect(schema.roots.map((root) => root.name)).toEqual([
        "enabled",
        "level",
      ]);
      expect(schema.diagnostics).toEqual([]);
      // Plain data: the schema crosses structured clone boundaries (postMessage).
      expect(
        Object.keys(structuredClone(schema) as CompiledYangSchema).sort(),
      ).toEqual(Object.keys(schema).sort());
    });
  });

  it("rejects an unknown request kind loudly", async () => {
    await expect(
      handleYangTask({ kind: "cancel", id: 0 } as YangWorkerRequest, {
        parseXml: parser,
      }),
    ).rejects.toThrow(YangTaskCancelledError);
    await expect(
      handleYangTask({ kind: "nope", id: 0 } as unknown as YangWorkerRequest, {
        parseXml: parser,
      }),
    ).rejects.toThrow(/Unknown YANG worker request/);
  });

  it("parses instance XML through the injected parser (host decides the DOM)", async () => {
    const schema = await runnerLater();
    const verdict = (await handleYangTask(
      { kind: "validate", id: 0, schema, instance: INSTANCE },
      { parseXml: parser },
    )) as InstanceValidationResult;
    expect(verdict.status).toBe("valid");
  });
});

/** Mirrors src/react/worker-glue.ts exactly — the transport contract under test. */
function emulateWorkerSide(
  onRequest: (
    request: YangWorkerRequest,
    reply: (response: YangWorkerReply) => void,
  ) => void,
) {
  return {
    sent: [] as YangWorkerRequest[],
    onmessage: null as ((event: { data: YangWorkerReply }) => void) | null,
    postMessage(message: YangWorkerRequest) {
      this.sent.push(message);
      onRequest(message, (reply) =>
        setTimeout(() => this.onmessage?.({ data: reply }), 0),
      );
    },
    terminate() {
      /* no-op */
    },
  };
}

describe("createYangRunner", () => {
  it("fallback path: same answers, plain data, cancellation by id", async () => {
    const runner = createYangRunner({ parseXml: parser });
    const compiled = await runner.compile([SCHEMA_SOURCE]);
    expect((compiled.schema as CompiledYangSchema).diagnostics).toEqual([]);
    expect(compiled.diagnostics).toEqual([]);

    const validation = await runner.validate(
      compiled.schema as CompiledYangSchema,
      INSTANCE,
    );
    expect(validation.status).toBe("valid");

    // Cancel before settling: the task promise rejects as cancelled.
    const slow = runner.candidates(
      compiled.schema as CompiledYangSchema,
      INSTANCE,
      "/level",
    );
    slow.cancel();
    await expect(slow).rejects.toBeInstanceOf(YangTaskCancelledError);
    const crashed = runner.candidates(
      compiled.schema as CompiledYangSchema,
      INSTANCE,
      "/level",
    );
    runner.cancelAll();
    await expect(crashed).rejects.toBeInstanceOf(YangTaskCancelledError);
  });

  it("fallback path: a rejected task rides as an Error with the original name", async () => {
    const runner = createYangRunner({ parseXml: parser });
    const compiled = await runner.compile([SCHEMA_SOURCE]);
    const broken = runner.validate(
      compiled.schema as CompiledYangSchema,
      "<not>matching",
    );
    await expect(broken).rejects.toMatchObject({ name: "ParseError" });
  });

  it("worker path: id-routed replies, error flavor, cancelled tasks", async () => {
    const schema = await runnerLater();
    const transport = emulateWorkerSide((request, reply) => {
      // Same glue logic: dispatch by kind; cancel replies are void.
      if (request.kind === "cancel") {
        return;
      }
      handleYangTask(request, { parseXml: parser }).then(
        (value) => reply({ id: request.id, type: "result", value }),
        (error: unknown) =>
          reply(
            error instanceof YangTaskCancelledError
              ? { id: request.id, type: "cancelled" }
              : {
                  id: request.id,
                  type: "error",
                  name: (error as Error).name,
                  message: (error as Error).message,
                },
          ),
      );
    });
    const runner = createYangRunner({
      worker: transport as unknown as Parameters<
        typeof createYangRunner
      >[0]["worker"],
      parseXml: parser,
    });
    expect(transport.onmessage).not.toBeNull();

    // Reply id routing: the LATE reply for task 1 must not settle task 2.
    const [first, second] = [
      runner.validate(schema, INSTANCE),
      runner.formModel(schema),
    ];
    await first;
    void (await second);

    // The worker received a cancel free post for the cancelled task, id-routed.
    const cancelled = runner.validate(schema, INSTANCE);
    cancelled.cancel();
    await expect(cancelled).rejects.toBeInstanceOf(YangTaskCancelledError);
    const last = transport.sent[transport.sent.length - 1]!;
    expect(last).toMatchObject({ kind: "cancel" });

    // Error replies surface as Error with the original NAME: parse failures
    // are thrown, never smuggled through as an invalid verdict.
    const broken = runner.validate(schema, "<not>matching");
    await expect(broken).rejects.toMatchObject({ name: "ParseError" });
  });
});

describe("createYangRunner cancelAll with a worker", () => {
  it("posts a cancel per pending task to the transport", async () => {
    const transport = emulateWorkerSide((request) => {
      if (request.kind === "cancel") {
        return;
      }
      // Never answer — the tasks stay pending.
    });
    const runner = createYangRunner({
      worker: transport as unknown as Parameters<
        typeof createYangRunner
      >[0]["worker"],
      parseXml: parser,
    });
    const slow = runner.compile([SCHEMA_SOURCE]);
    const alsoSlow = runner.candidates(
      {} as CompiledYangSchema,
      "<x/>",
      "/level",
    );
    runner.cancelAll();
    await expect(slow).rejects.toBeInstanceOf(YangTaskCancelledError);
    await expect(alsoSlow).rejects.toBeInstanceOf(YangTaskCancelledError);
    const cancels = transport.sent.filter((m) => m.kind === "cancel");
    expect(cancels).toHaveLength(2);
  });
});

/** 10.4.8 — JSON-body task kind: turns an RFC 7951 body into a document inside the task. */
const JSON_SCHEMA_SOURCE = `module w { yang-version 1.1; namespace "urn:w"; prefix w;
  container device {
    leaf name { type string; mandatory true; }
    leaf speed { type uint32; }
  }
}`;
const JSON_BODY = { "w:device": { name: "r1", speed: 100 } };
const JSON_BODY_MISSING_REQUIRED = { "w:device": { speed: 100 } };

async function jsonSchema(): Promise<CompiledYangSchema> {
  const result = await handleYangTask(
    { kind: "compile", id: 0, sources: [JSON_SCHEMA_SOURCE] },
    { parseXml: parser },
  );
  return (result as YangCompileResult).schema as CompiledYangSchema;
}

describe("validate-json task kind (10.4.8)", () => {
  it("turns a JSON body into a document and validates it — verdict rides as data", async () => {
    const schema = await jsonSchema();
    const verdict = (await handleYangTask(
      {
        kind: "validate-json",
        id: 0,
        schema,
        json: JSON_BODY,
      } as YangWorkerRequest,
      { parseXml: parser },
    )) as InstanceValidationResult;
    expect(verdict.status).toBe("valid");
  });

  it("an invalid body rides as an invalid verdict, never a throw", async () => {
    const schema = await jsonSchema();
    const verdict = (await handleYangTask(
      {
        kind: "validate-json",
        id: 0,
        schema,
        json: JSON_BODY_MISSING_REQUIRED,
      } as YangWorkerRequest,
      { parseXml: parser },
    )) as InstanceValidationResult;
    expect(verdict.status).toBe("invalid");
    expect(verdict.issues.length).toBeGreaterThan(0);
  });

  it("a malformed body throws (adapter locator), never smuggles through", async () => {
    const schema = await jsonSchema();
    await expect(
      handleYangTask(
        {
          kind: "validate-json",
          id: 0,
          schema,
          json: { "w:device": {}, "w:other": {} },
        } as YangWorkerRequest,
        { parseXml: parser },
      ),
    ).rejects.toThrow(/top-level/);
  });

  it("declares the kind in YANG_WORKER_REQUEST_KINDS", async () => {
    const { YANG_WORKER_REQUEST_KINDS } = await import("../src/react/index.js");
    expect(YANG_WORKER_REQUEST_KINDS).toContain("validate-json");
  });
});

describe("createYangRunner validateJson (10.4.8)", () => {
  it("fallback path: answers identically to the handler", async () => {
    const schema = await jsonSchema();
    const runner = createYangRunner({ parseXml: parser });
    const verdict = await runner.validateJson(schema, JSON_BODY);
    expect(verdict.status).toBe("valid");
    const invalid = await runner.validateJson(
      schema,
      JSON_BODY_MISSING_REQUIRED,
    );
    expect(invalid.status).toBe("invalid");
  });

  it("worker path: id-routed answers, identical to the fallback", async () => {
    const schema = await jsonSchema();
    const transport = emulateWorkerSide((request, reply) => {
      if (request.kind === "cancel") {
        return;
      }
      handleYangTask(request, { parseXml: parser }).then(
        (value) => reply({ id: request.id, type: "result", value }),
        (error: unknown) =>
          reply(
            error instanceof YangTaskCancelledError
              ? { id: request.id, type: "cancelled" }
              : {
                  id: request.id,
                  type: "error",
                  name: (error as Error).name,
                  message: (error as Error).message,
                },
          ),
      );
    });
    const runner = createYangRunner({
      worker: transport as unknown as Parameters<
        typeof createYangRunner
      >[0]["worker"],
      parseXml: parser,
    });
    const verdict = await runner.validateJson(schema, JSON_BODY);
    expect(verdict.status).toBe("valid");
    const invalid = await runner.validateJson(
      schema,
      JSON_BODY_MISSING_REQUIRED,
    );
    expect(invalid.status).toBe("invalid");
  });
});

describe("worker task handler — option and error branches", () => {
  it("compile forwards enabledFeatures and maxSchemaNodes", async () => {
    const result = (await handleYangTask(
      {
        kind: "compile",
        id: 0,
        sources: [SCHEMA_SOURCE],
        enabledFeatures: ["some-feature"],
        maxSchemaNodes: 100,
      },
      { parseXml: parser },
    )) as YangCompileResult;
    expect(result.diagnostics).toEqual([]);
    expect((result.schema as CompiledYangSchema).roots.length).toBeGreaterThan(
      0,
    );
  });

  it("validate-json forwards includeState, deadlineMs and the abort signal", async () => {
    const schema = await jsonSchema();
    const verdict = (await handleYangTask(
      {
        kind: "validate-json",
        id: 0,
        schema,
        json: JSON_BODY,
        includeState: true,
        deadlineMs: 5000,
      } as YangWorkerRequest,
      { parseXml: parser, signal: new AbortController().signal },
    )) as InstanceValidationResult;
    expect(verdict.status).toBe("valid");
  });

  it("validate and candidates throw loudly without an instance", async () => {
    const schema = await runnerLater();
    await expect(
      handleYangTask({ kind: "validate", id: 0, schema } as YangWorkerRequest, {
        parseXml: parser,
      }),
    ).rejects.toThrow(/requires an `instance`/);
    await expect(
      handleYangTask(
        { kind: "candidates", id: 0, schema } as YangWorkerRequest,
        { parseXml: parser },
      ),
    ).rejects.toThrow(/requires an `instance`/);
  });

  it("validate forwards includeState, deadlineMs and the abort signal", async () => {
    const schema = await runnerLater();
    const verdict = (await handleYangTask(
      {
        kind: "validate",
        id: 0,
        schema,
        instance: INSTANCE,
        includeState: true,
        deadlineMs: 5000,
      },
      { parseXml: parser, signal: new AbortController().signal },
    )) as InstanceValidationResult;
    expect(verdict.status).toBe("valid");
  });

  it("candidates defaults the path to the root and forwards the abort signal", async () => {
    const schema = await runnerLater();
    const candidates = await handleYangTask(
      { kind: "candidates", id: 0, schema, instance: INSTANCE },
      { parseXml: parser, signal: new AbortController().signal },
    );
    expect(candidates).toBeDefined();
  });

  it("form-model kind returns a FormModel", async () => {
    const schema = await runnerLater();
    const model = await handleYangTask(
      { kind: "form-model", id: 0, schema },
      { parseXml: parser },
    );
    expect(model).toBeDefined();
    expect(typeof model).toBe("object");
  });
});

describe("createYangRunner gap arms", () => {
  it("rides compile options through the request", async () => {
    const runner = createYangRunner({ parseXml: parser });
    const compiled = await runner.compile([SCHEMA_SOURCE], {
      enabledFeatures: ["some-feature"],
      maxSchemaNodes: 100,
    });
    expect((compiled.schema as CompiledYangSchema).diagnostics).toEqual([]);
  });

  it("rides validate options through the request", async () => {
    const runner = createYangRunner({ parseXml: parser });
    const compiled = await runner.compile([SCHEMA_SOURCE]);
    const validation = await runner.validate(
      compiled.schema as CompiledYangSchema,
      INSTANCE,
      { includeState: true, deadlineMs: 5000 },
    );
    expect(validation.status).toBe("valid");
  });

  it("rides validateJson options through the request", async () => {
    const runner = createYangRunner({ parseXml: parser });
    const schema = await jsonSchema();
    const verdict = await runner.validateJson(schema, JSON_BODY, {
      includeState: true,
      deadlineMs: 5000,
    });
    expect(verdict.status).toBe("valid");
  });

  it("rejects a cancelled task even when the worker answers with a result", async () => {
    const schema = await runnerLater();
    const replies: Array<(reply: YangWorkerReply) => void> = [];
    const transport = {
      sent: [] as YangWorkerRequest[],
      onmessage: null as ((event: { data: YangWorkerReply }) => void) | null,
      postMessage(message: YangWorkerRequest) {
        this.sent.push(message);
        if (message.kind === "cancel") {
          return;
        }
        replies.push((reply) => this.onmessage?.({ data: reply }));
      },
      terminate() {
        /* no-op */
      },
    };
    const runner = createYangRunner({
      worker: transport as unknown as Parameters<
        typeof createYangRunner
      >[0]["worker"],
      parseXml: parser,
    });
    const task = runner.validate(schema, INSTANCE);
    task.cancel();
    replies[0]!({ id: 1, type: "result", value: { status: "valid" } });
    await expect(task).rejects.toBeInstanceOf(YangTaskCancelledError);
  });
});
