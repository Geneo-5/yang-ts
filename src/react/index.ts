"use client";

/** §208 — the engine's React layer, published under the `yang-browser-engine/react` sub-path.
 *
 * @packageDocumentation
 */
export {
  YangProvider,
  useYangSchema,
  type YangSchemaState,
  type YangProviderProps,
} from "./provider.js";
export {
  useYangField,
  YangField,
  type YangFieldValue,
  type YangFieldProps,
} from "./field.js";
export {
  useFormModel,
  useFieldValidation,
  useDataValidation,
  useCandidates,
  useRestconfResource,
  type RestconfResourceState,
  type RestconfResourceOptions,
} from "./hooks.js";
export {
  useRestconfNotifications,
  type UseRestconfNotificationsOptions,
  type RestconfNotificationsState,
} from "./notifications.js";
export {
  useYangRestconfSchema,
  type YangRestconfSchemaState,
  type UseYangRestconfSchemaOptions,
} from "./yang-schema.js";
export {
  useRestconfSubscription,
  type UseRestconfSubscriptionOptions,
  type RestconfSubscriptionHookState,
} from "./subscription.js";
export {
  useValidatedGetBody,
  type UseValidatedGetBodyOptions,
  type ValidatedGetBodyState,
} from "./validated-body.js";
export {
  useRestconfOperation,
  type RestconfOperationOptions,
  type RestconfOperationOutcome,
  type RestconfOperationState,
} from "./operation.js";
export {
  useOptimisticEdit,
  validateOptimisticValues,
  type OptimisticEditOptions,
  type OptimisticEditOutcome,
  type OptimisticEditState,
  type OptimisticLocalVerdict,
  type OptimisticProblem,
  type OptimisticServerFailure,
  type OptimisticSubmitOptions,
  type OptimisticReadContext,
} from "./optimistic.js";
export {
  createYangRunner,
  type YangRunner,
  type YangRunnerOptions,
  type YangRunnerTask,
  type YangWorkerTransport,
} from "./runner.js";
export { spawnYangWorker } from "./spawn.js";
export {
  useYangLocation,
  type YangLocationMode,
  type UseYangLocationOptions,
  type YangLocation,
} from "./location.js";
export {
  handleYangTask,
  YangTaskCancelledError,
  compileSources,
  type YangTaskEnvironment,
} from "./worker-core.js";
export {
  YANG_WORKER_REQUEST_KINDS,
  type YangWorkerRequest,
  type YangWorkerReply,
  type YangCompileRequest,
  type YangCompileResult,
  type YangWorkerSchemaPayload,
} from "./worker-protocol.js";
export {
  useRestconfTree,
  type RestconfTreeEntry,
  type RestconfTreeExpansion,
  type UseRestconfTreeOptions,
  type UseRestconfTreeResult,
} from "./tree.js";

/** Helper types referenced by public React signatures — exported so the pinned
 * contract carries no `ae-forgotten-export` warnings.
 * @public
 */
export type {
  CandidateOptions,
  CandidateResult,
} from "../validation/candidates.js";
export type {
  CompiledYangSchema,
  CompilerDiagnostic,
} from "../yang/compiler.js";
export type {
  EstablishSubscriptionFilter,
  RestconfSubscriptionState,
  SubscriptionStateChangeNotification,
} from "../restconf/subscriptions.js";
export { validateFormValue } from "../forms/form-model.js";
export type {
  FormField,
  FormModel,
  FormModelOptions,
  FormRpcOperation,
  FormValidationResult,
} from "../forms/form-model.js";
export type { FormValues } from "../forms/restconf-body.js";
export type {
  InstanceValidationOptions,
  InstanceValidationResult,
} from "../validation/validate-instance.js";
export type {
  ModuleSetBudget,
  ModuleSetDiagnostic,
} from "../yang/module-set.js";
export type {
  RestconfClient,
  RestconfHeaderSource,
  RestconfSendOptions,
} from "../restconf/client.js";
export type { RestconfErrorFieldTarget } from "../forms/error-path.js";
export type {
  RestconfNotificationStreamOptions,
  RestconfStreamState,
} from "../restconf/notifications.js";
export type {
  RestconfQueryParameters,
  YangPathSegment,
} from "../restconf/paths.js";
export type { SchemaRevisionMismatch } from "../restconf/schema-mismatch.js";
export type {
  YangFieldSpec,
  YangFieldSpecOptions,
} from "../forms/widget-spec.js";
export type { YangLibraryInventory } from "../restconf/library-loader.js";
export type {
  YangValidateJsonRequest,
  YangWorkerCancelledReply,
  YangWorkerErrorReply,
  YangWorkerResultReply,
} from "./worker-protocol.js";
export type {
  CandidateDomain,
  CandidateEvaluation,
} from "../validation/candidates.js";
export type {
  CompiledIdentity,
  CompiledOperation,
  CompiledSchemaNode,
} from "../yang/compiler.js";
export type {
  FormChoice,
  FormConstraint,
  FormControlKind,
  FormError,
  FormFieldRestrictions,
  FormOption,
  FormValidationStatus,
} from "../forms/form-model.js";
export type { FormCrossReference } from "../forms/cross-reference.js";
export type {
  MountedSchemaProvider,
  ValidationIssue,
} from "../validation/validate-instance.js";
export type {
  RestconfClientResponse,
  RestconfExecutableRequest,
} from "../restconf/client.js";
export type { RestconfErrorListEntry } from "../forms/error-path.js";
export type {
  RestconfReconnectOptions,
  RestconfStreamQuery,
} from "../restconf/notifications.js";
export type { RestconfScalar, YangPathKey } from "../restconf/paths.js";
export type { SubscriptionStateChangeType } from "../restconf/subscriptions.js";
export type { YangLibraryModuleEntry } from "../restconf/library-loader.js";
export type { YangModule, YangStatement } from "../yang/ast.js";
export type { YangWidget } from "../forms/widget-spec.js";
export type {
  CandidateReason,
  CandidateStatus,
} from "../validation/candidates.js";
export type {
  FormBitRestriction,
  FormChoiceCase,
  FormPatternRestriction,
  FormUnionMember,
} from "../forms/form-model.js";
export type {
  MountedSchemaResult,
  ValidationIssueCode,
} from "../validation/validate-instance.js";
export type {
  RestconfDataRequest,
  RestconfRpcRequest,
} from "../restconf/paths.js";
export type { SchemaNodeKind } from "../yang/compiler.js";
export type { SourceLocation } from "../yang/ast.js";
export { SUBSCRIPTION_STATE_CHANGE_TYPES } from "../restconf/subscriptions.js";
