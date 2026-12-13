/**
 * Mount-point walk jail — `walkChoiceMembers` / `walkMountPoints` /
 * `mountEntryEntries` / `detectUnmatchedMountData` extracted from
 * `validateDataTree` (ROADMAP Stage 10: one extraction per change). RFC 8528
 * §3.3: data under a mount point that the parent schema does not define is
 * invisible to the accessible tree, so it is detected on the original instance
 * document instead — the walk mirrors the schema tree, so nested mount points
 * are covered. Every dependency arrives through `MountWalkDeps`.
 */
import { isElement } from "./schema-mount.js";
import { elementsOf } from "./tree-walk.js";
import type { CompiledSchemaNode } from "../yang/compiler.js";

export interface MountWalkDeps {
  roots: readonly CompiledSchemaNode[];
  instance: Document;
  unmatchedMountPointChildren: (
    element: Element,
    schemaNode: CompiledSchemaNode,
  ) => Element[];
  reportUnmatchedMountPointData: (
    schemaNode: CompiledSchemaNode,
    element: Element,
  ) => void;
  isCancelled: () => boolean;
}

export interface MountWalk {
  detectUnmatchedMountData: () => void;
}

export function createMountWalk(deps: MountWalkDeps): MountWalk {
  const {
    roots,
    instance,
    unmatchedMountPointChildren,
    reportUnmatchedMountPointData,
    isCancelled,
  } = deps;

  const walkChoiceMembers = (
    element: Element,
    child: CompiledSchemaNode,
  ): void => {
    for (const member of child.children) {
      if (member.kind === "case") {
        for (const caseMember of member.children) {
          for (const entry of elementsOf(element, caseMember)) {
            walkMountPoints(caseMember, entry);
          }
        }
      } else {
        for (const entry of elementsOf(element, member)) {
          walkMountPoints(member, entry);
        }
      }
    }
  };

  const walkMountPoints = (
    schemaNode: CompiledSchemaNode,
    element: Element,
  ): void => {
    if (schemaNode.mountPoint) {
      const unmatched = unmatchedMountPointChildren(element, schemaNode);
      if (unmatched.length) {
        reportUnmatchedMountPointData(schemaNode, element);
      }
    }
    for (const child of schemaNode.children) {
      if (child.kind === "choice" || child.kind === "case") {
        walkChoiceMembers(element, child);
        continue;
      }
      for (const entry of elementsOf(element, child)) {
        walkMountPoints(child, entry);
      }
    }
  };

  const mountEntryEntries = (
    top: Element,
    root: CompiledSchemaNode,
  ): Element[] =>
    top.localName === root.name && top.namespaceURI === root.namespace
      ? [top]
      : Array.from(top.childNodes).filter(
          (child): child is Element =>
            isElement(child) &&
            child.localName === root.name &&
            child.namespaceURI === root.namespace,
        );

  const detectUnmatchedMountData = (): void => {
    if (isCancelled()) {
      return;
    }
    const top = instance.documentElement;
    if (!top) {
      return;
    }
    for (const root of roots) {
      for (const entry of mountEntryEntries(top, root)) {
        walkMountPoints(root, entry);
      }
    }
  };

  return { detectUnmatchedMountData };
}
