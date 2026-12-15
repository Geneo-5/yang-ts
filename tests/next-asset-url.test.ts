/**
 * 10.5.2.2 — yangAssetUrl: basePath-aware asset URLs for the static export.
 * Fed by withYangEngine({ basePath }) through the non-secret
 * NEXT_PUBLIC_BASE_PATH inline; an explicit basePath option overrides it.
 */
import { afterEach, describe, expect, it } from "vitest";
import { yangAssetUrl } from "../src/next/index.js";

const ENV_KEY = "NEXT_PUBLIC_BASE_PATH";
const saved = process.env[ENV_KEY];

afterEach(() => {
  if (saved === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = saved;
  }
});

describe("yangAssetUrl (roadmap 10.5.2.2)", () => {
  it("prefixes a public/-relative path with the inlined basePath", () => {
    process.env[ENV_KEY] = "/yang-console";
    expect(yangAssetUrl("yang-schema.json")).toBe(
      "/yang-console/yang-schema.json",
    );
  });

  it("gives an unprefixed URL at the root (empty basePath)", () => {
    delete process.env[ENV_KEY];
    expect(yangAssetUrl("yang-schema.json")).toBe("/yang-schema.json");
  });

  it("normalizes leading and trailing slashes without doubling them", () => {
    process.env[ENV_KEY] = "/yang-console/";
    expect(yangAssetUrl("/yang-schema.json")).toBe(
      "/yang-console/yang-schema.json",
    );
    expect(yangAssetUrl("yang-schema.json/")).toBe(
      "/yang-console/yang-schema.json",
    );
    expect(yangAssetUrl("/yang-schema.json/")).toBe(
      "/yang-console/yang-schema.json",
    );
  });

  it("passes absolute http(s) and protocol-relative URLs through untouched", () => {
    process.env[ENV_KEY] = "/yang-console";
    expect(yangAssetUrl("https://example.com/x.json")).toBe(
      "https://example.com/x.json",
    );
    expect(yangAssetUrl("http://example.com/x.json")).toBe(
      "http://example.com/x.json",
    );
    expect(yangAssetUrl("//cdn.example.com/x.json")).toBe(
      "//cdn.example.com/x.json",
    );
  });

  it("returns the base with a trailing slash when the path normalizes to empty", () => {
    expect(yangAssetUrl("/", { basePath: "/yang-console" })).toBe(
      "/yang-console/",
    );
    expect(yangAssetUrl("", { basePath: "/yang-console/" })).toBe(
      "/yang-console/",
    );
  });

  it("lets the explicit basePath option override the inlined value", () => {
    process.env[ENV_KEY] = "/inlined";
    expect(yangAssetUrl("x.json", { basePath: "/override" })).toBe(
      "/override/x.json",
    );
    expect(yangAssetUrl("x.json", { basePath: "" })).toBe("/x.json");
  });
});
