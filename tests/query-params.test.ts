/**
 * 10.1.3 — typed and validated query parameters (RFC 8040 §4.8). A typo or a
 * parameter on the wrong method is refused client-side, never sent.
 */
import { describe, expect, it } from "vitest";
import {
  buildRestconfFields,
  createRestconfAddRequest,
  createRestconfDeleteRequest,
  createRestconfGetRequest,
  createRestconfSetRequest,
  createRestconfUpdateRequest,
  createRestconfRpcRequest,
  createFormModel,
  parseYang,
} from "../src/index.js";

const PATH = [{ module: "m", name: "top" }] as const;

describe("typed query parameters (RFC 8040 §4.8)", () => {
  it("renders validated GET parameters and refuses wrong-method parameters", () => {
    const request = createRestconfGetRequest(PATH, "/restconf", {
      content: "config",
      depth: 3,
      "with-defaults": "report-all",
      fields: "genre;admin(label;catalogue-number)",
    });
    expect(request.path).toBe(
      "/restconf/data/m:top?content=config&depth=3&with-defaults=report-all&fields=genre%3Badmin(label%3Bcatalogue-number)",
    );
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { insert: "first" }),
    ).toThrow(/insert/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { point: "/m:top" }),
    ).toThrow(/point/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { filter: "/m:top" }),
    ).not.toThrow();
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", {
        "start-time": "2026-12-06T10:00:00Z",
      }),
    ).not.toThrow();
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", {
        "stop-time": "not-a-date",
      }),
    ).toThrow(/stop-time/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { depth: 0 }),
    ).toThrow(/depth/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { depth: 65536 }),
    ).toThrow(/depth/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { depth: "lots" as never }),
    ).toThrow(/depth/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", {
        content: "everything" as never,
      }),
    ).toThrow(/content/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", {
        "with-defaults": "sometimes" as never,
      }),
    ).toThrow(/with-defaults/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", {
        fields: "admin(label;;year)",
      }),
    ).toThrow(/fields/);
    expect(() =>
      createRestconfGetRequest(PATH, "/restconf", { typo: "x" } as never),
    ).toThrow(/typo/);
  });

  it("accepts depth 'unbounded' and vendor x-* parameters", () => {
    const request = createRestconfGetRequest(PATH, "/restconf", {
      depth: "unbounded",
      "x-vendor": "yes",
    });
    expect(request.path).toBe(
      "/restconf/data/m:top?depth=unbounded&x-vendor=yes",
    );
  });

  it("accepts insert/point on POST and PUT, coupled per §4.8.5/4.8.6", () => {
    const resource = { module: "m", name: "item", data: { v: 1 } };
    const added = createRestconfAddRequest(PATH, resource, "/restconf", {
      insert: "first",
    });
    expect(added.path).toBe("/restconf/data/m:top?insert=first");
    const pointed = createRestconfSetRequest(PATH, resource, "/restconf", {
      insert: "before",
      point: "/m:top/m:item=a",
    });
    expect(pointed.path).toBe(
      "/restconf/data/m:top?insert=before&point=%2Fm%3Atop%2Fm%3Aitem%3Da",
    );
    expect(() =>
      createRestconfAddRequest(PATH, resource, "/restconf", {
        insert: "before",
      }),
    ).toThrow(/point/);
    expect(() =>
      createRestconfAddRequest(PATH, resource, "/restconf", {
        insert: "last",
        point: "/m:top",
      }),
    ).toThrow(/point/);
    expect(() =>
      createRestconfAddRequest(PATH, resource, "/restconf", {
        insert: "sometimes" as never,
      }),
    ).toThrow(/insert/);
    expect(() =>
      createRestconfAddRequest(PATH, resource, "/restconf", {
        content: "config",
      }),
    ).toThrow(/content/);
  });

  it("refuses every §4.8 parameter on PATCH and DELETE", () => {
    const resource = { module: "m", name: "item", data: { v: 1 } };
    expect(() =>
      createRestconfUpdateRequest(PATH, resource, "/restconf", {
        content: "config",
      }),
    ).toThrow(/content/);
    expect(() =>
      createRestconfUpdateRequest(PATH, resource, "/restconf", {
        insert: "first",
      }),
    ).toThrow(/insert/);
    expect(() =>
      createRestconfDeleteRequest(PATH, "/restconf", { depth: 2 }),
    ).toThrow(/depth/);
    expect(() =>
      createRestconfDeleteRequest(PATH, "/restconf", {
        "with-defaults": "trim",
      }),
    ).toThrow(/with-defaults/);
  });

  it("refuses §4.8 parameters on RPC and action POSTs", async () => {
    const module =
      parseYang(`module ops { yang-version 1.1; namespace "urn:ops"; prefix o;
      rpc ping { output { leaf ok { type boolean; } } } }`);
    const ping = createFormModel(module).operations[0]!;
    expect(() =>
      createRestconfRpcRequest(ping, undefined, "/restconf", {
        content: "config",
      }),
    ).toThrow(/content/);
    expect(() =>
      createRestconfRpcRequest(ping, undefined, "/restconf", {
        insert: "first",
      }),
    ).toThrow(/insert/);
    expect(() =>
      createRestconfRpcRequest(ping, undefined, "/restconf", {
        filter: "/o:ping",
      }),
    ).toThrow(/filter/);
  });

  it("builds a fields expression from a path list", () => {
    expect(buildRestconfFields(["genre", "year"])).toBe("genre;year");
    expect(buildRestconfFields(["admin(label;catalogue-number)"])).toBe(
      "admin(label;catalogue-number)",
    );
    expect(buildRestconfFields(["admin/label", "admin/catalogue-number"])).toBe(
      "admin/label;admin/catalogue-number",
    );
    expect(() => buildRestconfFields([])).toThrow(/at least one/);
    expect(() => buildRestconfFields(["admin(label;;year)"])).toThrow(/fields/);
    expect(() => buildRestconfFields(["not a path!"])).toThrow(/fields/);
  });
});
