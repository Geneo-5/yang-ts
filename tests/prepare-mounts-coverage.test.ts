/**
 * Scoped branch coverage for src/restconf/prepare-mounts.ts — the arms the
 * existing suites never reach: null abort reason, fixed libraryResource,
 * NMDA datastore, library without content-id, shared-schema without
 * parent-references, empty namespaces.
 */
import { describe, expect, it } from "vitest";
import { parseXml } from "./dom.js";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
  createRestconfClient,
} from "../src/index.js";
import {
  prepareSchemaMounts,
  type PrepareSchemaMountsOptions,
} from "../src/restconf/prepare-mounts.js";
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

async function compile(source: string): Promise<CompiledYangSchema> {
  const module = parseYang(source);
  const moduleSet = await resolveModuleSet([module], {
    async loadModule() {
      return undefined;
    },
  });
  return compileYangModules(moduleSet);
}

function jsonResponse(payload: unknown): Response {
  return {
    ok: true,
    status: 200,
    json: async () => payload,
    text: async () => JSON.stringify(payload),
    headers: new Headers(),
  } as unknown as Response;
}
function yangResponse(text: string): Response {
  return {
    ok: true,
    status: 200,
    text: async () => text,
    headers: new Headers(),
  } as unknown as Response;
}
function errorResponse(status: number): Response {
  return {
    ok: false,
    status,
    statusText: "Error",
    json: async () => ({}),
    text: async () => "",
    headers: new Headers(),
  } as unknown as Response;
}

interface Routes {
  schemaMounts?: unknown;
  library?: unknown;
}

function fakeFetch(routes: Routes): typeof fetch {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    if (url.endsWith("/ietf-yang-schema-mount:schema-mounts")) {
      if (routes.schemaMounts === undefined) {
        return errorResponse(404);
      }
      return jsonResponse(routes.schemaMounts);
    }
    if (url.endsWith("/ietf-yang-library:yang-library")) {
      if (routes.library === undefined) {
        return errorResponse(404);
      }
      return jsonResponse({ "ietf-yang-library:yang-library": routes.library });
    }
    if (url === "http://unused/jail.yang") {
      return yangResponse(MOUNTED_SOURCE);
    }
    return errorResponse(404);
  }) as typeof fetch;
}

function libraryPayload(overrides: Record<string, unknown> = {}) {
  return {
    "content-id": "mounted-1",
    "module-set": [
      {
        name: "jail",
        module: [
          {
            name: "jail",
            revision: "2026-01-01",
            namespace: "urn:jail",
            location: "http://unused/jail.yang",
          },
        ],
      },
    ],
    ...overrides,
  };
}

function schemaMountsPayload(
  mountPoints: unknown[],
  namespaces: unknown[] = [{ prefix: "m", uri: "urn:mounted" }],
) {
  return { namespace: namespaces, "mount-point": mountPoints };
}

const INLINE_ENTRY = { module: "mounted", label: "root", inline: {} };
const SHARED_ENTRY = {
  module: "mounted",
  label: "root",
  "shared-schema": { "parent-reference": ["/m:root"] },
};

async function setup(
  routes: Routes,
  extra: Partial<PrepareSchemaMountsOptions> = {},
) {
  const schema = await compile(SCHEMA_SOURCE);
  const document = parseXml(`<root xmlns="urn:mounted"><name>x</name></root>`);
  const fetchImpl = fakeFetch(routes);
  const client = createRestconfClient({ baseUrl: "http://unused", fetchImpl });
  const prepared = await prepareSchemaMounts({
    client,
    schema,
    document,
    baseUrl: "http://unused",
    fetchImpl,
    ...extra,
  });
  return { schema, document, prepared };
}

describe("prepareSchemaMounts — scoped arms", () => {
  it("throws a DOMException when the abort reason is null", async () => {
    const controller = new AbortController();
    controller.abort(null);
    const schema = await compile(SCHEMA_SOURCE);
    const document = parseXml(
      `<root xmlns="urn:mounted"><name>x</name></root>`,
    );
    const client = createRestconfClient({
      baseUrl: "http://unused",
      fetchImpl: fakeFetch({}),
    });
    await expect(
      prepareSchemaMounts({
        client,
        schema,
        document,
        baseUrl: "http://unused",
        signal: controller.signal,
      }),
    ).rejects.toSatisfy((error) => error instanceof DOMException);
  });

  it("forwards a fixed libraryResource to the library read", async () => {
    const { prepared } = await setup(
      {
        schemaMounts: schemaMountsPayload([INLINE_ENTRY]),
        library: libraryPayload(),
      },
      { libraryResource: "ietf-yang-library:yang-library" },
    );
    expect(prepared.report[0]?.status).toBe("compiled");
  });

  it("reads /schema-mounts and the library through an NMDA datastore", async () => {
    const { prepared } = await setup(
      {
        schemaMounts: schemaMountsPayload([INLINE_ENTRY]),
        library: libraryPayload(),
      },
      { datastore: "ietf-datastores:operational" },
    );
    expect(prepared.report[0]?.status).toBe("compiled");
  });

  it("compiles a library that carries no content-id", async () => {
    const { prepared } = await setup({
      schemaMounts: schemaMountsPayload([INLINE_ENTRY]),
      library: libraryPayload({ "content-id": undefined }),
    });
    expect(prepared.report[0]?.status).toBe("compiled");
  });

  it("omits parentReferences for a shared-schema entry without them", async () => {
    const { prepared } = await setup({
      schemaMounts: schemaMountsPayload([
        { module: "mounted", label: "root", "shared-schema": {} },
      ]),
      library: libraryPayload(),
    });
    expect(prepared.report[0]?.status).toBe("compiled");
    const mountPoint = prepared.report[0]!.mountPoint;
    const result = prepared.provider.resolveMountedSchema(
      mountPoint,
      parseXml(`<root xmlns="urn:mounted"><name>x</name></root>`),
    );
    expect(result).toBeDefined();
    expect(
      (result as { parentReferences?: unknown }).parentReferences,
    ).toBeUndefined();
  });

  it("omits parentReferenceNamespaces when the mounts carry none", async () => {
    const { prepared } = await setup({
      schemaMounts: schemaMountsPayload([SHARED_ENTRY], []),
      library: libraryPayload(),
    });
    expect(prepared.report[0]?.status).toBe("compiled");
    const mountPoint = prepared.report[0]!.mountPoint;
    const result = prepared.provider.resolveMountedSchema(
      mountPoint,
      parseXml(`<root xmlns="urn:mounted"><name>x</name></root>`),
    );
    expect(result).toBeDefined();
    expect(
      (result as { parentReferenceNamespaces?: unknown })
        .parentReferenceNamespaces,
    ).toBeUndefined();
  });
});
