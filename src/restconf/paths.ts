import { YangModule } from "../yang/ast.js";
import { childOf, childrenOf } from "../yang/parser.js";
import { FormRpcOperation } from "../forms/form-model.js";
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../yang/compiler.js";

/** A scalar value usable in a YANG path key — string, number, bigint or boolean.
 * @public
 */
export type RestconfScalar = string | number | bigint | boolean;
/** One list key: its YANG identifier and scalar value.
 * @public
 */
export interface YangPathKey {
  /** Key leaf name. */
  name: string;
  /** Key leaf value. */
  value: RestconfScalar;
}
/** One segment of a YANG path: node name, declaring module, list keys and (for leaf-lists) the instance value.
 * @public
 */
export interface YangPathSegment {
  /** YANG identifier. */
  name: string;
  /** Module that defines this data node. */
  module: string;
  /** List keys in the order declared by the YANG key statement. */
  keys?: readonly YangPathKey[];
  /** Leaf-list instance value, when this segment identifies one instance.
   * @public
   */
  leafListValue?: RestconfScalar;
}

/** Standard NMDA datastores from ietf-datastores, or a module-qualified extension identity.
 * @public
 */
export type RestconfDatastore =
  | "ietf-datastores:operational"
  | "ietf-datastores:running"
  | "ietf-datastores:intended"
  | (string & {});

function xpathPrefix(context: YangModule, targetModule: string): string {
  if (targetModule === context.argument) {
    const prefix = childOf(context, "prefix")?.argument;
    if (!prefix) {
      throw new Error(`Module '${context.argument}' has no prefix statement`);
    }
    return prefix;
  }
  const imported = childrenOf(context, "import").find(
    (item) => item.argument === targetModule,
  );
  const prefix = imported && childOf(imported, "prefix")?.argument;
  if (!prefix) {
    throw new Error(
      `Module '${targetModule}' is not imported into XPath context '${context.argument}'`,
    );
  }
  return prefix;
}

function xpathString(value: string): string {
  if (!value.includes("'")) {
    return `'${value}'`;
  }
  if (!value.includes('"')) {
    return `"${value}"`;
  }
  const pieces = value.split("'");
  const args: string[] = [];
  pieces.forEach((piece, index) => {
    args.push(`'${piece}'`);
    if (index < pieces.length - 1) {
      args.push(`"'"`);
    }
  });
  return `concat(${args.join(",")})`;
}

/** Convert a schema-node path to an absolute YANG XPath expression.
 * @param contextModule - The module whose prefix drives the XPath expression.
 * @param path - The schema-node path segments to convert.
 * @returns The absolute YANG XPath expression.
 *
 * @public
 */
export function nodeToXPath(
  contextModule: YangModule,
  path: readonly YangPathSegment[],
): string {
  if (path.length === 0) {
    return "/";
  }
  return path
    .map((segment) => {
      const prefix = xpathPrefix(contextModule, segment.module);
      const name = `${prefix}:${segment.name}`;
      let result = name;
      for (const key of segment.keys ?? []) {
        result += `[${prefix}:${key.name}=${xpathString(String(key.value))}]`;
      }
      if (segment.leafListValue !== undefined) {
        result += `[.=${xpathString(String(segment.leafListValue))}]`;
      }
      return result;
    })
    .reduce((expression, segment) => `${expression}/${segment}`, "");
}

function pathRoot(root: string): string {
  return `/${root.replace(/^\/+|\/+$/g, "")}`;
}
function encodeKeyValue(value: RestconfScalar): string {
  return encodeURIComponent(String(value)).replace(
    /[!'()*]/g,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
}

/**
 * Convert schema/data path segments to an RFC 8040 data resource URI path.
 * This is a RESTCONF URI, not an XPath expression.
 * @param path - The schema/data path segments to convert.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @returns The RFC 8040 data resource URI path.
 *
 * @public
 */
export function nodeToRestconfDataPath(
  path: readonly YangPathSegment[],
  restconfRoot = "/restconf",
): string {
  if (path.length === 0) {
    return `${pathRoot(restconfRoot)}/data`;
  }
  let previousModule: string | undefined;
  const encoded = path.map((segment) => {
    const qualifiedName =
      previousModule === segment.module
        ? segment.name
        : `${segment.module}:${segment.name}`;
    previousModule = segment.module;
    let resource = qualifiedName;
    if (segment.keys) {
      if (segment.keys.length === 0) {
        throw new Error(`List '${segment.name}' has no key values`);
      }
      resource += `=${segment.keys.map((key) => encodeKeyValue(key.value)).join(",")}`;
    }
    if (segment.leafListValue !== undefined) {
      resource += `=${encodeKeyValue(segment.leafListValue)}`;
    }
    return resource;
  });
  return `${pathRoot(restconfRoot)}/data/${encoded.join("/")}`;
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, (match) => `\\${match}`);
}

function decodeKeyValue(raw: string, resolvedType?: string): RestconfScalar {
  const value = decodeURIComponent(raw);
  if (resolvedType === "boolean") {
    if (value === "true") {
      return true;
    }
    if (value === "false") {
      return false;
    }
    return value;
  }
  if (resolvedType && /^u?int/.test(resolvedType) && /^-?\d+$/.test(value)) {
    return Number(value);
  }
  if (
    resolvedType &&
    resolvedType.startsWith("decimal") &&
    /^-?\d+(\.\d+)?$/.test(value)
  ) {
    return Number(value);
  }
  return value;
}

function schemaChild(
  nodes: readonly CompiledSchemaNode[],
  name: string,
  module?: string,
): CompiledSchemaNode | undefined {
  const matches = nodes.filter(
    (node) => node.name === name && (!module || node.module === module),
  );
  if (matches.length === 0) {
    return undefined;
  }
  if (matches.length > 1) {
    throw new Error(
      `Schema is ambiguous for '${name}' (defined by ${matches.map((node) => node.module).join(", ")}); qualify the segment with its module`,
    );
  }
  return matches[0];
}

/**
 * Inverse of nodeToRestconfDataPath: turn a RESTCONF data-resource URI back
 * into path segments. Accepts absolute URLs, bare paths, and the RFC 8527
 * datastore form (`<root>/ds/<datastore>/data/…`); RPC/action operation paths
 * are refused. Key values decode conservatively: boolean, integer and decimal
 * builtins become JS values, everything else stays a string. Output normalizes
 * like the builder — qualification on the first segment only, module carried
 * on every segment.
 * @param url - The RESTCONF data-resource URI (absolute URL, bare path or RFC 8527 datastore form).
 * @param schema - The compiled schema used to resolve segments back to nodes.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @returns The parsed path segments, or throws when the URI cannot be resolved.
 *
 * @public
 */
export function parseRestconfDataPath(
  url: string | URL,
  schema: CompiledYangSchema,
  restconfRoot = "/restconf",
): YangPathSegment[] {
  const raw =
    typeof url === "string" && /^[a-z][a-z0-9+.-]*:/i.test(url)
      ? new URL(url).pathname
      : String(url);
  const pathOnly = raw.split(/[?#]/, 1)[0]!;
  const root = pathRoot(restconfRoot);
  if (pathOnly.startsWith(`${root}/operations/`)) {
    throw new Error(
      `'${pathOnly}' is an operation path, not a data path; use the RPC builders`,
    );
  }
  const dsMatch = new RegExp(
    `^${escapeRegExp(root)}/ds/[^/]+/data(?:/(.*))?$`,
  ).exec(pathOnly);
  const dataMatch =
    dsMatch ??
    new RegExp(`^${escapeRegExp(root)}/data(?:/(.*))?$`).exec(pathOnly);
  if (!dataMatch) {
    throw new Error(
      `'${pathOnly}' is not a RESTCONF data path under '${root}/data'`,
    );
  }
  const remainder = dataMatch[1] ?? "";
  if (remainder === "") {
    return [];
  }
  const rawSegments = remainder.split("/");
  const segments: YangPathSegment[] = [];
  let level = schema.roots;
  for (let index = 0; index < rawSegments.length; index++) {
    const parsed = parseDataPathSegment(
      rawSegments[index]!,
      index,
      remainder,
      level,
    );
    segments.push(parsed.segment);
    level = parsed.children;
  }
  return segments;
}

function applySegmentValue(
  segment: YangPathSegment,
  node: CompiledSchemaNode,
  valuePart: string | undefined,
  name: string,
): void {
  if (node.kind === "list") {
    if (valuePart === undefined) {
      throw new Error(`List '${name}' requires key values`);
    }
    const rawKeys = valuePart.split(",");
    if (rawKeys.length !== node.keys.length) {
      throw new Error(
        `List '${name}' declares ${node.keys.length} key(s) (${node.keys.join(", ")}) but '${valuePart}' carries ${rawKeys.length}`,
      );
    }
    segment.keys = node.keys.map((keyName, keyIndex) => {
      const keyNode = node.children.find((child) => child.name === keyName);
      return {
        name: keyName,
        value: decodeKeyValue(rawKeys[keyIndex]!, keyNode?.resolvedType),
      };
    });
    return;
  }
  if (node.kind === "leaf-list") {
    if (valuePart === undefined) {
      throw new Error(`Leaf-list '${name}' requires a value`);
    }
    segment.leafListValue = decodeKeyValue(valuePart, node.resolvedType);
    return;
  }
  if (valuePart !== undefined) {
    throw new Error(
      `Node '${name}' (${node.kind}) does not carry a value in the path`,
    );
  }
}

function parseDataPathSegment(
  rawSegment: string,
  index: number,
  remainder: string,
  level: CompiledSchemaNode[],
): { segment: YangPathSegment; children: CompiledSchemaNode[] } {
  if (!rawSegment) {
    throw new Error(`Empty segment in data path '${remainder}'`);
  }
  const eq = rawSegment.indexOf("=");
  const resource = eq === -1 ? rawSegment : rawSegment.slice(0, eq);
  const valuePart = eq === -1 ? undefined : rawSegment.slice(eq + 1);
  const colon = resource.indexOf(":");
  const qualifiedModule = colon === -1 ? undefined : resource.slice(0, colon);
  const name = colon === -1 ? resource : resource.slice(colon + 1);
  if (!name) {
    throw new Error(`Empty node name in segment '${rawSegment}'`);
  }
  const node = schemaChild(level, name, qualifiedModule);
  if (!node) {
    throw new Error(
      `No schema node '${name}' at segment ${index + 1} of '${remainder}'`,
    );
  }
  const segment: YangPathSegment = { module: node.module, name: node.name };
  applySegmentValue(segment, node, valuePart, name);
  return { segment, children: node.children };
}

/** Parse a POST/PUT `Location` header back into path segments (RFC 8040 §4.4.1).
 * @param location - The `Location` header value to parse.
 * @param schema - The compiled schema used to resolve segments back to nodes.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @returns The parsed path segments.
 *
 * @public
 */
export function parseLocationHeader(
  location: string,
  schema: CompiledYangSchema,
  restconfRoot = "/restconf",
): YangPathSegment[] {
  return parseRestconfDataPath(location, schema, restconfRoot);
}

/** Build a RFC 8527 datastore resource path, optionally followed by a data-node path.
 * @param datastore - The datastore qualifier (e.g. `ietf-datastores:running`).
 * @param path - Optional data-node path appended after the datastore segment.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @returns The RFC 8527 datastore resource path.
 *
 * @public
 */
export function nodeToRestconfDatastorePath(
  datastore: RestconfDatastore,
  path: readonly YangPathSegment[] = [],
  restconfRoot = "/restconf",
): string {
  if (!/^[A-Za-z_][A-Za-z0-9_.-]*:[A-Za-z_][A-Za-z0-9_.-]*$/.test(datastore)) {
    throw new Error(
      `Datastore identity '${datastore}' must be module-qualified`,
    );
  }
  const root = `${pathRoot(restconfRoot)}/ds/${datastore}`;
  if (path.length === 0) {
    return root;
  }
  const dataPath = nodeToRestconfDataPath(path, restconfRoot);
  return `${root}${dataPath.slice(`${pathRoot(restconfRoot)}/data`.length)}`;
}

/** RFC 8040 operation resource for a YANG rpc statement.
 * @param operation - The RPC operation whose resource is built.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @returns The `/operations/<module>:<name>` resource path.
 *
 * @public
 */
export function restconfRpcPath(
  operation: Pick<FormRpcOperation, "module" | "name">,
  restconfRoot = "/restconf",
): string {
  return `${pathRoot(restconfRoot)}/operations/${operation.module}:${operation.name}`;
}

/** A built RFC 8040 JSON RPC request — POST, yang-data content type, optional body.
 * @public
 */
export interface RestconfRpcRequest {
  /** Always `POST`. */
  method: "POST";
  /** RESTCONF RPC path (module-qualified). */
  path: string;
  /** Content-Type and Accept headers (yang-data+json). */
  headers: {
    "Content-Type": "application/yang-data+json";
    Accept: "application/yang-data+json";
  };
  /** Optional RPC input resource (absent for parameterless RPCs). */
  body?: Record<string, unknown>;
}

/**
 * RESTCONF query parameters (RFC 8040 §4.8), typed so a typo or a parameter on
 * the wrong method is refused client-side. Vendor parameters must carry an
 * `x-` prefix (RFC 8040 §4.8 recommends prefixing server extensions).
 
 * @public
 */
export interface RestconfQueryParameters {
  /** Config/nonconfig/all selector (RFC 8040 §4.8). */
  content?: "config" | "nonconfig" | "all";
  /** Subtree depth, or `unbounded`. */
  depth?: number | "unbounded";
  /** Field-selection expression (RFC 8040 §4.8). */
  fields?: string;
  /** Filter expression (RFC 8040 §4.8). */
  filter?: string;
  /** List-insert position (first/last/before/after). */
  insert?: "first" | "last" | "before" | "after";
  /** Target point for insert/delete (RFC 8040 §4.8). */
  point?: string;
  /** Time-range start (RFC 8040 §4.8). */
  "start-time"?: string;
  /** Time-range stop (RFC 8040 §4.8). */
  "stop-time"?: string;
  /** Default-value reporting mode (report-all/report-all-tagged/trim/explicit). */
  "with-defaults"?: "report-all" | "report-all-tagged" | "trim" | "explicit";
  /** Report data origin (RFC 8040 §4.8). */
  "with-origin"?: boolean;
  /** Vendor query parameter (must carry an `x-` prefix). */
  [vendor: `x-${string}`]: string | number | boolean;
}

const API_ID = /^[A-Za-z_][A-Za-z0-9_.-]*(:[A-Za-z_][A-Za-z0-9_.-]*)?/;

/** Consume an api-identifier path (`id/id/…`) starting at `pos`; returns the end index or -1. */
function fieldsExprSegment(expr: string, pos: number): number {
  const id = API_ID.exec(expr.slice(pos));
  if (!id) {
    return -1;
  }
  let at = pos + id[0].length;
  for (;;) {
    if (expr[at] !== "/") {
      break;
    }
    at += 1;
    const next = API_ID.exec(expr.slice(at));
    if (!next) {
      return -1;
    }
    at += next[0].length;
  }
  return at;
}

/** Consume a parenthesised sub-selector starting at `pos` (which points at "("); returns the end index or -1. */
function fieldsExprSubSelector(
  expr: string,
  pos: number,
  depth: number,
): number {
  const innerEnd = fieldsExprEnd(expr, pos + 1, depth + 1);
  if (innerEnd < 0 || expr[innerEnd] !== ")") {
    return -1;
  }
  return innerEnd + 1;
}

/** End index of a fields expression at `pos`, or -1 (RFC 8040 §4.8.3 grammar, depth-capped).
 * @public
 */
function fieldsExprEnd(expr: string, pos: number, depth: number): number {
  if (depth > 8) {
    return -1;
  }
  pos = fieldsExprSegment(expr, pos);
  if (pos < 0) {
    return -1;
  }
  if (expr[pos] === "(") {
    pos = fieldsExprSubSelector(expr, pos, depth);
    if (pos < 0) {
      return -1;
    }
  }
  if (expr[pos] === ";") {
    const tail = fieldsExprEnd(expr, pos + 1, depth);
    if (tail < 0) {
      return -1;
    }
    return tail;
  }
  return pos;
}

function isValidFieldsExpr(expr: string): boolean {
  if (!expr) {
    return false;
  }
  const end = fieldsExprEnd(expr, 0, 0);
  return end === expr.length && end > 0;
}

/** Build a RFC 8040 §4.8.3 `fields` expression from a list of selections (paths or sub-selectors).
 * @param selections - Field paths or sub-selectors to join.
 * @returns The `fields` expression value.
 *
 * @public
 */
export function buildRestconfFields(selections: readonly string[]): string {
  if (selections.length === 0) {
    throw new Error("buildRestconfFields requires at least one selection");
  }
  for (const selection of selections) {
    if (!isValidFieldsExpr(selection)) {
      throw new Error(
        `Invalid fields selection '${selection}': expected api-identifier paths joined by '/', optional '(...)' sub-selectors and ';' continuations`,
      );
    }
  }
  return selections.join(";");
}

const CONTENT_VALUES = new Set(["config", "nonconfig", "all"]);
const WITH_DEFAULTS_VALUES = new Set([
  "report-all",
  "report-all-tagged",
  "trim",
  "explicit",
]);
const INSERT_VALUES = new Set(["first", "last", "before", "after"]);
const DATE_TIME =
  /^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:?\d{2})?)?$/;

function dateTimeValidator(name: string) {
  return (value: string | number | boolean): void => {
    if (typeof value !== "string" || !DATE_TIME.test(value)) {
      throw new Error(
        `${name} must be a date-and-time (RFC 6991), e.g. 2026-12-06T10:00:00Z (got '${String(value)}')`,
      );
    }
  };
}

const QUERY_VALIDATORS: Record<
  string,
  (value: string | number | boolean) => void
> = {
  content: (value) => {
    if (typeof value !== "string" || !CONTENT_VALUES.has(value)) {
      throw new Error(
        `content must be one of config, nonconfig, all (got '${String(value)}')`,
      );
    }
  },
  depth: (value) => {
    if (value === "unbounded") {
      return;
    }
    if (
      typeof value !== "number" ||
      !Number.isInteger(value) ||
      value < 1 ||
      value > 65535
    ) {
      throw new Error(
        `depth must be an integer 1..65535 or 'unbounded' (got '${String(value)}')`,
      );
    }
  },
  fields: (value) => {
    if (typeof value !== "string" || !isValidFieldsExpr(value)) {
      throw new Error(
        `fields must be a valid fields expression (got '${String(value)}')`,
      );
    }
  },
  filter: (value) => {
    if (typeof value !== "string" || !value || /[\x00-\x1f]/.test(value)) {
      throw new Error(
        "filter must be a non-empty XPath expression without control characters",
      );
    }
  },
  insert: (value) => {
    if (typeof value !== "string" || !INSERT_VALUES.has(value)) {
      throw new Error(
        `insert must be one of first, last, before, after (got '${String(value)}')`,
      );
    }
  },
  point: (value) => {
    if (typeof value !== "string" || !value || /[\x00-\x1f]/.test(value)) {
      throw new Error(
        "point must be a non-empty path without control characters",
      );
    }
  },
  "start-time": dateTimeValidator("start-time"),
  "stop-time": dateTimeValidator("stop-time"),
  "with-defaults": (value) => {
    if (typeof value !== "string" || !WITH_DEFAULTS_VALUES.has(value)) {
      throw new Error(
        `with-defaults must be one of report-all, report-all-tagged, trim, explicit (got '${String(value)}')`,
      );
    }
  },
  "with-origin": (value) => {
    if (typeof value !== "boolean") {
      throw new Error(
        "with-origin is a presence-only query parameter; pass true or false",
      );
    }
  },
};

function validateQueryValue(
  name: string,
  value: string | number | boolean,
): void {
  // Vendor parameters are server-defined and pass through unchecked.
  QUERY_VALIDATORS[name]?.(value);
}
type QuerySurface = {
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  kind: "data" | "rpc";
};

const DATA_GET_HEAD = new Set([
  "content",
  "depth",
  "fields",
  "filter",
  "start-time",
  "stop-time",
  "with-defaults",
  "with-origin",
]);
const DATA_POST_PUT = new Set(["insert", "point"]);

function allowedQueryParameters(surface: QuerySurface): Set<string> {
  if (surface.kind === "rpc") {
    return new Set<string>();
  }
  if (surface.method === "GET" || surface.method === "HEAD") {
    return DATA_GET_HEAD;
  }
  if (surface.method === "POST" || surface.method === "PUT") {
    return DATA_POST_PUT;
  }
  return new Set<string>();
}

function validateInsertPoint(
  surface: QuerySurface,
  query: RestconfQueryParameters,
): void {
  if (surface.kind !== "data") {
    return;
  }
  if (surface.method !== "POST" && surface.method !== "PUT") {
    return;
  }
  const insert = query.insert;
  const point = query.point;
  if ((insert === "before" || insert === "after") && !point) {
    throw new Error(
      `The insert parameter '${insert}' requires a point (RFC 8040 §4.8.6)`,
    );
  }
  if (point && insert !== "before" && insert !== "after") {
    throw new Error(
      "The point parameter requires insert 'before' or 'after' (RFC 8040 §4.8.6)",
    );
  }
}

function encodeQueryEntries(
  entries: [string, unknown][],
  parameters: string[],
): void {
  for (const [name, value] of entries) {
    if (name === "with-origin") {
      if (value === true) {
        parameters.push("with-origin");
      }
      continue;
    }
    parameters.push(
      `${encodeURIComponent(name)}=${encodeURIComponent(String(value))}`,
    );
  }
}

function withQuery(
  path: string,
  query: RestconfQueryParameters | undefined,
  surface: QuerySurface,
): string {
  if (!query) {
    return path;
  }
  const allowed = allowedQueryParameters(surface);
  const entries = Object.entries(query);
  for (const [name, value] of entries) {
    if (name.startsWith("x-")) {
      continue; // vendor parameters are server-defined
    }
    if (!allowed.has(name)) {
      throw new Error(
        `The '${name}' query parameter is not valid on ${surface.method} requests`,
      );
    }
    validateQueryValue(name, value as string | number | boolean);
  }
  validateInsertPoint(surface, query);
  const parameters: string[] = [];
  encodeQueryEntries(entries, parameters);
  return parameters.length ? `${path}?${parameters.join("&")}` : path;
}
/** A built data CRUD/HEAD request — method, path, headers, optional body and listing marker.
 * @public
 */
export interface RestconfDataRequest {
  /** HTTP method (GET, HEAD, POST, PUT, PATCH, DELETE). */
  method: "GET" | "HEAD" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** RESTCONF data path (module-qualified). */
  path: string;
  /** Accept (and Content-Type for writes) headers. */
  headers: {
    Accept: "application/yang-data+json";
    "Content-Type"?: "application/yang-data+json";
  };
  /** Optional resource body (POST/PUT/PATCH). */
  body?: Record<string, unknown>;
  /** Present on listing reads (10.4.9.4): marks the request as a listing read and names the query parameter it owns. */
  listing?: { parameter: string };
}

/** Prepare RFC 8527 datastore operations. HEAD is useful for NMDA capability probing.
 * @param method - The HTTP method (HEAD, GET, POST, PUT, PATCH, DELETE).
 * @param datastore - The datastore qualifier (e.g. `ietf-datastores:operational`).
 * @param path - Optional data-node path within the datastore.
 * @param resource - Optional resource to carry in the body (POST/PUT/PATCH).
 * @param query - Optional query parameters.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @returns The prepared data request.
 *
 * @public
 */
export function createRestconfDatastoreRequest(
  method: RestconfDataRequest["method"],
  datastore: RestconfDatastore,
  path: readonly YangPathSegment[] = [],
  resource?: { module: string; name: string; data: Record<string, unknown> },
  query?: RestconfQueryParameters,
  restconfRoot = "/restconf",
): RestconfDataRequest {
  const target = nodeToRestconfDatastorePath(datastore, path, restconfRoot);
  validateDatastoreRequest(method, path.length, resource, query, datastore);
  const body = resource
    ? dataEnvelope(resource.module, resource.name, resource.data)
    : undefined;
  return dataRequest(
    method,
    withQuery(target, query, { method, kind: "data" }),
    body,
  );
}

function hasBodyMethod(method: RestconfDataRequest["method"]): boolean {
  return method === "POST" || method === "PUT" || method === "PATCH";
}

function requiresTargetResource(
  method: RestconfDataRequest["method"],
): boolean {
  return method === "PUT" || method === "PATCH" || method === "DELETE";
}

function validateWithOrigin(
  method: RestconfDataRequest["method"],
  query: RestconfQueryParameters | undefined,
  datastore: RestconfDatastore,
): void {
  if (query?.["with-origin"] !== true) {
    return;
  }
  if (method !== "GET") {
    throw new Error(
      "The with-origin query parameter is only valid on GET requests",
    );
  }
  if (datastore !== "ietf-datastores:operational") {
    throw new Error(
      "The with-origin query parameter requires the operational datastore",
    );
  }
}

function validateDatastoreRequest(
  method: RestconfDataRequest["method"],
  pathLength: number,
  resource:
    { module: string; name: string; data: Record<string, unknown> } | undefined,
  query: RestconfQueryParameters | undefined,
  datastore: RestconfDatastore,
): void {
  const bodyMethod = hasBodyMethod(method);
  if (bodyMethod && !resource) {
    throw new Error(`${method} requires a data resource body`);
  }
  if (!bodyMethod && resource) {
    throw new Error(`${method} does not accept a data resource body`);
  }
  if (requiresTargetResource(method) && pathLength === 0) {
    throw new Error(`${method} requires a target data resource`);
  }
  validateWithOrigin(method, query, datastore);
}

/** Probe whether a server exposes the mandatory NMDA operational datastore (RFC 8527 §2).
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @returns A HEAD request against the operational datastore root.
 *
 * @public
 */
export function createRestconfNmdaProbeRequest(
  restconfRoot = "/restconf",
): RestconfDataRequest {
  return createRestconfDatastoreRequest(
    "HEAD",
    "ietf-datastores:operational",
    [],
    undefined,
    undefined,
    restconfRoot,
  );
}

const DATA_ACCEPT = "application/yang-data+json" as const;
const DATA_CONTENT_TYPE = "application/yang-data+json" as const;

function dataRequest(
  method: RestconfDataRequest["method"],
  path: string,
  body?: Record<string, unknown>,
): RestconfDataRequest {
  const hasBody = body !== undefined;
  return {
    method,
    path,
    headers: {
      Accept: DATA_ACCEPT,
      ...(hasBody ? { "Content-Type": DATA_CONTENT_TYPE } : {}),
    },
    ...(hasBody ? { body } : {}),
  };
}

/**
 * RFC 7951 value of one data resource's own node: a record of children for
 * container/list resources, a scalar (or an array of scalars) when a top-level
 * leaf or leaf-list is itself the resource (RFC 8040 PUT/PATCH targets any
 * data resource, not only containers).
 * @public
 */
export type RestconfResourceData =
  Record<string, unknown> | number | boolean | string | readonly unknown[];

function dataEnvelope(
  module: string,
  name: string,
  data: RestconfResourceData,
): Record<string, unknown> {
  if (!module || !name) {
    throw new Error("A data resource module and name are required");
  }
  if (data === undefined || data === null) {
    throw new Error("RESTCONF data is required");
  }
  return { [`${module}:${name}`]: data };
}

/** Prepare a GET request for a data resource or collection.
 * @param path - The data resource path (empty = the RESTCONF root).
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @param query - Optional query parameters.
 * @returns The prepared GET request.
 *
 * @public
 */
export function createRestconfGetRequest(
  path: readonly YangPathSegment[] = [],
  restconfRoot = "/restconf",
  query?: RestconfQueryParameters,
): RestconfDataRequest {
  return dataRequest(
    "GET",
    withQuery(nodeToRestconfDataPath(path, restconfRoot), query, {
      method: "GET",
      kind: "data",
    }),
  );
}

/** Options for {@link createRestconfListingRequest} — root, content and host query parameters.
 * @public
 */
export interface RestconfListingRequestOptions {
  /** RESTCONF root prefix (default `/restconf`). */
  restconfRoot?: string;
  /** Config/nonconfig/all selector for the listing read. */
  content?: "config" | "nonconfig" | "all";
  /** Host query parameters (depth rides here — the hook does not rely on it). `fields` is refused: the listing read owns it. */
  query?: RestconfQueryParameters;
}

/** Walk the compiled schema along a parent path; undefined for the empty (datastore) path. */
function schemaNodeAt(
  schema: CompiledYangSchema,
  path: readonly YangPathSegment[],
): CompiledSchemaNode | undefined {
  if (path.length === 0) {
    return undefined;
  }
  let level = schema.roots;
  let node: CompiledSchemaNode | undefined;
  for (const segment of path) {
    node = level.find(
      (candidate) =>
        candidate.name === segment.name && candidate.module === segment.module,
    );
    if (!node) {
      throw new Error(
        `No schema node '${segment.name}' (module '${segment.module}') in the parent path`,
      );
    }
    level = node.children;
  }
  return node;
}

/**
 * 10.4.9.4 — the listing read: `GET <parent>?fields=<list>(<key1>;<key2>…)`.
 * Targets the PARENT data resource (the container or list entry that holds
 * the list; the datastore resource `{+restconf}/data` for a top-level list),
 * never the list itself — `depth=1` does not enumerate entries (RFC 8040
 * §4.8.2, §B.3.2/erratum 6473), so `fields` (§4.8.3) is what forces the keys
 * in. Identifiers are module-qualified where §3.5.3.1 requires it (a list
 * defined in a module other than its parent, or under the datastore).
 * @public
 */
function resolveListNode(
  schema: CompiledYangSchema,
  parentPath: readonly YangPathSegment[],
  list: string,
): { parent: CompiledSchemaNode | undefined; listNode: CompiledSchemaNode } {
  const parent = schemaNodeAt(schema, parentPath);
  const level = parent ? parent.children : schema.roots;
  const listNode = level.find((candidate) => candidate.name === list);
  if (!listNode) {
    throw new Error(
      `List '${list}' is not a child of '${parent ? parent.name : "{+restconf}/data"}' in the supplied modules`,
    );
  }
  if (listNode.kind !== "list") {
    throw new Error(`Node '${list}' is a ${listNode.kind}, not a list`);
  }
  if (listNode.keys.length === 0) {
    throw new Error(
      `List '${list}' declares no keys — a keyless (config false) list has no addressable entry and cannot be listed`,
    );
  }
  return { parent, listNode };
}

function qualifiedKeyRefs(listNode: CompiledSchemaNode): string[] {
  return listNode.keys.map((keyName) => {
    const keyNode = listNode.children.find((child) => child.name === keyName);
    return keyNode && keyNode.module !== listNode.module
      ? `${keyNode.module}:${keyNode.name}`
      : keyName;
  });
}

/** Build an RFC 8040 listing-read request — fields expression owned by the read, depth rides the host query.
 * @param parentPath - The path of the parent node holding the list.
 * @param list - The list name to read.
 * @param schema - The compiled schema used to resolve the list node.
 * @param options - Root, content and host query parameters (`fields` is refused — the read owns it).
 * @returns The prepared listing-read request.
 *
 * @public
 */
export function createRestconfListingRequest(
  parentPath: readonly YangPathSegment[],
  list: string,
  schema: CompiledYangSchema,
  options: RestconfListingRequestOptions = {},
): RestconfDataRequest {
  if (options.query?.fields !== undefined) {
    throw new Error(
      "The listing request owns the fields parameter — pass depth and content via query/options instead",
    );
  }
  const { parent, listNode } = resolveListNode(schema, parentPath, list);
  const qualified = !parent || listNode.module !== parent.module;
  const listRef = qualified
    ? `${listNode.module}:${listNode.name}`
    : listNode.name;
  const keyRefs = qualifiedKeyRefs(listNode);
  const fields = buildRestconfFields([`${listRef}(${keyRefs.join(";")})`]);
  const query: RestconfQueryParameters = {
    ...(options.content ? { content: options.content } : {}),
    ...options.query,
    fields,
  };
  const request = createRestconfGetRequest(
    parentPath,
    options.restconfRoot ?? "/restconf",
    query,
  );
  request.listing = { parameter: "fields" };
  return request;
}

/**
 * 10.4.9.5 — decode the listing read's response into per-entry key values.
 * The body is the parent resource encoded per RFC 7951 (§5.4: a list instance
 * is a name/array pair; member order inside an entry is arbitrary). An empty
 * array and an absent member both mean no entries; the §B.3.2 depth shape
 * (member present but not an array) means the server returned no entries —
 * the decoder never invents keys. An entry missing a key leaf is returned as
 * `incomplete` with `undefined` in its place, never repaired.
 */
/** One entry of a listing read: its key values (aligned with the key order) and a complete/incomplete verdict — never repaired.
 * @public
 */
export interface RestconfListEntry {
  /** Key values aligned with the list's key-statement order; `undefined` for a key leaf the entry omits. */
  keys: readonly unknown[];
  /** "incomplete" when one or more key leaves are absent — never repaired. */
  status: "complete" | "incomplete";
}

const localMemberName = (member: string): string => {
  const colon = member.indexOf(":");
  return colon <= 0 ? member : member.slice(colon + 1);
};

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export function findSchemaListNode(
  schema: CompiledYangSchema,
  list: string,
): CompiledSchemaNode {
  const found: CompiledSchemaNode[] = [];
  const walk = (nodes: readonly CompiledSchemaNode[]): void => {
    for (const node of nodes) {
      if (node.name === list) {
        found.push(node);
      }
      walk(node.children);
    }
  };
  walk(schema.roots);
  if (found.length === 0) {
    throw new Error(`List '${list}' is not in the supplied modules`);
  }
  if (found.length > 1) {
    throw new Error(
      `List '${list}' is ambiguous in the supplied modules (${found.map((node) => node.path).join(", ")})`,
    );
  }
  const node = found[0]!;
  if (node.kind !== "list") {
    throw new Error(`Node '${list}' is a ${node.kind}, not a list`);
  }
  return node;
}

/** Locate the list member: at the root (datastore shape) or one level down (parent shape). Throws on ambiguity.
 * @public
 */
function locateListMember(
  body: Record<string, unknown>,
  list: string,
): unknown {
  for (const [member, value] of Object.entries(body)) {
    if (localMemberName(member) === list) {
      return value;
    }
  }
  const matches: unknown[] = [];
  for (const value of Object.values(body)) {
    if (!isPlainObject(value)) {
      continue;
    }
    for (const [member, nested] of Object.entries(value)) {
      if (localMemberName(member) === list) {
        matches.push(nested);
      }
    }
  }
  if (matches.length === 0) {
    return undefined;
  }
  if (matches.length > 1) {
    throw new Error(
      `Body carries more than one '${list}' member — pass a narrower body rather than guess`,
    );
  }
  return matches[0];
}

/** Read and decode a listing-read response into key-aligned entries — incomplete entries kept, never repaired.
 * @param body - The parsed listing response body.
 * @param list - The list name the body carries.
 * @param schema - The compiled schema used to align entries to keys.
 * @returns Key-aligned list entries (incomplete entries kept).
 *
 * @public
 */
export function readRestconfListEntries(
  body: unknown,
  list: string,
  schema: CompiledYangSchema,
): readonly RestconfListEntry[] {
  const listNode = findSchemaListNode(schema, list);
  if (!isPlainObject(body)) {
    throw new Error(`Listing body for '${list}' is not an object`);
  }
  const member = locateListMember(body, list);
  if (member === undefined) {
    return [];
  }
  if (isPlainObject(member)) {
    return [];
  }
  if (!Array.isArray(member)) {
    throw new Error(`Listing member '${list}' is not an array`);
  }
  return member.map((element, index) => {
    if (!isPlainObject(element)) {
      throw new Error(`Listing entry ${index} for '${list}' is not an object`);
    }
    const byLocalName = new Map(
      Object.entries(element).map(([member, value]) => [
        localMemberName(member),
        value === null ? undefined : value,
      ]),
    );
    const keys = listNode.keys.map((keyName) => byLocalName.get(keyName));
    const status = keys.every((value) => value !== undefined)
      ? "complete"
      : "incomplete";
    return { keys, status };
  });
}

/** Create a child resource by POSTing it to its parent resource (RFC 8040 §4.4.1).
 * @param parentPath - The path of the parent resource.
 * @param resource - The child resource (module, name and data) to create.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @param query - Optional query parameters.
 * @returns The prepared POST request.
 *
 * @public
 */
export function createRestconfAddRequest(
  parentPath: readonly YangPathSegment[],
  resource: { module: string; name: string; data: RestconfResourceData },
  restconfRoot = "/restconf",
  query?: RestconfQueryParameters,
): RestconfDataRequest {
  return dataRequest(
    "POST",
    withQuery(nodeToRestconfDataPath(parentPath, restconfRoot), query, {
      method: "POST",
      kind: "data",
    }),
    dataEnvelope(resource.module, resource.name, resource.data),
  );
}

/** Delete the target data resource (RFC 8040 §4.7).
 * @param path - The data resource path to delete.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @param query - Optional query parameters.
 * @returns The prepared DELETE request.
 *
 * @public
 */
export function createRestconfDeleteRequest(
  path: readonly YangPathSegment[],
  restconfRoot = "/restconf",
  query?: RestconfQueryParameters,
): RestconfDataRequest {
  if (path.length === 0) {
    throw new Error("DELETE requires a target data resource");
  }
  return dataRequest(
    "DELETE",
    withQuery(nodeToRestconfDataPath(path, restconfRoot), query, {
      method: "DELETE",
      kind: "data",
    }),
  );
}

/** Create or replace the target data resource using PUT (RFC 8040 §4.5).
 * @param path - The data resource path to create or replace.
 * @param resource - The resource (module, name and data) to carry.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @param query - Optional query parameters.
 * @returns The prepared PUT request.
 *
 * @public
 */
export function createRestconfSetRequest(
  path: readonly YangPathSegment[],
  resource: { module: string; name: string; data: RestconfResourceData },
  restconfRoot = "/restconf",
  query?: RestconfQueryParameters,
): RestconfDataRequest {
  if (path.length === 0) {
    throw new Error("PUT requires a target data resource");
  }
  return dataRequest(
    "PUT",
    withQuery(nodeToRestconfDataPath(path, restconfRoot), query, {
      method: "PUT",
      kind: "data",
    }),
    dataEnvelope(resource.module, resource.name, resource.data),
  );
}

/**
 * Merge supplied nodes into an existing data resource using plain PATCH.
 * RESTCONF POST creates a child resource; PATCH is the partial update method.
 * @param path - The data resource path to merge into.
 * @param resource - The resource (module, name and data) to merge.
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @param query - Optional query parameters.
 * @returns The prepared PATCH request.
 *
 * @public
 */
export function createRestconfUpdateRequest(
  path: readonly YangPathSegment[],
  resource: { module: string; name: string; data: RestconfResourceData },
  restconfRoot = "/restconf",
  query?: RestconfQueryParameters,
): RestconfDataRequest {
  if (path.length === 0) {
    throw new Error("PATCH requires a target data resource");
  }
  return dataRequest(
    "PATCH",
    withQuery(nodeToRestconfDataPath(path, restconfRoot), query, {
      method: "PATCH",
      kind: "data",
    }),
    dataEnvelope(resource.module, resource.name, resource.data),
  );
}

/** Extract one module-qualified node from a RESTCONF JSON response body.
 * @param response - The parsed RESTCONF response body.
 * @param module - The module qualifier of the node to extract.
 * @param name - The node name to extract.
 * @returns The extracted node value, or `undefined` when absent.
 *
 * @public
 */
export function readRestconfData(
  response: unknown,
  module: string,
  name: string,
): unknown {
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    return undefined;
  }
  return (response as Record<string, unknown>)[`${module}:${name}`];
}

/**
 * Prepare an RFC 8040 JSON request that invokes a YANG action by POSTing to the
 * data resource that holds it (§3.6): `{+restconf}/data/<parent path>/<action>`,
 * list keys included. The input wrapper follows the action's own module.
 * The parent path must structurally match the action's schema ancestors; list
 * keys are caller-supplied per instance.
 * @public
 */
function validateActionParentPath(
  operation: FormRpcOperation,
  parentPath: readonly YangPathSegment[],
): void {
  if (parentPath.length !== operation.parentPath.length) {
    throw new Error(
      `Action '${operation.module}:${operation.name}' lives under ${operation.parentPath.map((part) => part.name).join("/") || "<module root>"}; parent path has ${parentPath.length} segment(s), expected ${operation.parentPath.length}`,
    );
  }
  for (let index = 0; index < parentPath.length; index++) {
    const segment = parentPath[index]!;
    const ancestor = operation.parentPath[index]!;
    if (segment.module !== ancestor.module || segment.name !== ancestor.name) {
      throw new Error(
        `Action '${operation.module}:${operation.name}' lives under ${operation.parentPath.map((part) => part.name).join("/")}; parent segment ${index} is '${segment.module}:${segment.name}'`,
      );
    }
  }
}

/** Build an RFC 8040 action request — POST to the action resource, with the parent path folded in.
 * @param operation - The action operation to invoke.
 * @param parentPath - The path of the parent node holding the action.
 * @param input - Optional input object (required when the action declares an input).
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @param query - Optional query parameters.
 * @returns The prepared action request.
 *
 * @public
 */
export function createRestconfActionRequest(
  operation: FormRpcOperation,
  parentPath: readonly YangPathSegment[],
  input?: Record<string, unknown>,
  restconfRoot = "/restconf",
  query?: RestconfQueryParameters,
): RestconfRpcRequest {
  if (operation.kind !== "action") {
    throw new Error(
      `Action builder received '${operation.kind}' operation '${operation.module}:${operation.name}'; use createRestconfRpcRequest for RPCs`,
    );
  }
  validateActionParentPath(operation, parentPath);
  if (!operation.hasInput && input !== undefined) {
    throw new Error(`Action '${operation.name}' has no input statement`);
  }
  const body =
    operation.hasInput && input !== undefined
      ? { [`${operation.module}:input`]: input }
      : undefined;
  return {
    method: "POST",
    path: withQuery(
      `${nodeToRestconfDataPath(parentPath, restconfRoot)}/${operation.name}`,
      query,
      { method: "POST", kind: "rpc" },
    ),
    headers: {
      "Content-Type": "application/yang-data+json",
      Accept: "application/yang-data+json",
    },
    ...(body ? { body } : {}),
  };
}

/** Prepare an RFC 8040 JSON RPC request body; it does not send the request.
 * @param operation - The RPC operation to invoke.
 * @param input - Optional input object (required when the RPC declares an input).
 * @param restconfRoot - The RESTCONF root prefix (default `/restconf`).
 * @param query - Optional query parameters.
 * @returns The prepared RPC request.
 *
 * @public
 */
export function createRestconfRpcRequest(
  operation: FormRpcOperation,
  input?: Record<string, unknown>,
  restconfRoot = "/restconf",
  query?: RestconfQueryParameters,
): RestconfRpcRequest {
  if (operation.kind === "action") {
    throw new Error(
      `Action '${operation.module}:${operation.name}' must be invoked via createRestconfActionRequest (RFC 8040 §3.6), not the /operations subtree`,
    );
  }
  if (!operation.hasInput && input !== undefined) {
    throw new Error(`RPC '${operation.name}' has no input statement`);
  }
  const body =
    operation.hasInput && input !== undefined
      ? { [`${operation.module}:input`]: input }
      : undefined;
  return {
    method: "POST",
    path: withQuery(restconfRpcPath(operation, restconfRoot), query, {
      method: "POST",
      kind: "rpc",
    }),
    headers: {
      "Content-Type": "application/yang-data+json",
      Accept: "application/yang-data+json",
    },
    ...(body ? { body } : {}),
  };
}

/** Extract the RFC 8040 JSON output wrapper from a successful RPC response.
 * @param operation - The RPC operation whose output wrapper is extracted.
 * @param response - The parsed RPC response body.
 * @returns The output object, or `undefined` when the operation has no output or the body carries none.
 *
 * @public
 */
export function readRestconfRpcOutput(
  operation: FormRpcOperation,
  response: unknown,
): Record<string, unknown> | undefined {
  if (!operation.hasOutput) {
    return undefined;
  }
  if (!response || typeof response !== "object" || Array.isArray(response)) {
    return undefined;
  }
  const wrapper = (response as Record<string, unknown>)[
    `${operation.module}:output`
  ];
  return wrapper && typeof wrapper === "object" && !Array.isArray(wrapper)
    ? (wrapper as Record<string, unknown>)
    : undefined;
}
