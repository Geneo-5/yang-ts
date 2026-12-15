import type {
  CompiledIdentity,
  CompiledOperation,
  CompiledSchemaNode,
  CompiledYangSchema,
  CompilerDiagnostic,
  SchemaNodeKind,
} from "./compiler.js";
import type { SourceLocation, YangModule, YangStatement } from "./ast.js";

/**
 * The serialized form exists so compilation can happen at build time (the
 * precompile CLI) and the browser only loads the result: plain, versioned
 * JSON data with no live YangStatement graph, no DOM references and no
 * engine internals beyond the documented shape.
 */
export const COMPILED_SCHEMA_FORMAT = "yang-ts/compiled-schema";

/** Bump when the CompiledYangSchema shape changes incompatibly. */
export const COMPILED_SCHEMA_VERSION = 1;

/** Versioned JSON envelope wrapping a compiled schema — the build-time artifact the browser loads.
 * @public
 */
export interface CompiledSchemaJson {
  /** Envelope format identifier (`yang-ts/compiled-schema`). */
  format: string;
  /** Envelope format version (1). */
  version: number;
  /** The compiled schema payload. */
  schema: CompiledYangSchema;
}

/** Thrown when a serialized payload is not a well-formed compiled-schema envelope (bad format, version, structure or value).
 * @public
 */
export class CompiledSchemaFormatError extends Error {
  /**
   * Thrown when a serialized payload is not a well-formed envelope.
   *
   * @param code - Failure category (format, version, structure or unsupported-value).
   * @param message - Human-readable failure message.
   */
  constructor(
    /** Failure category (format, version, structure or unsupported-value). */
    readonly code: "format" | "version" | "structure" | "unsupported-value",
    /** Human-readable failure message. */
    message: string,
  ) {
    super(message);
    this.name = "CompiledSchemaFormatError";
  }
}

const NODE_KINDS: ReadonlySet<string> = new Set<SchemaNodeKind>([
  "container",
  "list",
  "leaf",
  "leaf-list",
  "choice",
  "case",
  "anydata",
  "anyxml",
]);
const OPERATION_KINDS: ReadonlySet<string> = new Set([
  "rpc",
  "action",
  "notification",
]);

/* ------------------------------------------------------------------ */
/* Serialization: deep-clone the compiled schema as pure JSON data.    */
/* ------------------------------------------------------------------ */

function describeDomNode(value: object): string | undefined {
  const nodeType = (value as { nodeType?: unknown }).nodeType;
  if (typeof nodeType !== "number") {
    return undefined;
  }
  const nodeName = (value as { nodeName?: unknown }).nodeName;
  return `a DOM node${typeof nodeName === "string" ? ` (${nodeName})` : ""}`;
}
function describeValue(value: unknown): string {
  if (value === null) {
    return "null";
  }
  if (typeof value === "function") {
    return "a function";
  }
  if (typeof value === "symbol") {
    return "a symbol";
  }
  if (typeof value === "bigint") {
    return "a bigint";
  }
  if (typeof value !== "object") {
    return `the ${typeof value} ${JSON.stringify(value)}`;
  }
  const domNode = describeDomNode(value);
  if (domNode !== undefined) {
    return domNode;
  }
  const name = (value as object).constructor?.name;
  return name && name !== "Object" ? `a ${name} instance` : "an exotic object";
}

function describePath(path: readonly (string | number)[]): string {
  if (path.length === 0) {
    return "the schema";
  }
  const rendered = path
    .map((segment) =>
      typeof segment === "number" ? `[${segment}]` : `.${segment}`,
    )
    .join("");
  return rendered.startsWith(".") ? rendered.slice(1) : rendered;
}

function cloneArrayItem(
  item: unknown,
  where: readonly (string | number)[],
  index: number,
): unknown {
  if (item === undefined) {
    throw new CompiledSchemaFormatError(
      "unsupported-value",
      `JSON cannot carry undefined at ${describePath([...where, index])}`,
    );
  }
  return cloneData(item, [...where, index]);
}
function clonePlainObject(
  value: Record<string, unknown>,
  where: readonly (string | number)[],
): Record<string, unknown> {
  const clone: Record<string, unknown> = {};
  for (const key of Object.keys(value)) {
    const item = value[key];
    if (item === undefined) {
      continue;
    }
    clone[key] = cloneData(item, [...where, key]);
  }
  return clone;
}
function cloneScalar(value: unknown): unknown | undefined {
  if (typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }
  return undefined;
}
function cloneData(
  value: unknown,
  where: readonly (string | number)[],
): unknown {
  if (value === null) {
    return null;
  }
  if (Array.isArray(value)) {
    return value.map((item, index) => cloneArrayItem(item, where, index));
  }
  if (typeof value === "object") {
    const prototype = Object.getPrototypeOf(value);
    if (prototype === Object.prototype || prototype === null) {
      return clonePlainObject(value as Record<string, unknown>, where);
    }
  }
  const scalar = cloneScalar(value);
  if (scalar !== undefined) {
    return scalar;
  }
  throw new CompiledSchemaFormatError(
    "unsupported-value",
    `Serialization only carries JSON data: ${describePath(where)} holds ${describeValue(value)}`,
  );
}

/**
 * Serialize a compiled schema as the versioned JSON envelope. Throws
 * `CompiledSchemaFormatError` with code `unsupported-value` when the schema
 * carries anything a JSON file cannot (functions, DOM nodes, symbols,
 * non-finite numbers) rather than silently dropping it.
 * @param schema - The compiled schema to serialize.
 * @returns The versioned JSON envelope.
 *
 * @public
 */
export function serializeCompiledSchema(
  schema: CompiledYangSchema,
): CompiledSchemaJson {
  if (typeof schema !== "object" || schema === null || Array.isArray(schema)) {
    throw new CompiledSchemaFormatError(
      "structure",
      "Expected a CompiledYangSchema object",
    );
  }
  return {
    format: COMPILED_SCHEMA_FORMAT,
    version: COMPILED_SCHEMA_VERSION,
    schema: cloneData(schema, []) as CompiledYangSchema,
  };
}

/* ------------------------------------------------------------------ */
/* Deserialization: validate the envelope and revive the structure.    */
/* ------------------------------------------------------------------ */

function fail(message: string): never {
  throw new CompiledSchemaFormatError("structure", message);
}

function stringOf(value: unknown, where: string): string {
  if (typeof value !== "string") {
    return fail(`${where}: expected a string, got ${describeValue(value)}`);
  }
  return value;
}

function numberTag(value: unknown): string {
  return value === undefined ? "missing" : JSON.stringify(value);
}

function stringArrayOf(value: unknown, where: string): string[] {
  if (!Array.isArray(value)) {
    return fail(`${where}: expected an array of strings`);
  }
  return value.map((item, index) => stringOf(item, `${where}[${index}]`));
}

function statementArrayOf(value: unknown, where: string): YangStatement[] {
  if (!Array.isArray(value)) {
    return fail(`${where}: expected an array of statements`);
  }
  return value.map((item, index) => revStatement(item, `${where}[${index}]`));
}

function revLocation(value: unknown, where: string): SourceLocation {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(`${where}: location must be an object`);
  }
  const raw = value as Record<string, unknown>;
  if (
    typeof raw.offset !== "number" ||
    typeof raw.line !== "number" ||
    typeof raw.column !== "number"
  ) {
    return fail(`${where}: location needs numeric offset, line and column`);
  }
  return { offset: raw.offset, line: raw.line, column: raw.column };
}

/** Rebuild a metadata map (substatement keyword -> statements) from its JSON form. */
function metadataOf(
  value: unknown,
  where: string,
): Record<string, YangStatement[]> {
  const raw = asPlainObject(value, where);
  const metadata: Record<string, YangStatement[]> = {};
  for (const key of Object.keys(raw)) {
    metadata[key] = statementArrayOf(raw[key], `${where}.${key}`);
  }
  return metadata;
}

function revStatement(value: unknown, where: string): YangStatement {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(
      `${where}: expected a statement object, got ${describeValue(value)}`,
    );
  }
  const raw = value as Record<string, unknown>;
  if (typeof raw.keyword !== "string") {
    return fail(`${where}: keyword must be a string`);
  }
  if (!("location" in raw)) {
    return fail(`${where}: location is required`);
  }
  const statement: YangStatement = {
    keyword: raw.keyword,
    children: statementArrayOf(raw.children, `${where}.children`),
    location: revLocation(raw.location, where),
  };
  if (raw.argument !== undefined) {
    statement.argument = stringOf(raw.argument, `${where}.argument`);
  }
  return statement;
}

function revFeatureRequirements(
  raw: unknown,
  where: string,
): { module: string; expression: string }[] {
  if (!Array.isArray(raw)) {
    return fail(`${where}: featureRequirements must be an array`);
  }
  return raw.map((entry, index): { module: string; expression: string } => {
    const requirement = asPlainObject(
      entry,
      `${where}.featureRequirements[${index}]`,
    );
    return {
      module: stringOf(
        requirement.module,
        `${where}.featureRequirements[${index}].module`,
      ),
      expression: stringOf(
        requirement.expression,
        `${where}.featureRequirements[${index}].expression`,
      ),
    };
  });
}
function revProperties(
  raw: unknown,
  where: string,
): Record<string, YangStatement[]> {
  const rawProperties = asPlainObject(raw, `${where}.properties`);
  const properties: Record<string, YangStatement[]> = {};
  for (const key of Object.keys(rawProperties)) {
    properties[key] = statementArrayOf(
      rawProperties[key],
      `${where}.properties.${key}`,
    );
  }
  return properties;
}
function revChildren(raw: unknown, where: string): CompiledSchemaNode[] {
  if (!Array.isArray(raw)) {
    return fail(`${where}: children must be an array`);
  }
  return raw.map((child, index) =>
    revNode(child, `${where}.children[${index}]`),
  );
}
function applyOptionalNodeFields(
  node: CompiledSchemaNode,
  raw: Record<string, unknown>,
  where: string,
): void {
  if (raw.type !== undefined) {
    node.type = revStatement(raw.type, `${where}.type`);
  }
  if (raw.resolvedType !== undefined) {
    node.resolvedType = stringOf(raw.resolvedType, `${where}.resolvedType`);
  }
  if (raw.mountPoint !== undefined) {
    node.mountPoint = revStatement(raw.mountPoint, `${where}.mountPoint`);
  }
  if (raw.featureDisabledValues !== undefined) {
    node.featureDisabledValues = stringArrayOf(
      raw.featureDisabledValues,
      `${where}.featureDisabledValues`,
    );
  }
}
function revNode(value: unknown, where: string): CompiledSchemaNode {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(
      `${where}: expected a schema node object, got ${describeValue(value)}`,
    );
  }
  const raw = value as Record<string, unknown>;
  const kind = stringOf(raw.kind, `${where}.kind`);
  if (!NODE_KINDS.has(kind)) {
    return fail(`${where}: unknown schema node kind ${JSON.stringify(kind)}`);
  }
  const node: CompiledSchemaNode = {
    kind: kind as SchemaNodeKind,
    name: stringOf(raw.name, `${where}.name`),
    module: stringOf(raw.module, `${where}.module`),
    namespace: stringOf(raw.namespace, `${where}.namespace`),
    declaredIn: stringOf(raw.declaredIn, `${where}.declaredIn`),
    path: stringOf(raw.path, `${where}.path`),
    config:
      typeof raw.config === "boolean"
        ? raw.config
        : fail(`${where}: config must be a boolean`),
    keys: stringArrayOf(raw.keys, `${where}.keys`),
    typedefChain: statementArrayOf(raw.typedefChain, `${where}.typedefChain`),
    typedefChainModules: stringArrayOf(
      raw.typedefChainModules,
      `${where}.typedefChainModules`,
    ),
    must: statementArrayOf(raw.must, `${where}.must`),
    whenConstraints: statementArrayOf(
      raw.whenConstraints,
      `${where}.whenConstraints`,
    ),
    whenHolders: stringArrayOf(raw.whenHolders, `${where}.whenHolders`),
    ifFeatures: stringArrayOf(raw.ifFeatures, `${where}.ifFeatures`),
    featureRequirements: revFeatureRequirements(raw.featureRequirements, where),
    properties: revProperties(raw.properties, where),
    deviations: statementArrayOf(raw.deviations, `${where}.deviations`),
    ...(raw.metadata !== undefined
      ? { metadata: metadataOf(raw.metadata, `${where}.metadata`) }
      : {}),
    source: revStatement(raw.source, `${where}.source`),
    children: revChildren(raw.children, where),
  };
  applyOptionalNodeFields(node, raw, where);
  return node;
}

function asPlainObject(value: unknown, where: string): Record<string, unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    return fail(`${where}: expected an object, got ${describeValue(value)}`);
  }
  return value as Record<string, unknown>;
}

function revNodeArray(value: unknown, where: string): CompiledSchemaNode[] {
  if (!Array.isArray(value)) {
    return fail(`${where}: expected an array of schema nodes`);
  }
  return value.map((item, index) => revNode(item, `${where}[${index}]`));
}

function revOperation(value: unknown, where: string): CompiledOperation {
  const raw = asPlainObject(value, where);
  const kind = stringOf(raw.kind, `${where}.kind`);
  if (!OPERATION_KINDS.has(kind)) {
    return fail(`${where}: unknown operation kind ${JSON.stringify(kind)}`);
  }
  if (!Array.isArray(raw.schemaPath)) {
    return fail(`${where}: schemaPath must be an array`);
  }
  return {
    kind: kind as CompiledOperation["kind"],
    name: stringOf(raw.name, `${where}.name`),
    module: stringOf(raw.module, `${where}.module`),
    path: stringOf(raw.path, `${where}.path`),
    schemaPath: raw.schemaPath.map((segment, index) => {
      const step = asPlainObject(segment, `${where}.schemaPath[${index}]`);
      return {
        module: stringOf(step.module, `${where}.schemaPath[${index}].module`),
        name: stringOf(step.name, `${where}.schemaPath[${index}].name`),
      };
    }),
    // By construction parentSchemaPath is schemaPath minus the operation itself; derive it so older payloads revive too.
    parentSchemaPath: (raw.schemaPath as unknown[])
      .slice(0, -1)
      .map((segment, index) => {
        const step = asPlainObject(segment, `${where}.schemaPath[${index}]`);
        return {
          module: stringOf(step.module, `${where}.schemaPath[${index}].module`),
          name: stringOf(step.name, `${where}.schemaPath[${index}].name`),
        };
      }),
    source: revStatement(raw.source, `${where}.source`),
    ...(raw.metadata !== undefined
      ? { metadata: metadataOf(raw.metadata, `${where}.metadata`) }
      : {}),
    data: revNodeArray(raw.data, `${where}.data`),
    input: revNodeArray(raw.input, `${where}.input`),
    output: revNodeArray(raw.output, `${where}.output`),
  };
}

function revModule(value: unknown, where: string): YangModule {
  const statement = revStatement(value, where);
  if (statement.keyword !== "module" && statement.keyword !== "submodule") {
    return fail(
      `${where}: expected a module or submodule statement, got ${JSON.stringify(statement.keyword)}`,
    );
  }
  if (!statement.argument) {
    return fail(`${where}: module name is required`);
  }
  return statement as YangModule;
}

/**
 * Validate a serialized compiled schema and return it. The argument is
 * typically `JSON.parse(...)` output; the returned value references the
 * same objects (no copy is taken), so treat it as the schema afterwards.
 * Throws `CompiledSchemaFormatError` with code `format` (not this format),
 * `version` (older or newer payload — recompile with the matching release)
 * or `structure` (payload does not match the compiled schema shape) so
 * callers can distinguish a stale artifact from genuine corruption.
 * @public
 */
function requireArrayField(
  rawSchema: Record<string, unknown>,
  field: string,
): unknown[] {
  const value = rawSchema[field];
  if (!Array.isArray(value)) {
    return fail(`schema: ${field} must be an array`);
  }
  return value;
}
function revIdentities(raw: unknown[], where: string): CompiledIdentity[] {
  return raw.map((entry, index) => {
    const rawEntry = asPlainObject(entry, `${where}[${index}]`);
    return {
      name: stringOf(rawEntry.name, `${where}[${index}].name`),
      module: stringOf(rawEntry.module, `${where}[${index}].module`),
      namespace: stringOf(rawEntry.namespace, `${where}[${index}].namespace`),
      bases: stringArrayOf(rawEntry.bases, `${where}[${index}].bases`),
      source: revStatement(rawEntry.source, `${where}[${index}].source`),
    };
  });
}
function revDiagnostics(
  raw: unknown[],
  where: string,
): CompiledYangSchema["diagnostics"] {
  return raw.map((entry, index) => {
    const rawEntry = asPlainObject(entry, `${where}[${index}]`);
    return {
      code: stringOf(
        rawEntry.code,
        `${where}[${index}].code`,
      ) as CompilerDiagnostic["code"],
      message: stringOf(rawEntry.message, `${where}[${index}].message`),
      module: stringOf(rawEntry.module, `${where}[${index}].module`),
      source: revStatement(rawEntry.source, `${where}[${index}].source`),
    };
  });
}
function revMountPoints(raw: unknown): Record<string, CompiledSchemaNode[]> {
  if (raw === undefined) {
    return {};
  }
  const rawMountPoints = asPlainObject(raw, "schema.mountPoints");
  const mountPoints: Record<string, CompiledSchemaNode[]> = {};
  for (const key of Object.keys(rawMountPoints)) {
    mountPoints[key] = revNodeArray(
      rawMountPoints[key],
      `schema.mountPoints.${key}`,
    );
  }
  return mountPoints;
}
/** Reverse of {@link serializeCompiledSchema}: validates the envelope strictly and returns the compiled schema. Throws {@link CompiledSchemaFormatError} on any malformed input.
 * @param payload - The JSON envelope to validate and revive.
 * @returns The revived compiled schema.
 *
 * @public
 */
export function deserializeCompiledSchema(
  payload: unknown,
): CompiledYangSchema {
  if (
    typeof payload !== "object" ||
    payload === null ||
    Array.isArray(payload)
  ) {
    throw new CompiledSchemaFormatError(
      "format",
      `Expected a compiled schema envelope object, got ${describeValue(payload)}`,
    );
  }
  const envelope = payload as Record<string, unknown>;
  if (envelope.format !== COMPILED_SCHEMA_FORMAT) {
    throw new CompiledSchemaFormatError(
      "format",
      `Unknown compiled schema format ${JSON.stringify(envelope.format ?? null)}; expected ${JSON.stringify(COMPILED_SCHEMA_FORMAT)}`,
    );
  }
  if (
    typeof envelope.version !== "number" ||
    !Number.isFinite(envelope.version) ||
    envelope.version !== COMPILED_SCHEMA_VERSION
  ) {
    throw new CompiledSchemaFormatError(
      "version",
      `Compiled schema is version ${numberTag(envelope.version)}; this engine understands version ${COMPILED_SCHEMA_VERSION}. Recompile the schema with the precompile step of a matching release.`,
    );
  }
  const rawSchema = asPlainObject(envelope.schema, "schema");
  const roots = requireArrayField(rawSchema, "roots");
  const operations = requireArrayField(rawSchema, "operations");
  const identitiesRaw = requireArrayField(rawSchema, "identities");
  const diagnosticsRaw = requireArrayField(rawSchema, "diagnostics");
  const modulesRaw = requireArrayField(rawSchema, "modules");
  const submodulesRaw = requireArrayField(rawSchema, "submodules");
  const identities = revIdentities(identitiesRaw, "schema.identities");
  const diagnostics = revDiagnostics(diagnosticsRaw, "schema.diagnostics");
  return {
    roots: revNodeArray(roots, "schema.roots"),
    operations: operations.map((entry, index) =>
      revOperation(entry, `schema.operations[${index}]`),
    ),
    identities,
    diagnostics,
    modules: modulesRaw.map((entry, index) =>
      revModule(entry, `schema.modules[${index}]`),
    ),
    submodules: submodulesRaw.map((entry, index) =>
      revModule(entry, `schema.submodules[${index}]`),
    ),
    mountPoints: revMountPoints(rawSchema.mountPoints),
  };
}
