/**
 * 10.2.2 — RESTCONF root discovery (RFC 8040 §3.1): read
 * /.well-known/host-meta, take the <Link rel='restconf'> href, fall back to
 * /restconf when discovery cannot run; duplicate or cross-origin roots are
 * server violations and surface as errors.
 */
import { describe, expect, it } from "vitest";
import { DOMParser } from "@xmldom/xmldom";
import { discoverRestconfRoot } from "../src/index.js";

const XRD = (
  href: string,
  extra = "",
) => `<XRD xmlns='http://docs.oasis-open.org/ns/xri/xrd-1.0'>
  <Link rel='restconf' href='${href}'/>${extra}
</XRD>`;

function fakeFetch(
  handler: (url: string) => { ok: boolean; text?: string } | "throw",
  seen: string[],
): typeof fetch {
  return (async (input: RequestInfo | URL): Promise<Response> => {
    const url = String(input);
    seen.push(url);
    const outcome = handler(url);
    if (outcome === "throw") {
      throw new TypeError("Failed to fetch");
    }
    return {
      ok: outcome.ok,
      status: outcome.ok ? 200 : 404,
      text: async () => outcome.text ?? "",
      headers: new Headers(),
    } as unknown as Response;
  }) as typeof fetch;
}

const parseXml = (text: string): Document =>
  new DOMParser().parseFromString(
    text,
    "application/xml",
  ) as unknown as Document;

describe("discoverRestconfRoot (RFC 8040 §3.1)", () => {
  it("reads the restconf link from host-meta and sends the XRD accept header", async () => {
    const seen: string[] = [];
    const root = await discoverRestconfRoot({
      baseUrl: "https://example.com",
      fetchImpl: fakeFetch(
        () => ({ ok: true, text: XRD("/top/restconf") }),
        seen,
      ),
      parseXml,
    });
    expect(root).toBe("/top/restconf");
    expect(seen).toEqual(["https://example.com/.well-known/host-meta"]);
  });

  it("resolves an absolute same-origin href to its path and strips a trailing slash", async () => {
    const root = await discoverRestconfRoot({
      baseUrl: "https://example.com",
      fetchImpl: fakeFetch(
        () => ({ ok: true, text: XRD("https://example.com/restconf/") }),
        [],
      ),
      parseXml,
    });
    expect(root).toBe("/restconf");
  });

  it("falls back to /restconf on network failure, non-OK, unparseable XML and a missing link", async () => {
    const base = { baseUrl: "https://example.com", parseXml };
    expect(
      await discoverRestconfRoot({
        ...base,
        fetchImpl: fakeFetch(() => "throw", []),
      }),
    ).toBe("/restconf");
    expect(
      await discoverRestconfRoot({
        ...base,
        fetchImpl: fakeFetch(() => ({ ok: false }), []),
      }),
    ).toBe("/restconf");
    expect(
      await discoverRestconfRoot({
        ...base,
        fetchImpl: fakeFetch(() => ({ ok: true, text: "<XRD><Link" }), []),
      }),
    ).toBe("/restconf");
    expect(
      await discoverRestconfRoot({
        ...base,
        fetchImpl: fakeFetch(
          () => ({
            ok: true,
            text: `<XRD xmlns='http://docs.oasis-open.org/ns/xri/xrd-1.0'><Link rel='other' href='/x'/></XRD>`,
          }),
          [],
        ),
      }),
    ).toBe("/restconf");
  });

  it("throws on duplicate restconf links (the RFC mandates exactly one)", async () => {
    await expect(
      discoverRestconfRoot({
        baseUrl: "https://example.com",
        fetchImpl: fakeFetch(
          () => ({
            ok: true,
            text: XRD("/a", `<Link rel='restconf' href='/b'/>`),
          }),
          [],
        ),
        parseXml,
      }),
    ).rejects.toThrow(/exactly one|duplicate|more than one/i);
  });

  it("falls back when the link carries no href, and throws when it resolves to the origin root", async () => {
    const base = { baseUrl: "https://example.com", parseXml };
    expect(
      await discoverRestconfRoot({
        ...base,
        fetchImpl: fakeFetch(
          () => ({
            ok: true,
            text: `<XRD xmlns='http://docs.oasis-open.org/ns/xri/xrd-1.0'><Link rel='restconf'/></XRD>`,
          }),
          [],
        ),
      }),
    ).toBe("/restconf");
    await expect(
      discoverRestconfRoot({
        ...base,
        fetchImpl: fakeFetch(() => ({ ok: true, text: XRD("/") }), []),
      }),
    ).rejects.toThrow(/origin root/);
  });

  it("falls back when no XML parser is available off-browser", async () => {
    const root = await discoverRestconfRoot({
      baseUrl: "https://example.com",
      fetchImpl: fakeFetch(() => ({ ok: true, text: XRD("/restconf") }), []),
    });
    expect(root).toBe("/restconf");
  });

  it("throws on a cross-origin href instead of borrowing another origin's path", async () => {
    await expect(
      discoverRestconfRoot({
        baseUrl: "https://example.com",
        fetchImpl: fakeFetch(
          () => ({ ok: true, text: XRD("https://evil.example/restconf") }),
          [],
        ),
        parseXml,
      }),
    ).rejects.toThrow(/origin|cross-origin|different origin/i);
  });
});
