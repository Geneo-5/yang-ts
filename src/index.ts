/**
 * The published public API: exactly the surface documented in README.md and
 * exercised by `tests/public-api.test.ts` and `tests/bundle-smoke.test.ts`.
 * Internal helpers stay reachable through `./internal.ts` only.
 *
 * @packageDocumentation
 */
export { parseYang, YangParseInterruptedError } from "./yang/parser.js";
export { YangSyntaxError } from "./yang/ast.js";
export { resolveModuleSet } from "./yang/module-set.js";
export { compileYangModules } from "./yang/compiler.js";
export {
  serializeCompiledSchema,
  deserializeCompiledSchema,
  CompiledSchemaFormatError,
} from "./yang/serialization.js";
export { buildAccessibleTree } from "./xpath/accessible-tree.js";
export { createConstraintEvaluator } from "./xpath/evaluate-constraints.js";
export { validateDataTree } from "./validation/validate-instance.js";
export { evaluateCandidates } from "./validation/candidates.js";
export {
  createFormModel,
  validateFormValue,
  canonicalFormOf,
} from "./forms/form-model.js";
export {
  activeCaseFields,
  activeRequiredValues,
  listEntryFields,
  listEntryValues,
  withListEntry,
} from "./forms/binding.js";
export {
  formValuesToRestconfBody,
  formInputToRestconfBody,
  formPathToYangPathSegments,
} from "./forms/restconf-body.js";
export { yangFieldSpec } from "./forms/widget-spec.js";
export type {
  YangWidget,
  YangFieldSpec,
  YangFieldSpecOptions,
} from "./forms/widget-spec.js";
export {
  createRestconfModuleLoader,
  yangLibraryInventory,
  compileInputsFromInventory,
} from "./restconf/library-loader.js";
export {
  createRestconfClient,
  RestconfRequestError,
  RestconfListingUnsupportedError,
  RestconfNetworkError,
} from "./restconf/client.js";
export type {
  RestconfClient,
  RestconfClientResponse,
  RestconfSendOptions,
  RestconfHeaderSource,
  RestconfExecutableRequest,
  RestconfRetryOptions,
  SubscribedNotificationError,
} from "./restconf/client.js";
export {
  createRestconfNotificationStream,
  parseRestconfNotification,
  RestconfNotificationError,
} from "./restconf/notifications.js";
export { readSchemaMounts } from "./restconf/schema-mounts.js";
export { discoverMountPointInstances } from "./restconf/mount-instances.js";
export { readMountedYangLibrary } from "./restconf/mount-library.js";
export {
  compileMountedSchema,
  createMountedSchemaCache,
} from "./restconf/mounted-schema.js";
export { prepareSchemaMounts } from "./restconf/prepare-mounts.js";
export type {
  RestconfStreamState,
  RestconfStreamQuery,
  RestconfNotification,
  RestconfNotificationErrorCode,
  ParseRestconfNotificationOptions,
} from "./restconf/notifications.js";
export { createFetchEventSource } from "./restconf/fetch-event-source.js";
export type {
  FetchEventSource,
  FetchEventSourceMessage,
  FetchEventSourceOptions,
} from "./restconf/fetch-event-source.js";
export { findSchemaLibraryMismatches } from "./restconf/schema-mismatch.js";
export {
  yangJsonToDocument,
  documentToYangJson,
  YangJsonError,
} from "./restconf/yang-json.js";
export {
  nodeToRestconfDataPath,
  buildRestconfFields,
  parseRestconfDataPath,
  parseLocationHeader,
  nodeToRestconfDatastorePath,
  nodeToXPath,
  restconfRpcPath,
  createRestconfGetRequest,
  createRestconfListingRequest,
  readRestconfListEntries,
  createRestconfDatastoreRequest,
  createRestconfNmdaProbeRequest,
  createRestconfSetRequest,
  createRestconfAddRequest,
  createRestconfUpdateRequest,
  createRestconfDeleteRequest,
  createRestconfRpcRequest,
  createRestconfActionRequest,
  readRestconfData,
  readRestconfRpcOutput,
} from "./restconf/paths.js";

export type {
  YangDocument,
  YangModuleSet,
  ModuleSetDiagnostic,
  ModuleSetConstraints,
} from "./yang/module-set.js";
export type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "./yang/compiler.js";
export type { CompiledSchemaJson } from "./yang/serialization.js";
export type { YangModule, YangStatement } from "./yang/ast.js";
export type {
  FormField,
  FormControlKind,
  FormValidationStatus,
  FormRpcOperation,
} from "./forms/form-model.js";
export { conditionalHeaders } from "./restconf/conditional.js";
export { discoverRestconfRoot } from "./restconf/root-discovery.js";
export {
  discoverSubscribedNotificationStreams,
  establishRestconfSubscription,
  modifyRestconfSubscription,
  deleteRestconfSubscription,
  createRestconfSubscription,
  SubscriptionUriInUseError,
} from "./restconf/subscriptions.js";
export type {
  SubscribedNotificationStream,
  DiscoverSubscribedNotificationStreamsOptions,
  EstablishSubscriptionFilter,
  EstablishSubscriptionOptions,
  EstablishedSubscription,
  ModifySubscriptionOptions,
  DeleteSubscriptionOptions,
  RestconfSubscription,
  RestconfSubscriptionOptions,
  RestconfSubscriptionState,
  SubscriptionStateChangeType,
  SubscriptionStateChangeNotification,
} from "./restconf/subscriptions.js";
export {
  readYangLibraryId,
  watchYangLibrary,
} from "./restconf/library-watch.js";
export type {
  LibraryFlavour,
  YangLibraryId,
  ReadYangLibraryIdOptions,
  WatchYangLibraryOptions,
  WatchYangLibraryTrigger,
} from "./restconf/library-watch.js";
export type { DiscoverRestconfRootOptions } from "./restconf/root-discovery.js";
export {
  createRestconfYangPatchRequest,
  readYangPatchStatus,
} from "./restconf/yang-patch.js";
export type {
  YangPatchEdit,
  YangPatchOptions,
  YangPatchRequest,
  YangPatchOperation,
  YangPatchWhere,
  YangPatchStatus,
  YangPatchStatusEdit,
  YangPatchStatusError,
} from "./restconf/yang-patch.js";
export { restconfErrorToFieldPath } from "./forms/error-path.js";
export type {
  RestconfErrorFieldTarget,
  RestconfErrorListEntry,
} from "./forms/error-path.js";
export type {
  InstanceValidationResult,
  ValidationIssue,
  ValidationIssueCode,
  MountedSchemaProvider,
  MountedSchemaResult,
} from "./validation/validate-instance.js";
export type { CandidateEvaluation } from "./validation/candidates.js";
export type {
  ConstraintEvaluation,
  ConstraintEvaluator,
} from "./xpath/evaluate-constraints.js";
export type {
  RestconfDataRequest,
  RestconfRpcRequest,
  RestconfQueryParameters,
  RestconfDatastore,
  RestconfListingRequestOptions,
  RestconfListEntry,
  YangPathSegment,
  YangPathKey,
  RestconfScalar,
} from "./restconf/paths.js";
export type {
  RestconfLoaderOptions,
  YangLibraryInventory,
  YangLibraryModuleEntry,
  InventoryCompileInputs,
} from "./restconf/library-loader.js";
export type {
  SchemaMountEntry,
  SchemaMountsResult,
  ReadSchemaMountsOptions,
} from "./restconf/schema-mounts.js";
export type { DiscoveredMountInstance } from "./restconf/mount-instances.js";
export type {
  MountedYangLibrary,
  MountedLibraryFlavour,
  ReadMountedYangLibraryOptions,
} from "./restconf/mount-library.js";
export type {
  MountedSchemaCache,
  MountedSchemaCompilation,
  CompileMountedSchemaOptions,
} from "./restconf/mounted-schema.js";
export type {
  PreparedSchemaMounts,
  PreparedMountInstance,
  PrepareSchemaMountsOptions,
  PreparedInstanceStatus,
} from "./restconf/prepare-mounts.js";
export type { SchemaRevisionMismatch } from "./restconf/schema-mismatch.js";
export type { YangJsonToDocumentOptions } from "./restconf/yang-json.js";
export type { CompiledYangXPath } from "./xpath/xpath.js";

/** Helper types referenced by public signatures — exported so the pinned
 * contract carries no `ae-forgotten-export` warnings.
 * @public
 */
export type {
  AccessibleTree,
  AccessibleTreeOptions,
} from "./xpath/accessible-tree.js";
export type { ActiveCases } from "./forms/binding.js";
export type {
  CandidateOptions,
  CandidateReason,
  CandidateResult,
  CandidateStatus,
} from "./validation/candidates.js";
export type {
  CompiledIdentity,
  CompiledOperation,
  CompilerDiagnostic,
  SchemaNodeKind,
  YangCompilerOptions,
} from "./yang/compiler.js";
export type { ConstraintStatus } from "./xpath/evaluate-constraints.js";
export type {
  FormChoice,
  FormConstraint,
  FormFieldRestrictions,
  FormModel,
  FormModelOptions,
  FormOption,
  FormValidationResult,
} from "./forms/form-model.js";
export type { FormCrossReference } from "./forms/cross-reference.js";
export type { FormPathOptions, FormValues } from "./forms/restconf-body.js";
export type { InstanceValidationOptions } from "./validation/validate-instance.js";
export type { ModuleSetBudget, YangModuleLoader } from "./yang/module-set.js";
export type { ParseYangOptions } from "./yang/parser.js";
export type { RestconfClientOptions } from "./restconf/client.js";
export type {
  RestconfNotificationStream,
  RestconfNotificationStreamOptions,
  RestconfReconnectOptions,
} from "./restconf/notifications.js";
export type { RestconfResourceData } from "./restconf/paths.js";
export type { SourceLocation } from "./yang/ast.js";
export type { YangXPathEvaluationOptions } from "./xpath/xpath.js";
export type { SubscriptionRpcClient } from "./restconf/subscriptions.js";
export { SUBSCRIPTION_STATE_CHANGE_TYPES } from "./restconf/subscriptions.js";
export type { AccessibleTreeContext } from "./xpath/accessible-tree.js";
export type { CandidateDomain } from "./validation/candidates.js";
export type {
  FormBitRestriction,
  FormChoiceCase,
  FormError,
  FormPatternRestriction,
  FormUnionMember,
} from "./forms/form-model.js";

/** Feature-gated behavior of the shipped engine, kept honest with the docs.
 * @public
 */
export interface EngineCapabilities {
  /** Whether the YANG parser ships and runs (always "implemented" today). */
  parser: "implemented";
  /** Whether imports and submodules resolve (always "implemented" today). */
  moduleResolution: "implemented";
  /** Whether XPath evaluation ships (always "implemented" today). */
  xpath: "implemented";
  /** Instance-validation coverage — currently "partial". */
  validation: "partial";
  /** True: the engine runs in the browser only (no Node runtime). */
  browserOnlyRuntime: true;
}
/** Feature-gated behavior of the shipped engine, kept honest with the docs.
 * @public
 */
export const capabilities: EngineCapabilities = {
  parser: "implemented",
  moduleResolution: "implemented",
  xpath: "implemented",
  validation: "partial",
  browserOnlyRuntime: true,
};
