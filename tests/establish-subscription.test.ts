/**
 * 10.3.4.3 — establishRestconfSubscription: the RPC call itself (POST to
 * /operations/ietf-subscribed-notifications:establish-subscription, flattened
 * input per RFC 8639 Figure 2 / RFC 8650 A.1.1), the id and uri read back from
 * the 200 output (bare or wrapped), and the Table 1 error identities surfacing
 * through the helper. Success is HTTP 200 with an output — never a 204.
 */
import { describe, expect, it } from "vitest";
import {
  establishRestconfSubscription,
  RestconfRequestError,
} from "../src/index.js";
import type {
  RestconfClient,
  RestconfExecutableRequest,
} from "../src/index.js";

interface Sent {
  request: RestconfExecutableRequest;
}

function stubClient(
  body: unknown,
  status = 200,
  sent: Sent[] = [],
): RestconfClient {
  return {
    send: async (request: RestconfExecutableRequest) => {
      sent.push({ request });
      if (status !== 200) {
        const err = new RestconfRequestError(
          status,
          `RESTCONF request failed with ${status}`,
          { errorAppTag: "ietf-subscribed-notifications:replay-unsupported" },
        );
        throw err;
      }
      return { status, headers: { get: () => null }, json: async () => body };
    },
  };
}

describe("establishRestconfSubscription (10.3.4.3)", () => {
  it("POSTs the flattened input and reads id and uri back", async () => {
    const sent: Sent[] = [];
    const result = await establishRestconfSubscription(
      stubClient(
        { id: 22, uri: "https://example.com/restconf/subscriptions/22" },
        200,
        sent,
      ),
      {
        stream: "NETCONF",
        filter: { kind: "xpath", expression: "/example-module:foo/" },
        encoding: "encode-json",
      },
    );
    expect(sent).toHaveLength(1);
    const request = sent[0]!.request;
    expect(request.method).toBe("POST");
    expect(request.path).toBe(
      "/restconf/operations/ietf-subscribed-notifications:establish-subscription",
    );
    expect(request.body).toEqual({
      "ietf-subscribed-notifications:input": {
        stream: "NETCONF",
        "stream-xpath-filter": "/example-module:foo/",
        encoding: "encode-json",
      },
    });
    expect(result).toEqual({
      id: 22,
      uri: "https://example.com/restconf/subscriptions/22",
    });
  });

  it("honours restconfRoot and omits absent optional leaves", async () => {
    const sent: Sent[] = [];
    await establishRestconfSubscription(
      stubClient({ id: 1, uri: "/subs/1" }, 200, sent),
      {
        stream: "NETCONF",
        restconfRoot: "/top/restconf",
      },
    );
    expect(sent[0]!.request.path).toBe(
      "/top/restconf/operations/ietf-subscribed-notifications:establish-subscription",
    );
    expect(sent[0]!.request.body).toEqual({
      "ietf-subscribed-notifications:input": { stream: "NETCONF" },
    });
  });

  it("maps filter kinds onto the RFC 8639 leaves", async () => {
    const sent: Sent[] = [];
    await establishRestconfSubscription(
      stubClient({ id: 1, uri: "/s/1" }, 200, sent),
      {
        stream: "NETCONF",
        filter: { kind: "reference", name: "my-filter" },
      },
    );
    expect(
      (sent[0]!.request.body as Record<string, Record<string, unknown>>)[
        "ietf-subscribed-notifications:input"
      ],
    ).toEqual({
      stream: "NETCONF",
      "stream-filter-name": "my-filter",
    });
    await establishRestconfSubscription(
      stubClient({ id: 2, uri: "/s/2" }, 200, sent),
      {
        stream: "NETCONF",
        filter: { kind: "subtree", spec: { "example-module:foo": {} } },
      },
    );
    expect(
      (sent[1]!.request.body as Record<string, Record<string, unknown>>)[
        "ietf-subscribed-notifications:input"
      ],
    ).toEqual({
      stream: "NETCONF",
      "stream-subtree-filter": { "example-module:foo": {} },
    });
  });

  it("sends replay-start-time and stop-time when present", async () => {
    const sent: Sent[] = [];
    await establishRestconfSubscription(
      stubClient({ id: 3, uri: "/s/3" }, 200, sent),
      {
        stream: "NETCONF",
        replayStartTime: "2026-12-01T00:00:00Z",
        stopTime: "2026-12-07T00:00:00Z",
      },
    );
    expect(
      (sent[0]!.request.body as Record<string, Record<string, unknown>>)[
        "ietf-subscribed-notifications:input"
      ],
    ).toEqual({
      stream: "NETCONF",
      "replay-start-time": "2026-12-01T00:00:00Z",
      "stop-time": "2026-12-07T00:00:00Z",
    });
  });

  it("tolerates a wrapped output and reads replay-start-time-revision back", async () => {
    const wrapped = {
      "ietf-subscribed-notifications:output": {
        id: 7,
        uri: "/s/7",
        "replay-start-time-revision": "2026-12-02T00:00:00Z",
      },
    };
    const result = await establishRestconfSubscription(stubClient(wrapped), {
      stream: "NETCONF",
    });
    expect(result).toEqual({
      id: 7,
      uri: "/s/7",
      replayStartTimeRevision: "2026-12-02T00:00:00Z",
    });
  });

  it("throws when id or uri is missing and on a 204-style empty output", async () => {
    await expect(
      establishRestconfSubscription(stubClient({ uri: "/s/1" }), {
        stream: "NETCONF",
      }),
    ).rejects.toThrow(/id/);
    await expect(
      establishRestconfSubscription(stubClient({ id: 1 }), {
        stream: "NETCONF",
      }),
    ).rejects.toThrow(/uri/);
    await expect(
      establishRestconfSubscription(stubClient(undefined, 200), {
        stream: "NETCONF",
      }),
    ).rejects.toThrow();
  });

  it("surfaces Table 1 error identities through the helper", async () => {
    const error = await establishRestconfSubscription(stubClient({}, 501), {
      stream: "NETCONF",
    }).then(
      () => undefined,
      (e) => e,
    );
    expect(error).toBeInstanceOf(RestconfRequestError);
    expect((error as RestconfRequestError).subscriptionError).toBe(
      "replay-unsupported",
    );
    expect((error as RestconfRequestError).status).toBe(501);
  });

  it("rejects an empty stream name synchronously-ish", async () => {
    await expect(
      establishRestconfSubscription(stubClient({ id: 1, uri: "/s/1" }), {
        stream: "",
      }),
    ).rejects.toThrow(/stream/);
  });
});

describe("establishRestconfSubscription — defensive arms", () => {
  it("throws on an empty xpath expression, undefined subtree spec and empty reference name", async () => {
    await expect(
      establishRestconfSubscription(stubClient({ id: 1, uri: "/s/1" }), {
        stream: "NETCONF",
        filter: { kind: "xpath", expression: "" },
      }),
    ).rejects.toThrow(/xpath filter expression/);
    await expect(
      establishRestconfSubscription(stubClient({ id: 1, uri: "/s/1" }), {
        stream: "NETCONF",
        filter: { kind: "subtree", spec: undefined },
      }),
    ).rejects.toThrow(/subtree filter spec/);
    await expect(
      establishRestconfSubscription(stubClient({ id: 1, uri: "/s/1" }), {
        stream: "NETCONF",
        filter: { kind: "reference", name: "" },
      }),
    ).rejects.toThrow(/reference filter name/);
  });

  it("honours an empty restconfRoot (no prefix)", async () => {
    const sent: Sent[] = [];
    await establishRestconfSubscription(
      stubClient({ id: 1, uri: "/s/1" }, 200, sent),
      { stream: "NETCONF", restconfRoot: "" },
    );
    expect(sent[0]!.request.path).toBe(
      "/operations/ietf-subscribed-notifications:establish-subscription",
    );
  });
});
