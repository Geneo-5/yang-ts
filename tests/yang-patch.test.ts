/**
 * 10.1.7 — YANG Patch (RFC 8072): createRestconfYangPatchRequest builds a
 * PATCH with application/yang-patch+json; readYangPatchStatus reads the
 * yang-patch-status reply. Plain PATCH stays the default.
 */
import { describe, expect, it } from "vitest";
import {
  createRestconfYangPatchRequest,
  readYangPatchStatus,
} from "../src/index.js";

describe("createRestconfYangPatchRequest (RFC 8072 §2)", () => {
  it("builds a datastore patch with absolute targets and renders the RFC wire shape", () => {
    const request = createRestconfYangPatchRequest(
      [
        {
          editId: "edit1",
          operation: "create",
          target: "/foo:X",
          value: { "foo:X": 42 },
        },
        {
          editId: "edit2",
          operation: "merge",
          target: "/bar:Y",
          value: { "bar:Y": { A: "test1", B: 99 } },
        },
      ],
      { patchId: "datastore-patch-1", comment: "Edit 2 top-level nodes" },
    );
    expect(request.method).toBe("PATCH");
    expect(request.path).toBe("/restconf/data");
    expect(request.headers["Content-Type"]).toBe("application/yang-patch+json");
    expect(request.headers.Accept).toBe("application/yang-patch-status+json");
    expect(request.body).toEqual({
      "ietf-yang-patch:yang-patch": {
        "patch-id": "datastore-patch-1",
        comment: "Edit 2 top-level nodes",
        edit: [
          {
            "edit-id": "edit1",
            operation: "create",
            target: "/foo:X",
            value: { "foo:X": 42 },
          },
          {
            "edit-id": "edit2",
            operation: "merge",
            target: "/bar:Y",
            value: { "bar:Y": { A: "test1", B: 99 } },
          },
        ],
      },
    });
  });

  it("builds a configuration-resource patch with child-relative targets", () => {
    const request = createRestconfYangPatchRequest(
      [
        {
          editId: "edit1",
          operation: "insert",
          target: "/song=6",
          point: "/song=5",
          where: "after",
          value: { song: [{ index: 6 }] },
        },
      ],
      {
        patchId: "insert-song-patch",
        targetPath: [
          {
            module: "jb",
            name: "playlist",
            keys: [{ name: "name", value: "Foo-One" }],
          },
        ],
      },
    );
    expect(request.path).toBe("/restconf/data/jb:playlist=Foo-One");
    const wrapper = request.body["ietf-yang-patch:yang-patch"] as {
      edit: Array<Record<string, unknown>>;
    };
    expect(wrapper.edit[0]).toEqual({
      "edit-id": "edit1",
      operation: "insert",
      target: "/song=6",
      point: "/song=5",
      where: "after",
      value: { song: [{ index: 6 }] },
    });
  });

  it("refuses inconsistent edits client-side", () => {
    expect(() => createRestconfYangPatchRequest([], { patchId: "p" })).toThrow(
      /at least one/,
    );
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e", operation: "create", target: "/foo:X", value: {} }],
        { patchId: "" },
      ),
    ).toThrow(/patchId/);
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e", operation: "create", target: "/foo:X" }],
        { patchId: "p" },
      ),
    ).toThrow(/value/);
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e", operation: "delete", target: "/foo:X", value: {} }],
        { patchId: "p" },
      ),
    ).toThrow(/value/);
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e", operation: "move", target: "/song=1", where: "after" }],
        { patchId: "p" },
      ),
    ).toThrow(/point/);
    expect(() =>
      createRestconfYangPatchRequest(
        [
          {
            editId: "e",
            operation: "merge",
            target: "/foo:X",
            point: "/foo:Y",
            value: {},
          },
        ],
        { patchId: "p" },
      ),
    ).toThrow(/point/);
    expect(() =>
      createRestconfYangPatchRequest(
        [
          {
            editId: "e",
            operation: "merge",
            target: "/foo:X",
            where: "last",
            value: {},
          },
        ],
        { patchId: "p" },
      ),
    ).toThrow(/where/);
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e", operation: "create", target: "/", value: {} }],
        { patchId: "p" },
      ),
    ).toThrow(/target/);
    expect(() =>
      createRestconfYangPatchRequest(
        [{ editId: "e", operation: "create", target: "foo:X", value: {} }],
        { patchId: "p" },
      ),
    ).toThrow(/target/);
    expect(() =>
      createRestconfYangPatchRequest(
        [
          { editId: "dup", operation: "create", target: "/foo:X", value: {} },
          { editId: "dup", operation: "delete", target: "/foo:Y" },
        ],
        { patchId: "p" },
      ),
    ).toThrow(/edit-id/);
    expect(() =>
      createRestconfYangPatchRequest(
        [
          {
            editId: "e",
            operation: "teleport" as never,
            target: "/foo:X",
            value: {},
          },
        ],
        { patchId: "p" },
      ),
    ).toThrow(/operation/);
  });
});

describe("readYangPatchStatus (RFC 8072 §2.3)", () => {
  it("reads a success status", () => {
    const status = readYangPatchStatus({
      "ietf-yang-patch:yang-patch-status": { "patch-id": "p1", ok: [null] },
    });
    expect(status).toEqual({
      patchId: "p1",
      ok: true,
      globalErrors: [],
      edits: [],
    });
  });

  it("reads per-edit errors with the RFC wire shape", () => {
    const status = readYangPatchStatus({
      "ietf-yang-patch:yang-patch-status": {
        "patch-id": "p2",
        "edit-status": {
          edit: [
            {
              "edit-id": "edit1",
              errors: {
                error: [
                  {
                    "error-type": "application",
                    "error-tag": "data-exists",
                    "error-path": "/jb:song[name='Rope']",
                    "error-message": "Data already exists",
                  },
                ],
              },
            },
            { "edit-id": "edit2", ok: [null] },
          ],
        },
      },
    });
    expect(status?.ok).toBe(false);
    expect(status?.edits).toEqual([
      {
        editId: "edit1",
        ok: false,
        errors: [
          {
            errorType: "application",
            errorTag: "data-exists",
            errorPath: "/jb:song[name='Rope']",
            errorMessage: "Data already exists",
          },
        ],
      },
      { editId: "edit2", ok: true, errors: [] },
    ]);
  });

  it("reads global errors and returns undefined without the wrapper", () => {
    const status = readYangPatchStatus({
      "ietf-yang-patch:yang-patch-status": {
        "patch-id": "p3",
        "global-errors": {
          error: [
            {
              "error-type": "protocol",
              "error-tag": "malformed-message",
              "error-message": "bad patch",
            },
          ],
        },
      },
    });
    expect(status?.ok).toBe(false);
    expect(status?.globalErrors).toEqual([
      {
        errorType: "protocol",
        errorTag: "malformed-message",
        errorPath: undefined,
        errorMessage: "bad patch",
      },
    ]);
    expect(readYangPatchStatus({ "ietf-restconf:errors": {} })).toBeUndefined();
    expect(readYangPatchStatus(undefined)).toBeUndefined();
  });
});
