/**
 * 10.1.1 — YANG actions invoke the data resource that holds them
 * (RFC 8040 §3.6), never the /operations subtree. A list-nested action's
 * URL carries the list instance key; the request body wraps input in the
 * action's own module (`<module>:input`).
 */
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  createFormModel,
  createRestconfActionRequest,
  createRestconfRpcRequest,
  formInputToRestconfBody,
  parseYang,
  readRestconfRpcOutput,
  resolveModuleSet,
} from "../src/index.js";
import type { YangPathSegment } from "../src/index.js";

const compile = async (modules: readonly string[]) =>
  compileYangModules(
    await resolveModuleSet(
      modules.map((text) => parseYang(text)),
      {
        async loadModule() {
          return undefined;
        },
      },
    ),
  );

const JUKE = `module juke { yang-version 1.1; namespace "urn:juke"; prefix j;
  container player {
    list track { key title; leaf title { type string; }
      action rewind { input { leaf seconds { type uint32; } } output { leaf done { type boolean; } } } }
  }
}`;

const BASE = `module base { yang-version 1.1; namespace "urn:base"; prefix b;
  container system { list port { key "name"; leaf name { type string; } } }
}`;
const EXTENSION = `module extension { yang-version 1.1; namespace "urn:extension"; prefix e; import base { prefix b; }
  augment /b:system/b:port { action synchronize { output { leaf result { type string; } } } }
}`;

describe("YANG actions → data-resource invocation (RFC 8040 §3.6)", () => {
  it("builds the data-resource URL for a list-nested action, keys included", async () => {
    const schema = await compile([JUKE]);
    const rewind = createFormModel(schema).operations.find(
      (operation) => operation.name === "rewind",
    )!;
    expect(rewind.kind).toBe("action");
    expect(rewind.parentPath).toEqual([
      { module: "juke", name: "player" },
      { module: "juke", name: "track" },
    ]);
    const parent: readonly YangPathSegment[] = [
      { module: "juke", name: "player" },
      {
        module: "juke",
        name: "track",
        keys: [{ name: "title", value: "midnight" }],
      },
    ];
    const request = createRestconfActionRequest(rewind, parent, { seconds: 5 });
    expect(request.method).toBe("POST");
    expect(request.path).toBe(
      "/restconf/data/juke:player/track=midnight/rewind",
    );
    expect(request.headers).toEqual({
      "Content-Type": "application/yang-data+json",
      Accept: "application/yang-data+json",
    });
    expect(request.body).toEqual({ "juke:input": { seconds: 5 } });
  });

  it("carries augment-derived actions with their data-node ancestors", async () => {
    const schema = await compile([BASE, EXTENSION]);
    const synchronize = createFormModel(schema).operations.find(
      (operation) => operation.name === "synchronize",
    )!;
    expect(synchronize.kind).toBe("action");
    expect(synchronize.module).toBe("extension");
    expect(synchronize.parentPath).toEqual([
      { module: "base", name: "system" },
      { module: "base", name: "port" },
    ]);
    const parent: readonly YangPathSegment[] = [
      { module: "base", name: "system" },
      { module: "base", name: "port", keys: [{ name: "name", value: "eth0" }] },
    ];
    const request = createRestconfActionRequest(synchronize, parent);
    expect(request.path).toBe(
      "/restconf/data/base:system/port=eth0/synchronize",
    );
    // The input wrapper follows the action's own module, not the data module.
    expect(request).not.toHaveProperty("body");
  });

  it("refuses to build an action request through the RPC builder", async () => {
    const schema = await compile([JUKE]);
    const rewind = createFormModel(schema).operations.find(
      (operation) => operation.name === "rewind",
    )!;
    expect(() => createRestconfRpcRequest(rewind, { seconds: 5 })).toThrow(
      /createRestconfActionRequest/,
    );
  });

  it("refuses a parent path that does not match the schema", async () => {
    const schema = await compile([JUKE]);
    const rewind = createFormModel(schema).operations.find(
      (operation) => operation.name === "rewind",
    )!;
    const good = [
      { module: "juke", name: "player" },
      {
        module: "juke",
        name: "track",
        keys: [{ name: "title", value: "midnight" }],
      },
    ] as const;
    expect(() =>
      createRestconfActionRequest(rewind, good.slice(0, 1), {}),
    ).toThrow(/parent/);
    expect(() =>
      createRestconfActionRequest(
        rewind,
        [
          { module: "juke", name: "player" },
          {
            module: "juke",
            name: "album",
            keys: [{ name: "title", value: "midnight" }],
          },
        ],
        {},
      ),
    ).toThrow(/parent/);
    expect(() =>
      createRestconfActionRequest(
        rewind,
        [
          { module: "other", name: "player" },
          {
            module: "other",
            name: "track",
            keys: [{ name: "title", value: "midnight" }],
          },
        ],
        {},
      ),
    ).toThrow(/parent/);
  });

  it("omits the body when the action has no input and refuses input otherwise", async () => {
    const schema = await compile([
      `module noin { yang-version 1.1; namespace "urn:noin"; prefix n;
      container box { action kick { output { leaf done { type boolean; } } } } }`,
    ]);
    const kick = createFormModel(schema).operations.find(
      (operation) => operation.name === "kick",
    )!;
    const parent: readonly YangPathSegment[] = [
      { module: "noin", name: "box" },
    ];
    const request = createRestconfActionRequest(kick, parent);
    expect(request.path).toBe("/restconf/data/noin:box/kick");
    expect(request).not.toHaveProperty("body");
    expect(() => createRestconfActionRequest(kick, parent, {})).toThrow(
      /no input/,
    );
  });

  it("builds the input body prefix from the nested action path", async () => {
    const schema = await compile([JUKE]);
    const rewind = createFormModel(schema).operations.find(
      (operation) => operation.name === "rewind",
    )!;
    const input = formInputToRestconfBody(rewind, {
      "/player/track/rewind/input/seconds": 5,
    });
    expect(input).toEqual({ seconds: 5 });
  });

  it("round trips an action invocation on the mock server", async () => {
    const { createMockRestconfServer } =
      await import("../examples/next-static/mock-restconf.mjs");
    const mock = createMockRestconfServer({
      actions: [
        {
          parentKey: "juke:player/track=midnight",
          name: "rewind",
          module: "juke",
          output: { done: true },
        },
      ],
    });
    const base = await mock.listen();
    try {
      const schema = await compile([JUKE]);
      const rewind = createFormModel(schema).operations.find(
        (operation) => operation.name === "rewind",
      )!;
      const request = createRestconfActionRequest(
        rewind,
        [
          { module: "juke", name: "player" },
          {
            module: "juke",
            name: "track",
            keys: [{ name: "title", value: "midnight" }],
          },
        ],
        { seconds: 5 },
      );
      const response = await fetch(base + request.path, {
        method: request.method,
        headers: request.headers,
        ...(request.body ? { body: JSON.stringify(request.body) } : {}),
      });
      expect(response.status).toBe(200);
      expect(readRestconfRpcOutput(rewind, await response.json())).toEqual({
        done: true,
      });
    } finally {
      await mock.close();
    }
  });
});
