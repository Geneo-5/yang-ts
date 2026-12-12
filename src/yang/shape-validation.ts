/**
 * Statement-shape validation extracted from `compileYangModules` (ROADMAP
 * audit backlog: one extraction per change). Owns the singleton/required
 * child tables, the interval-endpoint jail, the metadata and mount-point
 * jails and the recursive visit; `report` and `resolveBuiltinQuietly` arrive
 * through `ShapeValidationDeps` — no module-level state, no back-reference
 * to the compiler except the injected helpers.
 */
import { RESTRICTION_BUILTINS } from "../types/builtins.js";
import { compileXsdPattern } from "../types/xsd-pattern.js";
import { childOf, childrenOf } from "./parser.js";
import type { YangModule, YangStatement } from "./ast.js";
import type { CompilerDiagnostic } from "./compiler.js";

export interface ShapeValidationDeps {
  report: (
    code: CompilerDiagnostic["code"],
    message: string,
    module: YangModule,
    source: YangStatement,
  ) => void;
  resolveBuiltinQuietly: (
    owner: YangModule,
    type: YangStatement,
  ) => string | undefined;
}

/** RFC 8528 §3.1: recursively check a statement tree for a mount-point. */
export function containsMountPoint(statement: YangStatement): boolean {
  if (childrenOf(statement, "mount-point").length > 0) {
    return true;
  }
  for (const child of statement.children) {
    if (containsMountPoint(child)) {
      return true;
    }
  }
  return false;
}

/** RFC 8528 §3.1: mount-point parents and label grammar. */
const MOUNT_POINT_PARENTS = new Set(["container", "list"]);
const YANG_IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_.-]*$/;

/** Required substatement per restricted built-in type (RFC 7950 §9). */
const REQUIRED_SUBSTATEMENT_BY_TYPE: Readonly<Record<string, string>> = {
  decimal64: "fraction-digits",
  leafref: "path",
  enumeration: "enum",
  bits: "bit",
  union: "type",
  identityref: "base",
};

/**
 * Is `endpoint` a lexical bound for `builtinType` (RFC 7950 §9.2.4 range,
 * §9.4.4 length)? `min`/`max` are always legal; ranges take signed integers
 * (plus fixed-point decimals for decimal64 with the declared
 * `fraction-digits`), lengths take non-negative integers.
 */
function intervalEndpointValid(
  endpoint: string,
  builtinType: string,
  fractionDigits: string | undefined,
): boolean {
  if (endpoint === "min" || endpoint === "max") {
    return true;
  }
  if (builtinType === "decimal64") {
    if (!/^[+-]?\d+(\.\d+)?$/.test(endpoint) || fractionDigits === undefined) {
      return false;
    }
    return (
      (/\.(\d+)$/.exec(endpoint)?.[1]?.length ?? 0) <= Number(fractionDigits)
    );
  }
  if (builtinType === "string") {
    return /^\d+$/.test(endpoint);
  }
  return /^[+-]?\d+$/.test(endpoint);
}

function reportIntervalEndpoint(
  endpoint: string,
  child: YangStatement,
  statement: YangStatement,
  builtinType: string,
  root: YangModule,
  report: ShapeValidationDeps["report"],
): void {
  report(
    "invalid-type-restriction",
    `Endpoint '${endpoint ?? ""}' of '${child.keyword} ${statement.argument ?? ""}' is not a valid bound for '${builtinType}'`,
    root,
    child,
  );
}

function checkIntervalEndpoints(
  statement: YangStatement,
  child: YangStatement,
  builtinType: string,
  root: YangModule,
  report: ShapeValidationDeps["report"],
): void {
  // RFC 7950 §9.2.4/§9.3.4/§9.4.4: every interval endpoint must be a lexical
  // bound of the restricted built-in (or min/max); an unparsable endpoint is
  // a restriction error, not an unbounded range.
  for (const interval of (child.argument ?? "").split("|")) {
    const [lowText = "", highText] = interval.trim().split("..");
    const high = (highText ?? lowText).trim();
    for (const endpoint of [lowText.trim(), high]) {
      if (
        !intervalEndpointValid(
          endpoint,
          builtinType,
          childOf(statement, "fraction-digits")?.argument,
        )
      ) {
        reportIntervalEndpoint(
          endpoint,
          child,
          statement,
          builtinType,
          root,
          report,
        );
      }
    }
  }
}

function checkPatternChild(
  child: YangStatement,
  root: YangModule,
  report: ShapeValidationDeps["report"],
): void {
  // RFC 7950 §9.4.6: a pattern that cannot be proven equivalent to the XML
  // Schema grammar stays pending — report it so the author learns why
  // validation is pending.
  if (!compileXsdPattern(child.argument ?? "")) {
    report(
      "pending-pattern",
      `Pattern '${child.argument ?? ""}' uses a construct that cannot be proven equivalent to XML Schema and stays pending`,
      root,
      child,
    );
  }
}

function checkRestrictionChild(
  child: YangStatement,
  statement: YangStatement,
  builtinType: string | undefined,
  typeName: string,
  root: YangModule,
  report: ShapeValidationDeps["report"],
): void {
  const allowed = RESTRICTION_BUILTINS[child.keyword];
  if (!allowed || !builtinType) {
    return;
  }
  if (!allowed.has(builtinType)) {
    report(
      "invalid-type-restriction",
      `Restriction '${child.keyword}' is not valid for type '${typeName}' of kind '${builtinType}'`,
      root,
      child,
    );
    return;
  }
  if (child.keyword === "pattern") {
    checkPatternChild(child, root, report);
    return;
  }
  if (child.keyword === "range" || child.keyword === "length") {
    checkIntervalEndpoints(statement, child, builtinType, root, report);
  }
}

function reportMountPointParentViolations(
  mountPoints: YangStatement[],
  statement: YangStatement,
  root: YangModule,
  report: ShapeValidationDeps["report"],
): void {
  for (const mountPoint of mountPoints) {
    report(
      "invalid-schema-mount",
      `Statement 'mount-point' is not allowed under '${statement.keyword}'`,
      root,
      mountPoint,
    );
  }
}

function reportDuplicateMountPoints(
  mountPoints: YangStatement[],
  statement: YangStatement,
  root: YangModule,
  report: ShapeValidationDeps["report"],
): void {
  for (const duplicate of mountPoints.slice(1)) {
    report(
      "invalid-schema-mount",
      `Statement 'mount-point' may appear at most once under '${statement.keyword}'`,
      root,
      duplicate,
    );
  }
}

function checkMountPointArgument(
  mountPoint: YangStatement,
  isYangVersion1: boolean,
  root: YangModule,
  report: ShapeValidationDeps["report"],
): void {
  if (isYangVersion1) {
    report(
      "invalid-schema-mount",
      `Statement 'mount-point' is not allowed in a YANG version 1 module`,
      root,
      mountPoint,
    );
    return;
  }
  const label = mountPoint.argument?.trim();
  if (!label) {
    report(
      "invalid-schema-mount",
      `Statement 'mount-point' requires a label argument`,
      root,
      mountPoint,
    );
    return;
  }
  if (!YANG_IDENTIFIER.test(label)) {
    report(
      "invalid-schema-mount",
      `Statement 'mount-point' label '${label}' is not a valid YANG identifier`,
      root,
      mountPoint,
    );
  }
}

export function validateStatementShape(
  root: YangModule,
  deps: ShapeValidationDeps,
): void {
  const { report, resolveBuiltinQuietly } = deps;
  const singletonChildren: Readonly<Record<string, readonly string[]>> = {
    module: [
      "yang-version",
      "namespace",
      "prefix",
      "organization",
      "contact",
      "description",
      "reference",
    ],
    submodule: [
      "yang-version",
      "belongs-to",
      "organization",
      "contact",
      "description",
      "reference",
    ],
    "belongs-to": ["prefix"],
    leaf: [
      "type",
      "units",
      "default",
      "config",
      "mandatory",
      "status",
      "description",
      "reference",
      "when",
    ],
    "leaf-list": [
      "type",
      "units",
      "config",
      "min-elements",
      "max-elements",
      "ordered-by",
      "status",
      "description",
      "reference",
      "when",
    ],
    typedef: ["type", "units", "default", "status", "description", "reference"],
    type: ["range", "length", "path", "require-instance", "fraction-digits"],
    container: [
      "presence",
      "config",
      "status",
      "description",
      "reference",
      "when",
    ],
    list: [
      "key",
      "config",
      "min-elements",
      "max-elements",
      "ordered-by",
      "status",
      "description",
      "reference",
      "when",
    ],
    choice: [
      "default",
      "config",
      "mandatory",
      "status",
      "description",
      "reference",
      "when",
    ],
    case: ["status", "description", "reference", "when"],
    rpc: ["input", "output", "status", "description", "reference"],
    action: ["input", "output", "status", "description", "reference"],
    notification: ["status", "description", "reference"],
    enum: ["value", "status", "description", "reference"],
    bit: ["position", "status", "description", "reference"],
    augment: ["when", "status", "description", "reference"],
    anydata: [
      "when",
      "config",
      "mandatory",
      "status",
      "description",
      "reference",
    ],
    anyxml: [
      "when",
      "config",
      "mandatory",
      "status",
      "description",
      "reference",
    ],
    grouping: ["status", "description", "reference"],
    feature: ["status", "description", "reference"],
    identity: ["status", "description", "reference"],
    extension: ["argument", "status", "description", "reference"],
    deviation: ["description", "reference"],
    uses: ["when", "status", "description", "reference"],
    refine: [
      "presence",
      "config",
      "mandatory",
      "min-elements",
      "max-elements",
      "description",
      "reference",
    ],
    when: ["description", "reference"],
  };
  const requiredChildren: Readonly<Record<string, readonly string[]>> = {
    module: ["yang-version", "namespace", "prefix"],
    submodule: ["yang-version", "belongs-to"],
    typedef: ["type"],
    leaf: ["type"],
    "leaf-list": ["type"],
    "belongs-to": ["prefix"],
  };
  // RFC 7952: the metadata statement is allowed in data nodes and operations,
  // and carries only the substatements the RFC defines, each taking a single
  // string argument and no children.
  const METADATA_PARENTS = new Set([
    "leaf",
    "leaf-list",
    "container",
    "list",
    "choice",
    "case",
    "anydata",
    "anyxml",
    "rpc",
    "action",
    "notification",
  ]);
  const METADATA_SUBSTATEMENTS = new Set([
    "when",
    "must",
    "if-feature",
    "revision",
    "description",
    "reference",
    "must-supported",
    "must-not-supported",
  ]);
  const validateMetadata = (
    statement: YangStatement,
    root: YangModule,
  ): void => {
    for (const child of statement.children) {
      if (!METADATA_SUBSTATEMENTS.has(child.keyword)) {
        report(
          "invalid-metadata",
          `Statement '${child.keyword}' is not a valid metadata substatement`,
          root,
          child,
        );
        continue;
      }
      if (child.children.length > 0) {
        report(
          "invalid-metadata",
          `Metadata substatement '${child.keyword}' takes no children`,
          root,
          child,
        );
      }
      if (child.argument === undefined || child.argument.trim() === "") {
        report(
          "invalid-metadata",
          `Metadata substatement '${child.keyword}' requires a string argument`,
          root,
          child,
        );
        continue;
      }
      if (
        child.keyword === "revision" &&
        !/^\d{4}-\d{2}-\d{2}$/.test(child.argument)
      ) {
        report(
          "invalid-metadata",
          `Metadata revision '${child.argument}' is not a YYYY-MM-DD date`,
          root,
          child,
        );
      }
    }
  };
  // RFC 8528 §3.1: the mount-point extension statement may appear only as a
  // substatement of container and list statements, at most once per
  // container/list. Its argument is a YANG identifier (RFC 7950 §7.1.2). The
  // statement MUST NOT be used in YANG version 1 modules.
  const validateSchemaMount = (
    statement: YangStatement,
    root: YangModule,
  ): void => {
    const mountPoints = childrenOf(statement, "mount-point");
    if (mountPoints.length === 0) {
      return;
    }
    const yangVersion = childOf(root, "yang-version")?.argument;
    const isYangVersion1 = yangVersion === undefined || yangVersion === "1";
    if (!MOUNT_POINT_PARENTS.has(statement.keyword)) {
      reportMountPointParentViolations(mountPoints, statement, root, report);
      return;
    }
    if (mountPoints.length > 1) {
      reportDuplicateMountPoints(mountPoints, statement, root, report);
    }
    for (const mountPoint of mountPoints) {
      checkMountPointArgument(mountPoint, isYangVersion1, root, report);
    }
  };
  const validateCardinality = (root: YangModule): void => {
    const checkSingletonAndRequired = (
      statement: YangStatement,
      root: YangModule,
    ): void => {
      for (const keyword of singletonChildren[statement.keyword] ?? []) {
        const occurrences = childrenOf(statement, keyword);
        if (occurrences.length > 1) {
          for (const duplicate of occurrences.slice(1)) {
            report(
              "invalid-statement-cardinality",
              `Statement '${keyword}' may appear at most once under '${statement.keyword}'`,
              root,
              duplicate,
            );
          }
        }
      }
      for (const keyword of requiredChildren[statement.keyword] ?? []) {
        if (childrenOf(statement, keyword).length === 0) {
          report(
            "invalid-statement-cardinality",
            `Statement '${keyword}' is required under '${statement.keyword}'`,
            root,
            statement,
          );
        }
      }
    };

    const checkTypeStatement = (
      statement: YangStatement,
      owner: YangModule,
      root: YangModule,
    ): void => {
      if (statement.keyword !== "type") {
        return;
      }
      const typeName = statement.argument ?? "";
      const required = REQUIRED_SUBSTATEMENT_BY_TYPE[typeName];
      if (required && childrenOf(statement, required).length === 0) {
        report(
          "invalid-statement-cardinality",
          `Statement '${required}' is required for type '${typeName}'`,
          root,
          statement,
        );
      }
      // RFC 7950 section 9.2.1: a restriction is only legal for the built-in
      // type it derives from, resolved through the full typedef chain.
      const builtinType = resolveBuiltinQuietly(owner, statement);
      for (const child of statement.children) {
        checkRestrictionChild(
          child,
          statement,
          builtinType,
          typeName,
          root,
          report,
        );
      }
    };

    const visit = (statement: YangStatement, owner: YangModule): void => {
      checkSingletonAndRequired(statement, root);
      checkTypeStatement(statement, owner, root);
      if (statement.keyword === "metadata") {
        validateMetadata(statement, root);
      }
      validateSchemaMount(statement, root);
      statement.children.forEach((child) => {
        if (
          child.keyword === "metadata" &&
          !METADATA_PARENTS.has(statement.keyword)
        ) {
          report(
            "invalid-metadata",
            `Statement 'metadata' is not allowed under '${statement.keyword}'`,
            root,
            child,
          );
        }
        visit(child, owner);
      });
    };
    visit(root, root);
  };
  validateCardinality(root);
}
