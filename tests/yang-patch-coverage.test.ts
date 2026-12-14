import { describe, expect, it } from "vitest";
import {
  createRestconfYangPatchRequest,
  readYangPatchStatus,
  type YangPatchOperation,
  type YangPatchWhere,
} from "../src/restconf/yang-patch.js";

const OPTIONS = { patchId: "p1" };

describe("createRestconfYangPatchRequest — validation arms", () => {
  it("throws when target is blank", () => {
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e1", operation: "delete", target: "" }],
        OPTIONS,
      ),
    ).toThrow(/target is required/);
  });

  it("renders a delete edit without a value key", () => {
    const req = createRestconfYangPatchRequest(
      [{ editId: "e1", operation: "delete", target: "/a" }],
      OPTIONS,
    );
    const wrapper = req.body["ietf-yang-patch:yang-patch"] as {
      edit: Array<Record<string, unknown>>;
    };
    expect(wrapper.edit[0]).not.toHaveProperty("value");
  });

  it("throws on an unknown operation", () => {
    expect(() =>
      createRestconfYangPatchRequest(
        [
          {
            editId: "e1",
            operation: "bogus" as YangPatchOperation,
            target: "/a",
          },
        ],
        OPTIONS,
      ),
    ).toThrow(/not one of/);
  });

  it("throws when point is not an absolute path", () => {
    expect(() =>
      createRestconfYangPatchRequest(
        [
          {
            editId: "e1",
            operation: "insert",
            target: "/a",
            point: "relative",
            where: "before",
          },
        ],
        OPTIONS,
      ),
    ).toThrow(/point/);
  });

  it("throws on an unknown where", () => {
    expect(() =>
      createRestconfYangPatchRequest(
        [
          {
            editId: "e1",
            operation: "insert",
            target: "/a",
            where: "sideways" as YangPatchWhere,
          },
        ],
        OPTIONS,
      ),
    ).toThrow(/where/);
  });

  it("throws on an empty edits list", () => {
    expect(() => createRestconfYangPatchRequest([], OPTIONS)).toThrow(
      /at least one edit/,
    );
  });
});

describe("readYangPatchStatus — textOf / errorOf arms", () => {
  const wrap = (inner: Record<string, unknown>) => ({
    "ietf-yang-patch:yang-patch-status": inner,
  });

  it("takes the first element of an array error-type", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: false,
        "global-errors": { error: [{ "error-type": ["a", "b"] }] },
        "edit-status": { edit: [] },
      }),
    );
    expect(status?.globalErrors[0]?.errorType).toBe("a");
  });

  it("stringifies a numeric error-type", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: false,
        "global-errors": { error: [{ "error-type": 42 }] },
        "edit-status": { edit: [] },
      }),
    );
    expect(status?.globalErrors[0]?.errorType).toBe("42");
  });

  it("stringifies a boolean error-tag", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: false,
        "global-errors": { error: [{ "error-tag": true }] },
        "edit-status": { edit: [] },
      }),
    );
    expect(status?.globalErrors[0]?.errorTag).toBe("true");
  });

  it("skips non-object global error entries", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: false,
        "global-errors": {
          error: ["garbage", { "error-type": "t" }],
        },
        "edit-status": { edit: [] },
      }),
    );
    expect(status?.globalErrors).toHaveLength(1);
    expect(status?.globalErrors[0]?.errorType).toBe("t");
  });

  it("omits tag / path / message when absent", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: false,
        "global-errors": { error: [{ "error-type": "t" }] },
        "edit-status": { edit: [] },
      }),
    );
    const err = status?.globalErrors[0];
    expect(err).toBeDefined();
    expect(err).not.toHaveProperty("errorTag");
    expect(err).not.toHaveProperty("errorPath");
    expect(err).not.toHaveProperty("errorMessage");
  });

  it("treats a non-array errors field as empty", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: true,
        "edit-status": {
          edit: [{ "edit-id": "e1", ok: true, errors: "garbage" }],
        },
      }),
    );
    expect(status?.edits[0]?.errors).toEqual([]);
  });

  it("skips edit-status entries without edit-id", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: true,
        "edit-status": {
          edit: [{ ok: true }, { "edit-id": "e1", ok: true }],
        },
      }),
    );
    expect(status?.edits).toHaveLength(1);
    expect(status?.edits[0]?.editId).toBe("e1");
  });

  it("treats a non-array edit field as empty", () => {
    const status = readYangPatchStatus(
      wrap({
        "patch-id": "p",
        ok: true,
        "edit-status": { edit: "garbage" },
      }),
    );
    expect(status?.edits).toEqual([]);
  });
});

describe("remaining arms", () => {
  it("throws on a duplicated edit-id", () => {
    expect(() =>
      createRestconfYangPatchRequest(
        [
          { editId: "e1", operation: "delete", target: "/a" },
          { editId: "e1", operation: "delete", target: "/b" },
        ],
        { patchId: "p" },
      ),
    ).toThrow(/duplicated/);
  });

  it("throws on a non-string comment", () => {
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e1", operation: "delete", target: "/a" }],
        { patchId: "p", comment: 42 as unknown as string },
      ),
    ).toThrow(/comment must be a string/);
  });

  it("omits an object-valued error-type", () => {
    const status = readYangPatchStatus({
      "ietf-yang-patch:yang-patch-status": {
        "patch-id": "p",
        ok: false,
        "global-errors": { error: [{ "error-type": { foo: 1 } }] },
        "edit-status": { edit: [] },
      },
    });
    expect(status?.globalErrors[0]).not.toHaveProperty("errorType");
  });

  it("treats a non-array error list as empty", () => {
    const status = readYangPatchStatus({
      "ietf-yang-patch:yang-patch-status": {
        "patch-id": "p",
        ok: true,
        "edit-status": {
          edit: [{ "edit-id": "e1", ok: true, errors: { error: "garbage" } }],
        },
      },
    });
    expect(status?.edits[0]?.errors).toEqual([]);
  });

  it("skips malformed edit-status entries", () => {
    const status = readYangPatchStatus({
      "ietf-yang-patch:yang-patch-status": {
        "patch-id": "p",
        ok: true,
        "edit-status": { edit: [null, "garbage", []] },
      },
    });
    expect(status?.edits).toEqual([]);
  });
});

describe("final arm", () => {
  it("throws on an empty edit-id", () => {
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "", operation: "delete", target: "/a" }],
        { patchId: "p" },
      ),
    ).toThrow(/non-empty edit-id/);
  });
});
