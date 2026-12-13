/**
 * 10.3.4.5 — modify-subscription / delete-subscription helpers and the
 * subscription state-change notifications surfaced by createRestconfSubscription.
 */
import { describe, expect, it } from "vitest";
import {
  modifyRestconfSubscription,
  deleteRestconfSubscription,
  createRestconfSubscription,
  RestconfRequestError,
} from "../src/index.js";
import type {
  RestconfClient,
  RestconfExecutableRequest,
} from "../src/index.js";

interface Sent {
  path: string;
  body: unknown;
}

function stubClient(
  opts: { error?: unknown; sent?: Sent[] } = {},
): RestconfClient {
  return {
    send: async (request: RestconfExecutableRequest) => {
      opts.sent?.push({ path: request.path, body: request.body });
      if (opts.error) {
        throw opts.error;
      }
      return {
        status: 200,
        headers: { get: () => null },
        json: async () => ({}),
      };
    },
  };
}

describe("modifyRestconfSubscription (10.3.4.5)", () => {
  it("POSTs id plus flattened filter and stop-time", async () => {
    const sent: Sent[] = [];
    await modifyRestconfSubscription(stubClient({ sent }), {
      id: 22,
      filter: { kind: "xpath", expression: "/example-module:foo/" },
      stopTime: "2026-12-07T00:00:00Z",
    });
    expect(sent).toHaveLength(1);
    expect(sent[0]!.path).toBe(
      "/restconf/operations/ietf-subscribed-notifications:modify-subscription",
    );
    expect(sent[0]!.body).toEqual({
      "ietf-subscribed-notifications:input": {
        id: 22,
        "stream-xpath-filter": "/example-module:foo/",
        "stop-time": "2026-12-07T00:00:00Z",
      },
    });
  });

  it("omits absent leaves and honours restconfRoot", async () => {
    const sent: Sent[] = [];
    await modifyRestconfSubscription(stubClient({ sent }), {
      id: 7,
      restconfRoot: "/top/restconf",
    });
    expect(sent[0]!.path).toBe(
      "/top/restconf/operations/ietf-subscribed-notifications:modify-subscription",
    );
    expect(sent[0]!.body).toEqual({
      "ietf-subscribed-notifications:input": { id: 7 },
    });
  });

  it("propagates typed RPC errors unchanged", async () => {
    const error = new RestconfRequestError(409, "nope", {
      errorAppTag: "ietf-subscribed-notifications:insufficient-resources",
    });
    await expect(
      modifyRestconfSubscription(stubClient({ error }), { id: 22 }),
    ).rejects.toBe(error);
  });

  it("rejects a non-integer or negative id", async () => {
    await expect(
      modifyRestconfSubscription(stubClient(), { id: 1.5 }),
    ).rejects.toThrow(/id/);
    await expect(
      modifyRestconfSubscription(stubClient(), { id: -1 }),
    ).rejects.toThrow(/id/);
  });
});

describe("deleteRestconfSubscription (10.3.4.5)", () => {
  it("POSTs the id and resolves void", async () => {
    const sent: Sent[] = [];
    await deleteRestconfSubscription(stubClient({ sent }), { id: 22 });
    expect(sent[0]!.path).toBe(
      "/restconf/operations/ietf-subscribed-notifications:delete-subscription",
    );
    expect(sent[0]!.body).toEqual({
      "ietf-subscribed-notifications:input": { id: 22 },
    });
  });

  it("propagates no-such-subscription unchanged (the caller decides)", async () => {
    const error = new RestconfRequestError(404, "gone", {
      errorAppTag: "ietf-subscribed-notifications:no-such-subscription",
    });
    await expect(
      deleteRestconfSubscription(stubClient({ error }), { id: 22 }),
    ).rejects.toBe(error);
  });
});

describe("state-change notifications in createRestconfSubscription (10.3.4.5)", () => {
  function establishClient(id = 22): RestconfClient {
    return {
      send: async (request: RestconfExecutableRequest) => {
        if (request.path.includes(":establish-subscription")) {
          return {
            status: 200,
            headers: { get: () => null },
            json: async () => ({ id, uri: "https://example.com/subs/22" }),
          };
        }
        return {
          status: 200,
          headers: { get: () => null },
          json: async () => ({}),
        };
      },
    };
  }

  function pendingSseResponse(frames: string[]): Response {
    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const frame of frames) {
          controller.enqueue(encoder.encode(frame));
        }
      },
    });
    return {
      ok: true,
      status: 200,
      body: stream,
      headers: new Headers(),
    } as unknown as Response;
  }

  const tick = (): Promise<void> => new Promise((r) => setTimeout(r, 10));

  it("surfaces subscription state-change notifications via onStateChangeNotification, never via onNotification", async () => {
    const application: Array<{
      type: string;
      eventTime?: string;
      data: Record<string, unknown>;
    }> = [];
    const regular: string[] = [];
    const modified = JSON.stringify({
      "ietf-restconf:notification": {
        eventTime: "2026-12-06T00:00:00Z",
        "ietf-subscribed-notifications:subscription-modified": {
          stopTime: "2026-12-07T00:00:00Z",
        },
      },
    });
    const eventRecord = JSON.stringify({
      "ietf-restconf:notification": {
        eventTime: "2026-12-06T00:00:01Z",
        "example-module:interface-up": { name: "eth0" },
      },
    });
    const subscription = createRestconfSubscription({
      client: establishClient(),
      stream: "NETCONF",
      fetchImpl: (async (): Promise<Response> =>
        pendingSseResponse([
          `data: ${modified}\n\n`,
          `data: ${eventRecord}\n\n`,
        ])) as typeof fetch,
      onNotification: ({ data }) => regular.push(data),
      onStateChangeNotification: (n) => application.push(n),
    });
    await subscription.ready;
    await tick();
    expect(application).toHaveLength(1);
    expect(application[0]!.type).toBe("subscription-modified");
    expect(application[0]!.eventTime).toBe("2026-12-06T00:00:00Z");
    expect(application[0]!.data).toEqual({ stopTime: "2026-12-07T00:00:00Z" });
    expect(regular).toHaveLength(1); // the regular event record only
    subscription.close();
  });

  it("ignores frames that are not parseable notifications", async () => {
    const application: unknown[] = [];
    const subscription = createRestconfSubscription({
      client: establishClient(),
      stream: "NETCONF",
      fetchImpl: (async (): Promise<Response> =>
        pendingSseResponse(["data: not json\n\n"])) as typeof fetch,
      onStateChangeNotification: (n) => application.push(n),
    });
    await subscription.ready;
    await tick();
    expect(application).toHaveLength(0);
    subscription.close();
  });
});

describe("modify/delete — defensive arms", () => {
  it("honours an empty restconfRoot for modify and delete", async () => {
    const sent: Sent[] = [];
    await modifyRestconfSubscription(stubClient({ sent }), {
      id: 7,
      restconfRoot: "",
    });
    expect(sent[0]!.path).toBe(
      "/operations/ietf-subscribed-notifications:modify-subscription",
    );
    await deleteRestconfSubscription(stubClient({ sent }), {
      id: 7,
      restconfRoot: "",
    });
    expect(sent[1]!.path).toBe(
      "/operations/ietf-subscribed-notifications:delete-subscription",
    );
  });
});
