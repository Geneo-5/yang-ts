import { DOMParser } from "@xmldom/xmldom";
import { describe, expect, it } from "vitest";
import {
  compileYangModules,
  parseYang,
  resolveModuleSet,
} from "../src/index.js";
import {
  parseRestconfNotification,
  RestconfNotificationError,
} from "../src/index.js";
import type { CompiledYangSchema } from "../src/index.js";

const RFC_EXAMPLE = `{"ietf-restconf:notification":{"eventTime":"2013-12-21T00:01:00Z","example-mod:event":{"event-class":"fault","reporting-entity":{"card":"Ethernet0"},"severity":"major"}}}`;

const MODULE = `module example-mod {
  yang-version 1.1;
  namespace "http://example.com/event/1.0";
  prefix ex;
  notification event {
    leaf event-class { type string; mandatory true; }
    container reporting-entity { leaf card { type string; } }
    leaf severity { type string; }
  }
}`;

async function compile(): Promise<CompiledYangSchema> {
  const set = await resolveModuleSet([parseYang(MODULE)], {
    async loadModule() {
      return undefined;
    },
  });
  const schema = compileYangModules(set);
  expect(schema.diagnostics).toEqual([]);
  return schema;
}

const emptyDoc = (): Document =>
  new DOMParser().parseFromString(
    "<placeholder/>",
    "application/xml",
  ) as unknown as Document;

describe("parseRestconfNotification", () => {
  it("decodes the RFC 8040 §6.4 JSON example", () => {
    const notification = parseRestconfNotification(RFC_EXAMPLE);
    expect(notification.eventTime).toBe("2013-12-21T00:01:00Z");
    expect(notification.notification).toBe("example-mod:event");
    expect(notification.data).toEqual({
      "event-class": "fault",
      "reporting-entity": { card: "Ethernet0" },
      severity: "major",
    });
  });

  it("accepts the bare wrapper and an already-parsed object", () => {
    const bare = parseRestconfNotification({
      notification: {
        eventTime: "2026-12-06T10:00:00Z",
        "example-mod:event": { severity: "minor" },
      },
    });
    expect(bare.eventTime).toBe("2026-12-06T10:00:00Z");
    expect(bare.notification).toBe("example-mod:event");
    expect(bare.data).toEqual({ severity: "minor" });
  });

  it("throws invalid-json on a non-JSON string", () => {
    expect(() => parseRestconfNotification("not json")).toThrowError(
      RestconfNotificationError,
    );
    try {
      parseRestconfNotification("not json");
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe("invalid-json");
    }
  });

  it("throws missing-wrapper on non-objects and on objects without the wrapper", () => {
    for (const input of [42, [1, 2], {}, { other: {} }]) {
      try {
        parseRestconfNotification(input as Record<string, unknown>);
        expect.unreachable();
      } catch (error) {
        expect((error as RestconfNotificationError).code).toBe(
          "missing-wrapper",
        );
      }
    }
  });

  it("throws missing-event-time and invalid-event-time", () => {
    try {
      parseRestconfNotification({
        "ietf-restconf:notification": {
          "example-mod:event": { severity: "major" },
        },
      });
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe(
        "missing-event-time",
      );
    }
    try {
      parseRestconfNotification({
        "ietf-restconf:notification": {
          eventTime: "not-a-time",
          "example-mod:event": { severity: "major" },
        },
      });
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe(
        "invalid-event-time",
      );
    }
  });

  it("throws missing-body, ambiguous-body, invalid-body-name and invalid-body-value", () => {
    const wrap = (inner: Record<string, unknown>) => ({
      "ietf-restconf:notification": inner,
    });
    try {
      parseRestconfNotification(wrap({ eventTime: "2026-12-06T10:00:00Z" }));
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe("missing-body");
    }
    try {
      parseRestconfNotification(
        wrap({
          eventTime: "2026-12-06T10:00:00Z",
          "example-mod:event": {},
          "other:event": {},
        }),
      );
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe("ambiguous-body");
    }
    try {
      parseRestconfNotification(
        wrap({
          eventTime: "2026-12-06T10:00:00Z",
          event: { severity: "major" },
        }),
      );
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe(
        "invalid-body-name",
      );
    }
    try {
      parseRestconfNotification(
        wrap({
          eventTime: "2026-12-06T10:00:00Z",
          "example-mod:event": ["nope"],
        }),
      );
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe(
        "invalid-body-value",
      );
    }
  });

  it("does not validate without a schema", () => {
    const notification = parseRestconfNotification({
      "ietf-restconf:notification": {
        eventTime: "2026-12-06T10:00:00Z",
        "example-mod:event": { totally: "unrelated" },
      },
    });
    expect(notification.data).toEqual({ totally: "unrelated" });
  });

  it("validates the body against the compiled notification schema", async () => {
    const schema = await compile();
    const notification = parseRestconfNotification(RFC_EXAMPLE, {
      schema,
      document: emptyDoc(),
    });
    expect(notification.notification).toBe("example-mod:event");
  });

  it("throws invalid-body with issues when the body violates the schema", async () => {
    const schema = await compile();
    const body = {
      "ietf-restconf:notification": {
        eventTime: "2026-12-06T10:00:00Z",
        "example-mod:event": {
          "reporting-entity": { card: "Ethernet0" },
          severity: "major",
        },
      },
    };
    try {
      parseRestconfNotification(body, { schema, document: emptyDoc() });
      expect.unreachable();
    } catch (error) {
      expect(error).toBeInstanceOf(RestconfNotificationError);
      const typed = error as RestconfNotificationError;
      expect(typed.code).toBe("invalid-body");
      expect(
        typed.issues?.some((issue) => issue.code === "missing-mandatory"),
      ).toBe(true);
    }
  });

  it("throws unknown-notification for a notification the schema does not define", async () => {
    const schema = await compile();
    const body = {
      "ietf-restconf:notification": {
        eventTime: "2026-12-06T10:00:00Z",
        "other-mod:event": { severity: "major" },
      },
    };
    try {
      parseRestconfNotification(body, { schema, document: emptyDoc() });
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe(
        "unknown-notification",
      );
    }
  });

  it("throws missing-document when a schema is given without a document", async () => {
    const schema = await compile();
    try {
      parseRestconfNotification(RFC_EXAMPLE, { schema });
      expect.unreachable();
    } catch (error) {
      expect((error as RestconfNotificationError).code).toBe(
        "missing-document",
      );
    }
  });
});
