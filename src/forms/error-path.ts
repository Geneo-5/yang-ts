/**
 * 10.1.5 — map an RFC 8040 §7 `error-path` (an instance-identifier) back to
 * the form field it targets, plus the list entries descended. Anything that
 * cannot be resolved returns `undefined` — never a guessed verdict.
 */
import type { FormModel } from "./form-model.js";
import type { YangPathKey } from "../restconf/paths.js";

/** One list descended while mapping a server error onto a form field.
 * @public
 */
export interface RestconfErrorListEntry {
  /** Module of the list entry's data node. */
  module: string;
  /** Name of the list entry's data node. */
  name: string;
  /** Key values reported by the server for this entry. */
  keys: readonly YangPathKey[];
}

/** Server error mapped onto a bare form-model field path.
 * @public
 */
export interface RestconfErrorFieldTarget {
  /** Bare form-model path of the targeted field (e.g. "/catalog/artist[*]/bio"). */
  fieldPath: string;
  /** One entry per list descended, in order, with the key predicates the server reported. */
  listEntries: readonly RestconfErrorListEntry[];
}

interface ParsedSegment {
  name: string;
  /** Key predicates (`key='value'`); the leaf-list instance predicate (`[.='…']`) is ignored. */
  predicates: readonly { key: string; value: string }[];
}

const LOCAL = /^(?:[A-Za-z_][A-Za-z0-9_-]*:)?([A-Za-z_][A-Za-z0-9_-]*)$/;

function parseInstanceIdentifier(
  errorPath: string,
): ParsedSegment[] | undefined {
  const text = errorPath.trim();
  if (!text.startsWith("/")) {
    return undefined;
  }
  const parts = text.split("/").filter((part) => part !== "");
  // RFC 8040 §7's XML example wraps the path in /<prefix>:restconf/<prefix>:data — strip it by local name.
  if (parts.length >= 2) {
    const local = (part: string) =>
      part.includes(":") ? part.slice(part.indexOf(":") + 1) : part;
    if (local(parts[0]!) === "restconf" && local(parts[1]!) === "data") {
      parts.splice(0, 2);
    }
  }
  if (parts.length === 0) {
    return undefined;
  }
  const segments: ParsedSegment[] = [];
  for (const part of parts) {
    const namePart = part.replace(/\[[^\]]*\]/g, "");
    const match = LOCAL.exec(namePart);
    if (!match) {
      return undefined;
    }
    const predicates: { key: string; value: string }[] = [];
    for (const predicate of part.matchAll(/\[([^\]=']+)='((?:[^']|'')*)'\]/g)) {
      const key = predicate[1]!.trim();
      if (key === ".") {
        continue;
      } // leaf-list instance predicate — ignored
      predicates.push({ key, value: predicate[2]!.replace(/''/g, "'") });
    }
    segments.push({ name: match[1]!, predicates });
  }
  return segments;
}

/**
 * Resolve an RFC 8040 §7 `error-path` to the form field it targets. Returns
 * the bare `FormField.path` and one `listEntries` entry per list descended
 * (key predicates as reported by the server, values kept as strings), or
 * `undefined` when the path cannot be parsed, ends at a non-field node, or
 * matches no form field. Choice/case segments are transparent, exactly as in
 * the form model's bare paths.
 * @param model - The form model whose fields are matched against the error path.
 * @param errorPath - The RFC 8040 §7 `error-path` to resolve.
 * @returns The target field path plus list-entry predicates, or `undefined` when unresolvable.
 *
 * @public
 */
export function restconfErrorToFieldPath(
  model: FormModel,
  errorPath: string,
): RestconfErrorFieldTarget | undefined {
  const segments = parseInstanceIdentifier(errorPath);
  if (!segments) {
    return undefined;
  }
  const bare = segments.map((segment) => segment.name);
  for (const field of model.fields) {
    const rawParts = field.path.split("/").filter(Boolean);
    const fieldParts = rawParts.map((part) => part.replace(/\[[^\]]*\]/g, ""));
    if (fieldParts.length !== bare.length) {
      continue;
    }
    if (!fieldParts.every((part, index) => part === bare[index])) {
      continue;
    }
    const listEntries: RestconfErrorListEntry[] = [];
    for (let index = 0; index < rawParts.length; index++) {
      if (!rawParts[index]!.includes("[*]")) {
        continue;
      }
      listEntries.push({
        module: model.module,
        name: bare[index]!,
        keys: segments[index]!.predicates.map((predicate) => ({
          name: predicate.key,
          value: predicate.value,
        })),
      });
    }
    return { fieldPath: field.path, listEntries };
  }
  return undefined;
}
