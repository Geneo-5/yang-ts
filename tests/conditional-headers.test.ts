/**
 * 10.1.6 — conditionalHeaders turns a GET's ETag/Last-Modified into
 * If-Match/If-Unmodified-Since; the mock server answers stale edits with
 * typed 412/409 errors through the client.
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  conditionalHeaders,
  createRestconfClient,
  createRestconfGetRequest,
  createRestconfUpdateRequest,
  createRestconfAddRequest,
} from "../src/index.js";

const running: Array<{ close(): Promise<void> }> = [];
afterEach(async () => {
  await Promise.all(running.splice(0).map((server) => server.close()));
});

describe("conditionalHeaders (10.1.6)", () => {
  it("maps ETag and Last-Modified to conditional edit headers", () => {
    const response = (headers: Record<string, string>) => ({
      status: 200,
      headers: { get: (name: string) => headers[name.toLowerCase()] ?? null },
      json: async () => undefined,
    });
    expect(conditionalHeaders(response({ etag: '"7"' }))).toEqual({
      "If-Match": '"7"',
    });
    expect(
      conditionalHeaders(
        response({ "last-modified": "Wed, 06 Dec 2026 15:00:00 GMT" }),
      ),
    ).toEqual({ "If-Unmodified-Since": "Wed, 06 Dec 2026 15:00:00 GMT" });
    expect(
      conditionalHeaders(
        response({
          etag: '"7"',
          "last-modified": "Wed, 06 Dec 2026 15:00:00 GMT",
        }),
      ),
    ).toEqual({
      "If-Match": '"7"',
      "If-Unmodified-Since": "Wed, 06 Dec 2026 15:00:00 GMT",
    });
    expect(conditionalHeaders(response({}))).toEqual({});
  });

  it("sends conditional edits that pass, and surfaces stale edits as typed 412/409 errors", async () => {
    const { createMockRestconfServer } =
      await import("../examples/next-static/mock-restconf.mjs");
    const mock = createMockRestconfServer({
      data: {
        "probe:system": { hostname: "router-1", enabled: true },
        "probe:system/ntp": { server: "192.0.2.1" },
      },
    });
    const base = await mock.listen();
    running.push(mock);
    const client = createRestconfClient({ baseUrl: base });
    const path = [{ module: "probe", name: "system" }];

    const read = await client.send(createRestconfGetRequest(path));
    const conditional = conditionalHeaders(read);
    expect(conditional["If-Match"]).toBeDefined();
    expect(conditional["If-Unmodified-Since"]).toBeDefined();

    const merged = await client.send(
      createRestconfUpdateRequest(path, {
        module: "probe",
        name: "system",
        data: { enabled: false },
      }),
      { headers: conditional },
    );
    expect(merged.status).toBe(200);

    // stale: the read happened before the merge, so its conditional headers no longer hold
    await expect(
      client.send(
        createRestconfUpdateRequest(path, {
          module: "probe",
          name: "system",
          data: { enabled: true },
        }),
        { headers: conditional },
      ),
    ).rejects.toMatchObject({ name: "RestconfRequestError", status: 412 });

    // 409: POSTing an existing resource surfaces data-exists as a typed error
    await expect(
      client.send(
        createRestconfAddRequest([{ module: "probe", name: "system" }], {
          module: "probe",
          name: "ntp",
          data: { server: "10.0.0.1" },
        }),
      ),
    ).rejects.toMatchObject({
      name: "RestconfRequestError",
      status: 409,
      errorTag: "data-exists",
    });
  });
});
