import * as publicApi from "../src/index.js";
import * as internalApi from "../src/internal.js";
import { describe, expect, it } from "vitest";

/**
 * The public barrel of the package is exactly the documented surface: the
 * core pipeline, the form helper, data-tree validation and the RESTCONF
 * helpers that never perform network requests. Internal helpers live in
 * `src/internal.ts` and are reachable by deep imports only.
 */
const PUBLIC_VALUES = [
  "parseYang",
  "YangSyntaxError",
  "YangParseInterruptedError",
  "resolveModuleSet",
  "compileYangModules",
  "serializeCompiledSchema",
  "deserializeCompiledSchema",
  "CompiledSchemaFormatError",
  "createFormModel",
  "validateFormValue",
  "canonicalFormOf",
  "yangFieldSpec",
  "activeCaseFields",
  "activeRequiredValues",
  "listEntryFields",
  "listEntryValues",
  "withListEntry",
  "formValuesToRestconfBody",
  "formInputToRestconfBody",
  "formPathToYangPathSegments",
  "validateDataTree",
  "evaluateCandidates",
  "buildAccessibleTree",
  "createConstraintEvaluator",
  "createRestconfModuleLoader",
  "findSchemaLibraryMismatches",
  "yangLibraryInventory",
  "compileInputsFromInventory",
  "yangJsonToDocument",
  "documentToYangJson",
  "YangJsonError",
  "restconfErrorToFieldPath",
  "conditionalHeaders",
  "discoverRestconfRoot",
  "discoverSubscribedNotificationStreams",
  "establishRestconfSubscription",
  "modifyRestconfSubscription",
  "deleteRestconfSubscription",
  "createRestconfSubscription",
  "SubscriptionUriInUseError",
  "readYangLibraryId",
  "watchYangLibrary",
  "createRestconfYangPatchRequest",
  "readYangPatchStatus",
  "createRestconfClient",
  "RestconfRequestError",
  "RestconfNetworkError",
  "RestconfListingUnsupportedError",
  "parseRestconfNotification",
  "RestconfNotificationError",
  "createFetchEventSource",
  "createRestconfNotificationStream",
  "readSchemaMounts",
  "discoverMountPointInstances",
  "readMountedYangLibrary",
  "compileMountedSchema",
  "createMountedSchemaCache",
  "prepareSchemaMounts",
  "createRestconfGetRequest",
  "createRestconfListingRequest",
  "createRestconfDatastoreRequest",
  "createRestconfNmdaProbeRequest",
  "createRestconfSetRequest",
  "createRestconfAddRequest",
  "createRestconfUpdateRequest",
  "createRestconfDeleteRequest",
  "createRestconfRpcRequest",
  "createRestconfActionRequest",
  "readRestconfData",
  "readRestconfListEntries",
  "readRestconfRpcOutput",
  "buildRestconfFields",
  "parseRestconfDataPath",
  "parseLocationHeader",
  "nodeToRestconfDataPath",
  "nodeToRestconfDatastorePath",
  "restconfRpcPath",
  "nodeToXPath",
  "SUBSCRIPTION_STATE_CHANGE_TYPES",
  "capabilities",
];

const INTERNAL_ONLY = [
  "qualifyYangXPathNodeTests",
  "compileYangXPath",
  "compileModuleExpression",
  "createYangFunctionLibrary",
  "createLeafrefResolver",
  "leafrefPathStatementOf",
  "xmlNamespaceForPrefix",
  "matchSchemaChild",
  "schemaNodeForElement",
  "accessibleDataRoot",
  "flattenDataChildren",
  "findSchemaNodeByPath",
  "schemaNodeChainByPath",
  "childOf",
  "childrenOf",
  "moduleNamespacePrefixes",
  "documentNamespacePrefixes",
  "yangLibraryEntries",
  "BUILTIN_TYPES",
  "RESTRICTION_BUILTINS",
  "compileXsdPattern",
  "finiteDomainOf",
  "UNTRUSTED_MODULE_BUDGET",
  "UNTRUSTED_SCHEMA_NODE_BUDGET",
  "COMPILED_SCHEMA_FORMAT",
  "COMPILED_SCHEMA_VERSION",
];

describe("curated public API barrel", () => {
  it("exports exactly the documented public surface", () => {
    expect(
      Object.keys(publicApi)
        .filter((name) => name !== "EngineCapabilities")
        .sort(),
    ).toEqual([...PUBLIC_VALUES].sort());
  });

  it("gives every public export a runtime name and capabilities an honest shape", () => {
    for (const name of PUBLIC_VALUES.filter(
      (value) =>
        value !== "capabilities" && value !== "SUBSCRIPTION_STATE_CHANGE_TYPES",
    )) {
      expect(typeof (publicApi as Record<string, unknown>)[name]).toBe(
        "function",
      );
    }
    expect(publicApi.capabilities).toEqual({
      parser: "implemented",
      moduleResolution: "implemented",
      xpath: "implemented",
      validation: "partial",
      browserOnlyRuntime: true,
    });
    expect(publicApi.SUBSCRIPTION_STATE_CHANGE_TYPES).toEqual([
      "subscription-started",
      "subscription-modified",
      "subscription-terminated",
      "subscription-suspended",
      "subscription-resumed",
      "subscription-completed",
      "replay-completed",
    ]);
  });

  it("keeps internal helpers out of the public barrel", () => {
    for (const helper of INTERNAL_ONLY) {
      expect(helper in publicApi, `'${helper}' must stay internal`).toBe(false);
      expect(
        helper in internalApi,
        `'${helper}' must stay reachable from src/internal.ts`,
      ).toBe(true);
    }
  });
});

describe("MountedSchemaProvider contract (RFC 8528 §3.3)", () => {
  it("is exported from the public barrel with the documented shape", async () => {
    const { expectTypeOf } = await import("vitest");
    type MountedSchemaProvider =
      import("../src/index.js").MountedSchemaProvider;
    type MountedSchemaResult = import("../src/index.js").MountedSchemaResult;
    type CompiledSchemaNode = import("../src/index.js").CompiledSchemaNode;
    expectTypeOf<MountedSchemaProvider>().toHaveProperty(
      "resolveMountedSchema",
    );
    expectTypeOf<MountedSchemaProvider["resolveMountedSchema"]>()
      .parameter(0)
      .toEqualTypeOf<CompiledSchemaNode>();
    expectTypeOf<MountedSchemaProvider["resolveMountedSchema"]>()
      .parameter(1)
      .toEqualTypeOf<Document>();
    expectTypeOf<
      MountedSchemaProvider["resolveMountedSchema"]
    >().returns.toEqualTypeOf<
      Promise<MountedSchemaResult | undefined> | MountedSchemaResult | undefined
    >();
    expectTypeOf<MountedSchemaResult>().toHaveProperty("schema");
    expectTypeOf<MountedSchemaResult["schema"]>().toEqualTypeOf<
      import("../src/index.js").CompiledYangSchema
    >();
    // The option is accepted by validateDataTree's options (type-level lock).
    type Options = Parameters<
      typeof import("../src/index.js").validateDataTree
    >[2];
    const options: Options = {
      mounts: { resolveMountedSchema: () => undefined },
    };
    expect(options?.mounts).toBeDefined();
  });
});
