/**
 * Mount-point index jail — extracted from `compileYangModules` (ROADMAP
 * Stage 10: one extraction per change). RFC 8528 §3.3: the index keys compiled
 * mount-point nodes by `module:label`, with the module where a grouping is
 * USED binding the label. Pure — no dependencies beyond the node type.
 */
import type { CompiledSchemaNode } from "./compiler.js";

export interface MountPointIndex {
  readonly mountPoints: Record<string, CompiledSchemaNode[]>;
  walkMountPoints: (nodes: readonly CompiledSchemaNode[]) => void;
}

export function createMountPointIndex(): MountPointIndex {
  const mountPoints: Record<string, CompiledSchemaNode[]> = {};
  const addMountPoint = (node: CompiledSchemaNode): void => {
    if (!node.mountPoint) {
      return;
    }
    const label = node.mountPoint.argument?.trim();
    if (!label) {
      return;
    }
    const key = `${node.module}:${label}`;
    (mountPoints[key] ??= []).push(node);
  };
  const walkMountPoints = (nodes: readonly CompiledSchemaNode[]): void => {
    for (const node of nodes) {
      addMountPoint(node);
      walkMountPoints(node.children);
    }
  };
  return { mountPoints, walkMountPoints };
}
