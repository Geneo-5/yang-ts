import { describe, expect, it } from "vitest";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
} from "../src/index.js";

// Stage 4 regression: RFC 7952 metadata statements are validated. Before this
// fix, metadata was parsed at the statement level but never validated, so a
// malformed metadata block compiled silently.

const loaderNone = {
  async loadModule() {
    return undefined;
  },
};

async function compile(source: string) {
  const modules = [parseYang(source)];
  return compileYangModules(await resolveModuleSet(modules, loaderNone));
}

describe("metadata validation (RFC 7952)", () => {
  it("accepts a well-formed metadata statement on a data node", async () => {
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      container device {
        leaf name {
          type string;
          metadata {
            when "../name = 'x'";
            must ". != 'bad'";
            if-feature "m:feature";
            revision "2026-11-26";
            description "a device name";
            reference "https://example.org/device";
            must-supported "optional";
            must-not-supported "unsupported";
          }
        }
      }
    }`);
    expect(
      schema.diagnostics.filter((item) => item.code === "invalid-metadata"),
    ).toEqual([]);
  });

  it("accepts a well-formed metadata statement on an operation", async () => {
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      rpc get-device {
        input {
          leaf name { type string; }
        }
        output {
          leaf present { type boolean; }
        }
        metadata {
          description "fetch the device";
          revision "2026-11-26";
        }
      }
    }`);
    expect(
      schema.diagnostics.filter((item) => item.code === "invalid-metadata"),
    ).toEqual([]);
  });

  it("rejects a metadata statement in a parent that does not allow it", async () => {
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      leaf name {
        type string;
        metadata {
          description "not allowed here";
        }
      }
      typedef device-name {
        type string;
        metadata {
          description "not allowed here";
        }
      }
    }`);
    const codes = schema.diagnostics.filter(
      (item) => item.code === "invalid-metadata",
    );
    expect(codes.some((item) => item.message.includes("typedef"))).toBe(true);
    // The leaf metadata is legal; only the typedef one is rejected.
    expect(codes.some((item) => item.message.includes("leaf"))).toBe(false);
  });

  it("rejects an unknown metadata substatement", async () => {
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      leaf name {
        type string;
        metadata {
          bogus "not a substatement";
        }
      }
    }`);
    expect(
      schema.diagnostics.some(
        (item) =>
          item.code === "invalid-metadata" && item.message.includes("bogus"),
      ),
    ).toBe(true);
  });

  it("rejects a metadata substatement with no argument", async () => {
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      leaf name {
        type string;
        metadata {
          description;
        }
      }
    }`);
    expect(
      schema.diagnostics.some(
        (item) =>
          item.code === "invalid-metadata" &&
          item.message.includes("description"),
      ),
    ).toBe(true);
  });

  it("rejects a metadata substatement with children", async () => {
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      leaf name {
        type string;
        metadata {
          description { nested; }
        }
      }
    }`);
    expect(
      schema.diagnostics.some(
        (item) =>
          item.code === "invalid-metadata" &&
          item.message.includes("description"),
      ),
    ).toBe(true);
  });

  it("rejects a metadata revision that is not a YYYY-MM-DD date", async () => {
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      leaf name {
        type string;
        metadata {
          revision "26-11-2026";
        }
      }
    }`);
    expect(
      schema.diagnostics.some(
        (item) =>
          item.code === "invalid-metadata" &&
          item.message.includes("YYYY-MM-DD"),
      ),
    ).toBe(true);
  });
});

type Compiled = Awaited<ReturnType<typeof compile>>;

function metadataArg(
  node: {
    metadata?: Record<string, readonly { argument?: string }[]> | undefined;
  },
  key: string,
): string | undefined {
  return node.metadata?.[key]?.[0]?.argument;
}

function deviceLeaf(schema: Compiled) {
  return schema.roots
    .find((root) => root.name === "device")!
    .children.find((child) => child.name === "name")!;
}

function deviceRpc(schema: Compiled) {
  return schema.operations.find(
    (operation) => operation.name === "get-device",
  )!;
}

function expectMetadataRoundTrip(schema: Compiled, revived: Compiled): void {
  const name = deviceLeaf(schema);
  expect(metadataArg(name, "description")).toBe("a device name");
  expect(metadataArg(name, "revision")).toBe("2026-11-26");
  expect(metadataArg(name, "reference")).toBe("https://example.org/device");

  const rpc = deviceRpc(schema);
  expect(metadataArg(rpc, "description")).toBe("fetch the device");
  expect(metadataArg(rpc, "revision")).toBe("2026-11-26");

  const revivedName = deviceLeaf(revived);
  expect(revivedName).toEqual(name);
  expect(metadataArg(revivedName, "description")).toBe("a device name");
  expect(metadataArg(deviceRpc(revived), "description")).toBe(
    "fetch the device",
  );
}

describe("metadata compilation (RFC 7952)", () => {
  it("compiles metadata into the schema and round-trips it through serialization", async () => {
    const { serializeCompiledSchema, deserializeCompiledSchema } =
      await import("../src/yang/serialization.js");
    const schema = await compile(`module meta { yang-version 1.1;
      namespace "urn:meta"; prefix m;
      container device {
        leaf name {
          type string;
          metadata {
            description "a device name";
            revision "2026-11-26";
            reference "https://example.org/device";
          }
        }
      }
      rpc get-device {
        input {
          leaf name { type string; }
        }
        metadata {
          description "fetch the device";
          revision "2026-11-26";
        }
      }
    }`);
    expect(
      schema.diagnostics.filter((item) => item.code === "invalid-metadata"),
    ).toEqual([]);

    // Round-trip: the serialized schema carries the metadata back.
    const revived = deserializeCompiledSchema(
      JSON.parse(JSON.stringify(serializeCompiledSchema(schema))),
    );
    expectMetadataRoundTrip(schema, revived);
  });
});
