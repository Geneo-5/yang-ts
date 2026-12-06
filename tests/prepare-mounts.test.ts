import { describe, expect, it } from "vitest";
import { parseXml } from "./dom.js";
import { compileYangModules, parseYang, resolveModuleSet, createRestconfClient } from "../src/index.js";
import { prepareSchemaMounts } from "../src/restconf/prepare-mounts.js";
import type { CompiledYangSchema } from "../src/yang/compiler.js";

const MOUNTED_SOURCE = `module jail {
  yang-version 1.1;
  namespace "urn:jail"; prefix j;
  container jail { leaf v { type string; } }
}`;

const SCHEMA_SOURCE = `module mounted {
  yang-version 1.1;
  namespace "urn:mounted"; prefix m;
  container root {
    mount-point "root";
    leaf name { type string; }
  }
}`;

const LIST_SCHEMA_SOURCE = `module mounted {
  yang-version 1.1;
  namespace "urn:mounted"; prefix m;
  list root {
    key "id";
    mount-point "root";
    leaf id { type string; }
    leaf name { type string; }
  }
}`;

async function compile(source: string): Promise<CompiledYangSchema> {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], { async loadModule() { return undefined; } });
  return compileYangModules(moduleSet);
}

function synchronousAnswer(answer: unknown): import("../src/validation/validate-instance.js").MountedSchemaResult {
  if (answer === undefined || answer === null || typeof (answer as { then?: unknown }).then === "function") {
    throw new Error("provider must answer synchronously");
  }
  return answer as import("../src/validation/validate-instance.js").MountedSchemaResult;
}

interface Routes {
  schemaMounts?: unknown;
  schemaMountsStatus?: number;
  library?: unknown;
  libraryStatus?: number;
  moduleSource?: string;
  moduleStatus?: number;
}

function jsonResponse(payload: unknown): Response {
  return { ok: true, status: 200, json: async () => payload, text: async () => JSON.stringify(payload), headers: new Headers() } as unknown as Response;
}
function yangResponse(text: string): Response {
  return { ok: true, status: 200, text: async () => text, headers: new Headers() } as unknown as Response;
}
function errorResponse(status: number): Response {
  return { ok: false, status, statusText: "Error", json: async () => ({}), text: async () => "", headers: new Headers() } as unknown as Response;
}

function fakeFetch(routes: Routes, seen: string[]): typeof fetch {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    seen.push(url);
    if (url.endsWith("/ietf-yang-schema-mount:schema-mounts")) {
      if (routes.schemaMountsStatus !== undefined && routes.schemaMountsStatus !== 200) return errorResponse(routes.schemaMountsStatus);
      if (routes.schemaMounts === undefined) return errorResponse(404);
      return jsonResponse(routes.schemaMounts);
    }
    if (url.endsWith("/ietf-yang-library:yang-library")) {
      if (routes.libraryStatus !== undefined && routes.libraryStatus !== 200) return errorResponse(routes.libraryStatus);
      if (routes.library === undefined) return errorResponse(404);
      return jsonResponse({ "ietf-yang-library:yang-library": routes.library });
    }
    if (url === "http://unused/jail.yang") {
      if (routes.moduleStatus !== undefined && routes.moduleStatus !== 200) return errorResponse(routes.moduleStatus);
      return yangResponse(routes.moduleSource ?? MOUNTED_SOURCE);
    }
    return errorResponse(404);
  }) as typeof fetch;
}

function libraryPayload(overrides: Record<string, unknown> = {}) {
  return {
    "content-id": "mounted-1",
    "module-set": [{
      name: "jail",
      module: [{ name: "jail", revision: "2026-01-01", namespace: "urn:jail", location: "http://unused/jail.yang", ...overrides }],
    }],
  };
}

function schemaMountsPayload(mountPoints: unknown[], namespaces: unknown[] = [{ prefix: "m", uri: "urn:mounted" }]) {
  return { namespace: namespaces, "mount-point": mountPoints };
}

async function setup(routes: Routes, documentSource = `<root xmlns="urn:mounted"><name>x</name></root>`, schemaSource = SCHEMA_SOURCE) {
  const schema = await compile(schemaSource);
  const document = parseXml(documentSource);
  const seen: string[] = [];
  const fetchImpl = fakeFetch(routes, seen);
  const client = createRestconfClient({ baseUrl: "http://unused", fetchImpl });
  const prepared = await prepareSchemaMounts({ client, schema, document, baseUrl: "http://unused", fetchImpl });
  return { schema, document, seen, prepared };
}

const JAIL_SOURCE = `module jail {
  yang-version 1.1;
  namespace "urn:mounted"; prefix m;
  container root {
    leaf extra { type string; }
  }
}`;

const INLINE_ENTRY = { module: "mounted", label: "root", inline: {} };
const SHARED_ENTRY = { module: "mounted", label: "root", "shared-schema": { "parent-reference": ["/m:root"] } };

describe("prepareSchemaMounts (2.9.5)", () => {
  it("answers a void verdict when /schema-mounts carries no entry for the instance", async () => {
    const { document, prepared } = await setup({ schemaMounts: schemaMountsPayload([]) });
    expect(prepared.report).toHaveLength(1);
    expect(prepared.report[0]?.status).toBe("void");
    expect(prepared.report[0]?.key).toBe("mounted:root");
    const mountPoint = prepared.report[0]!.mountPoint;
    expect(prepared.provider.resolveMountedSchema(mountPoint, document)).toBeUndefined();
  });

  it("compiles an inline instance and copies the entry's config into the result", async () => {
    const { document, prepared } = await setup({
      schemaMounts: schemaMountsPayload([{ ...INLINE_ENTRY, config: false }]),
      library: libraryPayload(),
    });
    expect(prepared.report).toHaveLength(1);
    expect(prepared.report[0]?.status).toBe("compiled");
    const mountPoint = prepared.report[0]!.mountPoint;
    const result = prepared.provider.resolveMountedSchema(mountPoint, document);
    const sync = synchronousAnswer(result);
    expect(sync.config).toBe(false);
    expect(sync.schema.modules.map((module: { argument: string }) => module.argument)).toEqual(["jail"]);
  });

  it("omits the config key when the entry carries none (absent = true)", async () => {
    const { document, prepared } = await setup({
      schemaMounts: schemaMountsPayload([INLINE_ENTRY]),
      library: libraryPayload(),
    });
    const mountPoint = prepared.report[0]!.mountPoint;
    const result = prepared.provider.resolveMountedSchema(mountPoint, document);
    const sync = synchronousAnswer(result);
    expect("config" in sync).toBe(false);
  });

  it("copies parent-reference and the namespace map for a shared-schema entry", async () => {
    const { document, prepared } = await setup({
      schemaMounts: schemaMountsPayload([SHARED_ENTRY]),
      library: libraryPayload(),
    });
    const mountPoint = prepared.report[0]!.mountPoint;
    const result = prepared.provider.resolveMountedSchema(mountPoint, document);
    const sync = synchronousAnswer(result);
    expect(sync.parentReferences).toEqual(["/m:root"]);
    expect(sync.parentReferenceNamespaces).toEqual({ m: "urn:mounted" });
  });

  it("answers unavailable when the instance carries no library data", async () => {
    const { document, prepared } = await setup({
      schemaMounts: schemaMountsPayload([INLINE_ENTRY]),
      library: undefined,
    });
    expect(prepared.report[0]?.status).toBe("unavailable");
    expect(prepared.report[0]?.reason).toContain("no YANG Library data");
    const mountPoint = prepared.report[0]!.mountPoint;
    const answer = prepared.provider.resolveMountedSchema(mountPoint, document);
    expect(answer).not.toBeUndefined();
    expect(typeof (answer as Promise<unknown>).then).toBe("function");
  });

  it("answers unavailable when the library read fails", async () => {
    const { prepared } = await setup({
      schemaMounts: schemaMountsPayload([INLINE_ENTRY]),
      library: libraryPayload(),
      libraryStatus: 500,
    });
    expect(prepared.report[0]?.status).toBe("unavailable");
    expect(prepared.report[0]?.reason).toContain("500");
  });

  it("answers unavailable when the library cannot be compiled", async () => {
    const { prepared } = await setup({
      schemaMounts: schemaMountsPayload([INLINE_ENTRY]),
      library: libraryPayload(),
      moduleStatus: 500,
    });
    expect(prepared.report[0]?.status).toBe("unavailable");
    expect(prepared.report[0]?.reason).toContain("500");
  });

  it("answers unavailable when the instance path cannot be built", async () => {
    const { prepared } = await setup(
      { schemaMounts: schemaMountsPayload([INLINE_ENTRY]), library: libraryPayload() },
      `<data xmlns="urn:mounted"><root><name>x</name></root></data>`,
      LIST_SCHEMA_SOURCE,
    );
    expect(prepared.report).toHaveLength(1);
    expect(prepared.report[0]?.status).toBe("unavailable");
    expect(prepared.report[0]?.reason).toContain("id");
  });

  it("serves a shared-schema compile once for every instance of the mount point", async () => {
    const { document, seen, prepared } = await setup(
      { schemaMounts: schemaMountsPayload([SHARED_ENTRY]), library: libraryPayload() },
      `<data xmlns="urn:mounted">
        <root><id>a</id><name>first</name></root>
        <root><id>b</id><name>second</name></root>
      </data>`,
      LIST_SCHEMA_SOURCE,
    );
    expect(prepared.report).toHaveLength(2);
    expect(prepared.report.every(verdict => verdict.status === "compiled")).toBe(true);
    const mountPoint = prepared.report[0]!.mountPoint;
    const answer = prepared.provider.resolveMountedSchema(mountPoint, document);
    const sync = synchronousAnswer(answer);
    expect(seen.filter(url => url === "http://unused/jail.yang")).toHaveLength(1);
    expect(sync.schema.modules.map((module: { argument: string }) => module.argument)).toEqual(["jail"]);
  });

  it("feeds the jail: jail data validates against the prepared schema", async () => {
    const { validateDataTree } = await import("../src/index.js");
    const { schema, document, prepared } = await setup(
      { schemaMounts: schemaMountsPayload([INLINE_ENTRY]), library: libraryPayload(), moduleSource: JAIL_SOURCE },
      `<root xmlns="urn:mounted"><name>x</name><extra>b</extra></root>`,
    );
    const result = validateDataTree(schema, document, { mounts: prepared.provider });
    expect(result.issues.map(issue => issue.code)).not.toContain("pending.schema-mount-unavailable");
    expect(result.issues.map(issue => issue.code)).not.toContain("schema-mount-void");
  });

  it("refuses to serve an inline mount point with several instances honestly", async () => {
    const { document, prepared } = await setup(
      { schemaMounts: schemaMountsPayload([{ module: "mounted", label: "root", inline: {} }]), library: libraryPayload() },
      `<data xmlns="urn:mounted">
        <root><id>a</id><name>first</name></root>
        <root><id>b</id><name>second</name></root>
      </data>`,
      LIST_SCHEMA_SOURCE,
    );
    expect(prepared.report).toHaveLength(2);
    expect(prepared.report.every(verdict => verdict.status === "unavailable")).toBe(true);
    expect(prepared.report[0]?.reason).toContain("2 instances");
    const mountPoint = prepared.report[0]!.mountPoint;
    const answer = prepared.provider.resolveMountedSchema(mountPoint, document);
    expect(typeof (answer as Promise<unknown>).then).toBe("function");
  });
});
