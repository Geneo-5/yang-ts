/**
 * Final-result jail — the cancellation / verdict assembly extracted from
 * `validateDataTree` (ROADMAP Stage 10: one extraction per change). A partial
 * tree walk says nothing about the whole instance, so cancellation replaces
 * the verdict with an `indeterminate` status and a `cancelled` issue.
 */
import type {
  InstanceValidationResult,
  ValidationIssue,
} from "./validate-instance.js";

export interface FinalResultDeps {
  issues: ValidationIssue[];
  pendingIssues: ValidationIssue[];
  isCancelled: () => boolean;
  isIndeterminate: () => boolean;
}

export function createFinalResult(
  deps: FinalResultDeps,
): () => InstanceValidationResult {
  const { issues, pendingIssues, isCancelled, isIndeterminate } = deps;
  return (): InstanceValidationResult => {
    if (isCancelled()) {
      return {
        status: "indeterminate",
        issues: [
          ...issues,
          ...pendingIssues,
          {
            code: "cancelled",
            path: "/",
            message: "Validation was cancelled before completion.",
          },
        ],
      };
    }
    return {
      status: issues.length
        ? "invalid"
        : isIndeterminate()
          ? "indeterminate"
          : "valid",
      issues: [...issues, ...pendingIssues],
    };
  };
}
