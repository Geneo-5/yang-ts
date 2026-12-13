/**
 * 10.5.1.1 — parseYangRuntimeConfig: the pure validator for the runtime
 * config file (yang-config.json). Shape, origin canonicality (RFC 6454),
 * root absoluteness + normalization (RFC 8040 §3.1), schemaUrl routing
 * (RFC 3986 §5 + yangAssetUrl).
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  parseYangRuntimeConfig,
  YangRuntimeConfigError,
} from "../src/next/index.js";

const ENV_KEY = "NEXT_PUBLIC_BASE_PATH";
const saved = process.env[ENV_KEY];

afterEach(() => {
  if (saved === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = saved;
  }
});

describe("parseYangRuntimeConfig (roadmap 10.5.1.1)", () => {
  it("accepts an empty object and passes each known key through normalized", () => {
    expect(parseYangRuntimeConfig({})).toEqual({});
    expect(
      parseYangRuntimeConfig({ restconfOrigin: "https://router.example.com" }),
    ).toEqual({ restconfOrigin: "https://router.example.com" });
    expect(parseYangRuntimeConfig({ restconfRoot: "/restconf/" })).toEqual({
      restconfRoot: "/restconf",
    });
  });

  it("refuses non-object input and names any unknown key", () => {
    expect(() => parseYangRuntimeConfig(null)).toThrow(YangRuntimeConfigError);
    expect(() => parseYangRuntimeConfig("https://router.example.com")).toThrow(
      YangRuntimeConfigError,
    );
    expect(() =>
      parseYangRuntimeConfig(["https://router.example.com"]),
    ).toThrow(YangRuntimeConfigError);
    expect(() =>
      parseYangRuntimeConfig({ restconfOrgin: "https://router.example.com" }),
    ).toThrow(/restconfOrgin/);
    expect(() =>
      parseYangRuntimeConfig({
        restconfOrigin: "https://router.example.com",
        bogus: 1,
      }),
    ).toThrow(/bogus/);
  });

  it("accepts only canonical origins (RFC 6454 §6.2)", () => {
    expect(
      parseYangRuntimeConfig({ restconfOrigin: "https://router.example.com" })
        .restconfOrigin,
    ).toBe("https://router.example.com");
    expect(
      parseYangRuntimeConfig({
        restconfOrigin: "http://router.example.com:8080",
      }).restconfOrigin,
    ).toBe("http://router.example.com:8080");
  });

  it("refuses origins with a path, query, fragment, trailing slash, user-info, non-http scheme or default port", () => {
    for (const bad of [
      "https://router.example.com/",
      "https://router.example.com/restconf",
      "https://router.example.com?x=1",
      "https://router.example.com#frag",
      "https://user:pw@router.example.com",
      "ftp://router.example.com",
      "http://router.example.com:80",
      "https://router.example.com:443",
      "not a url",
    ]) {
      expect(
        () => parseYangRuntimeConfig({ restconfOrigin: bad }),
        bad,
      ).toThrow(YangRuntimeConfigError);
    }
  });

  it("refuses a root that is not an absolute path and normalizes the trailing slash", () => {
    expect(
      parseYangRuntimeConfig({ restconfRoot: "/restconf/" }).restconfRoot,
    ).toBe("/restconf");
    expect(() => parseYangRuntimeConfig({ restconfRoot: "restconf" })).toThrow(
      YangRuntimeConfigError,
    );
    expect(() => parseYangRuntimeConfig({ restconfRoot: "" })).toThrow(
      YangRuntimeConfigError,
    );
  });

  it("refuses the bare origin root (the builders cannot address it)", () => {
    expect(() => parseYangRuntimeConfig({ restconfRoot: "/" })).toThrow(
      /origin root|cannot address/i,
    );
  });

  it("refuses a non-string restconfOrigin and a non-string schemaUrl", () => {
    expect(() => parseYangRuntimeConfig({ restconfOrigin: 42 })).toThrow(
      /restconfOrigin must be a string/,
    );
    expect(() => parseYangRuntimeConfig({ schemaUrl: 42 })).toThrow(
      /schemaUrl must be a string/,
    );
  });

  it("routes a relative schemaUrl through yangAssetUrl and keeps absolute http(s) as-is", () => {
    delete process.env[ENV_KEY];
    expect(
      parseYangRuntimeConfig({ schemaUrl: "yang-schema.json" }).schemaUrl,
    ).toBe("/yang-schema.json");
    process.env[ENV_KEY] = "/yang-console";
    expect(
      parseYangRuntimeConfig({ schemaUrl: "yang-schema.json" }).schemaUrl,
    ).toBe("/yang-console/yang-schema.json");
    delete process.env[ENV_KEY];
    expect(
      parseYangRuntimeConfig({ schemaUrl: "https://example.com/s.json" })
        .schemaUrl,
    ).toBe("https://example.com/s.json");
    expect(
      parseYangRuntimeConfig({ schemaUrl: "http://example.com/s.json" })
        .schemaUrl,
    ).toBe("http://example.com/s.json");
  });

  it("refuses an absolute schemaUrl that is not http(s)", () => {
    expect(() =>
      parseYangRuntimeConfig({ schemaUrl: "ftp://example.com/s.json" }),
    ).toThrow(YangRuntimeConfigError);
    expect(() =>
      parseYangRuntimeConfig({ schemaUrl: "file:///etc/s.json" }),
    ).toThrow(YangRuntimeConfigError);
  });
});
