/**
 * §3.3 — mount-point instance discovery (RFC 8528). Walks a loaded operational
 * document against the compiled schema and produces, for every mount-point
 * instance, its `module:label` key and its RESTCONF data path with list keys
 * (`YangPathSegment[]`). Discovery is structural only: it never fetches,
 * compiles or judges — the void/unavailable verdicts belong to the
 * preparation step (2.9.5).
 *
 * Descent stops at a mount-point element: everything below it is mounted data,
 * not parent-defined data (the jail strips it the same way), so parent-schema
 * mount points nested below one are not discovered here — they are found by
 * the jail recursion when the mounted schema is validated.
 */
import type {
  CompiledSchemaNode,
  CompiledYangSchema,
} from "../yang/compiler.js";
import { documentNamespacePrefixes } from "../yang/compiler.js";
import type { YangPathSegment, YangPathKey } from "./paths.js";

/** One discovered mount-point instance and its honest path (or why none can be built).
 * @public
 */
export interface DiscoveredMountInstance {
  /** `module:label` — the /schema-mounts entry key. */
  key: string;
  /** The compiled mount-point node (from the schema's `mountPoints` index). */
  mountPoint: CompiledSchemaNode;
  /**
   * RESTCONF data path with list keys; `undefined` when a key leaf is missing
   * — the path cannot be built honestly, so it is reported, never invented.
   */
  path?: readonly YangPathSegment[];
  /** Why the path is undefined (e.g. a missing key leaf). */
  reason?: string;
}

function elementChildrenOf(
  element: Element,
  schemaNode: CompiledSchemaNode,
): Element[] {
  return Array.from(element.childNodes).filter(
    (child): child is Element =>
      child !== null &&
      child.nodeType === 1 &&
      (child as Element).localName === schemaNode.name &&
      (child as Element).namespaceURI === schemaNode.namespace,
  );
}

/** Resolve a list's declared keys to qualified names (bare or `prefix:name`). */
function qualifiedKeys(
  schema: CompiledYangSchema,
  list: CompiledSchemaNode,
): { localName: string; namespace: string }[] | undefined {
  const prefixes = documentNamespacePrefixes(schema, list.declaredIn);
  const resolved = list.keys.map((key) => {
    const colon = key.indexOf(":");
    if (colon < 0) {
      return { localName: key, namespace: list.namespace };
    }
    const namespace = prefixes[key.slice(0, colon)];
    return namespace
      ? { localName: key.slice(colon + 1), namespace }
      : undefined;
  });
  return resolved.some((key) => key === undefined)
    ? undefined
    : (resolved as { localName: string; namespace: string }[]);
}

/** Read the declared key leaves of one list instance; the reason when any is missing. */
function readListKeys(
  schema: CompiledYangSchema,
  list: CompiledSchemaNode,
  element: Element,
):
  | { keys: YangPathKey[]; reason?: undefined }
  | { keys?: undefined; reason: string } {
  const qualified = qualifiedKeys(schema, list);
  if (!qualified) {
    return { reason: `list '${list.path}' declares unresolvable keys` };
  }
  const keys: YangPathKey[] = [];
  for (const key of qualified) {
    const leaf = Array.from(element.childNodes).find(
      (child): child is Element =>
        child !== null &&
        child.nodeType === 1 &&
        (child as Element).localName === key.localName &&
        (child as Element).namespaceURI === key.namespace,
    );
    if (!leaf) {
      return {
        reason: `list '${list.path}' is missing key leaf '${key.localName}'`,
      };
    }
    keys.push({ name: key.localName, value: leaf.textContent ?? "" });
  }
  return { keys };
}

/** Segment for one data node; `keys` is set for lists (absent otherwise). */
function segmentOf(
  schema: CompiledYangSchema,
  node: CompiledSchemaNode,
  element: Element,
): { segment?: YangPathSegment; reason?: string } {
  const segment: YangPathSegment = { name: node.name, module: node.module };
  if (node.kind !== "list") {
    return { segment };
  }
  const { keys, reason } = readListKeys(schema, node, element);
  if (!keys) {
    return { reason };
  }
  segment.keys = keys;
  return { segment };
}

/**
 * Walk the document in parallel with the schema and collect every mount-point
 * instance. The document element may BE the root (single-root datastores) or a
 * transport wrapper carrying root-shaped children — the wrapper is excluded
 * from the path either way. Choice/case nodes carry no XML element: their
 * members are matched directly, exactly like the jail's subtree stripper.
 *
 * `segments` is `undefined` once an ancestor's keys could not be read: every
 * descendant is still discovered, but its path stays undefined with the
 * ancestor's reason — never a guessed one.
 * @param schema - The compiled schema whose mount points are walked.
 * @param document - The XML `Document` to discover instances in.
 * @returns The discovered mount-point instances (segments may be `undefined` with a reason).
 *
 * @public
 */
export function discoverMountPointInstances(
  schema: CompiledYangSchema,
  document: Document,
): DiscoveredMountInstance[] {
  const found: DiscoveredMountInstance[] = [];

  const pushMountPoint = (
    node: CompiledSchemaNode,
    element: Element,
    segments: readonly YangPathSegment[] | undefined,
    poisonReason?: string,
  ): boolean => {
    const label = node.mountPoint!.argument?.trim() ?? node.name;
    if (segments === undefined) {
      found.push({
        key: `${node.module}:${label}`,
        mountPoint: node,
        reason: poisonReason ?? `list '${node.path}' has no readable keys`,
      });
      return true;
    }
    const { segment, reason } = segmentOf(schema, node, element);
    if (!segment) {
      found.push({
        key: `${node.module}:${label}`,
        mountPoint: node,
        reason: reason ?? `list '${node.path}' has no readable keys`,
      });
      return true;
    }
    found.push({
      key: `${node.module}:${label}`,
      mountPoint: node,
      path: [...segments, segment],
    });
    return true;
  };
  const nextSegmentsFor = (
    node: CompiledSchemaNode,
    element: Element,
    segments: readonly YangPathSegment[] | undefined,
    poisonReason?: string,
  ): {
    next: readonly YangPathSegment[] | undefined;
    nextPoison: string | undefined;
  } => {
    if (segments === undefined) {
      return { next: undefined, nextPoison: poisonReason };
    }
    const { segment, reason } = segmentOf(schema, node, element);
    if (!segment) {
      return {
        next: undefined,
        nextPoison: reason ?? `list '${node.path}' has no readable keys`,
      };
    }
    return { next: [...segments, segment], nextPoison: poisonReason };
  };
  const visitChoiceMembers = (
    child: CompiledSchemaNode,
    element: Element,
    next: readonly YangPathSegment[] | undefined,
    nextPoison: string | undefined,
  ): void => {
    for (const member of child.children) {
      if (member.kind === "case") {
        for (const caseMember of member.children) {
          for (const entry of elementChildrenOf(element, caseMember)) {
            visit(caseMember, entry, next, nextPoison);
          }
        }
      } else {
        for (const entry of elementChildrenOf(element, member)) {
          visit(member, entry, next, nextPoison);
        }
      }
    }
  };
  const visit = (
    node: CompiledSchemaNode,
    element: Element,
    segments: readonly YangPathSegment[] | undefined,
    poisonReason?: string,
  ): void => {
    if (node.mountPoint) {
      // mounted data below is not parent-defined — stop here
      pushMountPoint(node, element, segments, poisonReason);
      return;
    }
    if (node.kind !== "container" && node.kind !== "list") {
      return;
    } // leaves carry no children
    const { next, nextPoison } = nextSegmentsFor(
      node,
      element,
      segments,
      poisonReason,
    );
    for (const child of node.children) {
      if (child.kind === "choice" || child.kind === "case") {
        visitChoiceMembers(child, element, next, nextPoison);
        continue;
      }
      for (const entry of elementChildrenOf(element, child)) {
        visit(child, entry, next, nextPoison);
      }
    }
  };

  for (const root of schema.roots) {
    if (root.kind === "choice" || root.kind === "case") {
      continue;
    }
    const rootElement = document.documentElement;
    if (!rootElement) {
      continue;
    }
    const sameAsRoot =
      rootElement.localName === root.name &&
      rootElement.namespaceURI === root.namespace;
    if (sameAsRoot) {
      visit(root, rootElement, []);
    } else {
      for (const entry of elementChildrenOf(rootElement, root)) {
        visit(root, entry, []);
      }
    }
  }
  return found;
}
