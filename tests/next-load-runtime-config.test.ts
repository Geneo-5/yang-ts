/**
 * 10.5.1.2 — loadYangRuntimeConfig: fetch the runtime config file, apply the
 * failure policy (404 → defaults; anything else throws), revalidate with
 * no-cache, apply the precedence (explicit argument > file > defaults).
 */
import { afterEach, describe, expect, it } from "vitest";
import {
  loadYangRuntimeConfig,
  YangRuntimeConfigError,
} from "../src/next/index.js";

const ENV_KEY = "NEXT_PUBLIC_BASE_PATH";
const savedEnv = process.env[ENV_KEY];
const savedLocation = (globalThis as { location?: unknown }).location;

afterEach(() => {
  if (savedEnv === undefined) {
    delete process.env[ENV_KEY];
  } else {
    process.env[ENV_KEY] = savedEnv;
  }
  if (savedLocation === undefined) {
    delete (globalThis as { location?: unknown }).location;
  } else {
    (globalThis as { location?: unknown }).location = savedLocation;
  }
});

interface FetchCall {
  url: string;
  init: { cache?: string };
}

function stubFetch(
  response: {
    ok: boolean;
    status: number;
    body?: unknown;
    throwsJson?: boolean;
  },
  calls: FetchCall[] = [],
): typeof fetch {
  return (async (
    input: RequestInfo | URL,
    init?: { cache?: string },
  ): Promise<Response> => {
    calls.push({ url: String(input), init: init ?? {} });
    if (response.throwsJson) {
      throw new SyntaxError("Unexpected token");
    }
    return {
      ok: response.ok,
      status: response.status,
      json: async () => response.body,
    } as unknown as Response;
  }) as typeof fetch;
}

function networkFailure(calls: FetchCall[] = []): typeof fetch {
  return (async (
    input: RequestInfo | URL,
    init?: { cache?: string },
  ): Promise<Response> => {
    calls.push({ url: String(input), init: init ?? {} });
    throw new TypeError("network hiccup");
  }) as typeof fetch;
}

describe("loadYangRuntimeConfig (roadmap 10.5.1.2)", () => {
  it("404 yields the defaults (explicit origin wins, root /restconf, no schemaUrl)", async () => {
    delete process.env[ENV_KEY];
    const calls: FetchCall[] = [];
    const config = await loadYangRuntimeConfig(undefined, {
      fetchImpl: stubFetch({ ok: false, status: 404 }, calls),
      origin: "https://page.example.com",
    });
    expect(config).toEqual({
      restconfOrigin: "https://page.example.com",
      restconfRoot: "/restconf",
    });
    expect(calls[0]!.init.cache).toBe("no-cache");
  });

  it("applies the file values (origin, root normalized, relative schemaUrl prefixed)", async () => {
    delete process.env[ENV_KEY];
    const config = await loadYangRuntimeConfig(undefined, {
      fetchImpl: stubFetch({
        ok: true,
        status: 200,
        body: {
          restconfOrigin: "https://router.example.com",
          restconfRoot: "/api/",
          schemaUrl: "yang-schema.json",
        },
      }),
    });
    expect(config).toEqual({
      restconfOrigin: "https://router.example.com",
      restconfRoot: "/api",
      schemaUrl: "/yang-schema.json",
    });
  });

  it("lets an explicit origin argument win over the file", async () => {
    delete process.env[ENV_KEY];
    const config = await loadYangRuntimeConfig(undefined, {
      fetchImpl: stubFetch({
        ok: true,
        status: 200,
        body: { restconfOrigin: "https://file.example.com" },
      }),
      origin: "https://explicit.example.com",
    });
    expect(config.restconfOrigin).toBe("https://explicit.example.com");
  });

  it("uses the explicit url argument as-is and revalidates with no-cache", async () => {
    const calls: FetchCall[] = [];
    await loadYangRuntimeConfig("https://elsewhere.example.com/custom.json", {
      fetchImpl: stubFetch({ ok: false, status: 404 }, calls),
      origin: "https://page.example.com",
    });
    expect(calls[0]!.url).toBe("https://elsewhere.example.com/custom.json");
    expect(calls[0]!.init.cache).toBe("no-cache");
  });

  it("builds the default URL through yangAssetUrl (inlined basePath)", async () => {
    process.env[ENV_KEY] = "/yang-console";
    const calls: FetchCall[] = [];
    await loadYangRuntimeConfig(undefined, {
      fetchImpl: stubFetch({ ok: false, status: 404 }, calls),
      origin: "https://page.example.com",
    });
    expect(calls[0]!.url).toBe("/yang-console/yang-config.json");
  });

  it("lets an explicit basePath option drive the default URL", async () => {
    delete process.env[ENV_KEY];
    const calls: FetchCall[] = [];
    await loadYangRuntimeConfig(undefined, {
      fetchImpl: stubFetch({ ok: false, status: 404 }, calls),
      basePath: "/override",
      origin: "https://page.example.com",
    });
    expect(calls[0]!.url).toBe("/override/yang-config.json");
  });

  it("throws on network failure, non-OK non-404 status, unreadable JSON and shape violations", async () => {
    delete process.env[ENV_KEY];
    await expect(
      loadYangRuntimeConfig(undefined, {
        fetchImpl: networkFailure(),
        origin: "https://page.example.com",
      }),
    ).rejects.toBeInstanceOf(YangRuntimeConfigError);
    await expect(
      loadYangRuntimeConfig(undefined, {
        fetchImpl: stubFetch({ ok: false, status: 500 }),
        origin: "https://page.example.com",
      }),
    ).rejects.toBeInstanceOf(YangRuntimeConfigError);
    await expect(
      loadYangRuntimeConfig(undefined, {
        fetchImpl: stubFetch({ ok: true, status: 200, throwsJson: true }),
        origin: "https://page.example.com",
      }),
    ).rejects.toBeInstanceOf(YangRuntimeConfigError);
    await expect(
      loadYangRuntimeConfig(undefined, {
        fetchImpl: stubFetch({
          ok: true,
          status: 200,
          body: { restconfOrgin: "https://typo.example.com" },
        }),
        origin: "https://page.example.com",
      }),
    ).rejects.toBeInstanceOf(YangRuntimeConfigError);
  });

  it("falls back to location.origin when no explicit origin is given (browser)", async () => {
    delete process.env[ENV_KEY];
    (globalThis as { location?: unknown }).location = {
      origin: "https://location.example.com",
    };
    const config = await loadYangRuntimeConfig(undefined, {
      fetchImpl: stubFetch({ ok: false, status: 404 }),
    });
    expect(config.restconfOrigin).toBe("https://location.example.com");
  });

  it("wraps a non-Error network failure in a typed error", async () => {
    delete process.env[ENV_KEY];
    const nonErrorFetch = (async (): Promise<Response> => {
      throw "boom";
    }) as typeof fetch;
    await expect(
      loadYangRuntimeConfig(undefined, {
        fetchImpl: nonErrorFetch,
        origin: "https://page.example.com",
      }),
    ).rejects.toThrow(/boom/);
  });

  it("falls back to location.origin in the file path when the file carries no origin", async () => {
    delete process.env[ENV_KEY];
    (globalThis as { location?: unknown }).location = {
      origin: "https://location.example.com",
    };
    const config = await loadYangRuntimeConfig(undefined, {
      fetchImpl: stubFetch({ ok: true, status: 200, body: {} }),
    });
    expect(config.restconfOrigin).toBe("https://location.example.com");
  });

  it("refuses to invent an origin in the file path off-browser without an explicit one", async () => {
    delete process.env[ENV_KEY];
    delete (globalThis as { location?: unknown }).location;
    await expect(
      loadYangRuntimeConfig(undefined, {
        fetchImpl: stubFetch({ ok: true, status: 200, body: {} }),
      }),
    ).rejects.toBeInstanceOf(YangRuntimeConfigError);
  });

  it("uses the ambient fetch when no fetchImpl is given", async () => {
    delete process.env[ENV_KEY];
    const ambient = globalThis.fetch;
    const calls: FetchCall[] = [];
    (globalThis as { fetch?: typeof fetch }).fetch = (async (
      input: RequestInfo | URL,
      init?: { cache?: string },
    ): Promise<Response> => {
      calls.push({ url: String(input), init: init ?? {} });
      return {
        ok: false,
        status: 404,
        json: async () => ({}),
      } as unknown as Response;
    }) as typeof fetch;
    try {
      const config = await loadYangRuntimeConfig(undefined, {
        origin: "https://page.example.com",
      });
      expect(config.restconfOrigin).toBe("https://page.example.com");
      expect(calls[0]!.init.cache).toBe("no-cache");
    } finally {
      (globalThis as { fetch?: typeof fetch }).fetch = ambient;
    }
  });

  it("refuses to invent an origin off-browser without an explicit one", async () => {
    delete process.env[ENV_KEY];
    delete (globalThis as { location?: unknown }).location;
    await expect(
      loadYangRuntimeConfig(undefined, {
        fetchImpl: stubFetch({ ok: false, status: 404 }),
      }),
    ).rejects.toBeInstanceOf(YangRuntimeConfigError);
  });
});
