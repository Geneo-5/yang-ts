/**
 * 10.2.2 — RESTCONF root discovery (RFC 8040 §3.1). When first connecting,
 * a client determines where the RESTCONF API lives by GET-ing
 * `/.well-known/host-meta` (Accept: application/xrd+xml) and taking the
 * `<Link rel='restconf'>` href out of the XRD. Exactly one such link is
 * mandated; zero or an unreadable document fall back to `/restconf`, while
 * duplicates and cross-origin hrefs are server violations and surface as
 * errors instead of being guessed at.
 *
 * CORS caveat: in a browser the host-meta fetch is cross-origin whenever the
 * page and the server differ, so it is blocked unless the server sends
 * permissive CORS headers — discovery then falls back to `/restconf`, which
 * is why hosts behind a custom root should set the root explicitly.
 */

/** Options for {@link discoverRestconfRoot} — server origin, fetch injection and XML parser.
 * @public
 */
export interface DiscoverRestconfRootOptions {
  /** Origin of the server, e.g. `https://host`. */
  baseUrl: string;
  /** Fetch implementation; required when `globalThis.fetch` is absent. */
  fetchImpl?: typeof fetch;
  /** XRD parser; defaults to the browser `DOMParser`. Required off-browser. */
  parseXml?: (text: string) => Document;
}

const FALLBACK_ROOT = "/restconf";

function linksOf(doc: Document): Element[] {
  const found: Element[] = [];
  const all = doc.getElementsByTagName("*");
  for (let i = 0; i < all.length; i++) {
    const element = all[i]!;
    if (
      (element.localName || element.nodeName) === "Link" &&
      element.getAttribute("rel") === "restconf"
    ) {
      found.push(element);
    }
  }
  return found;
}

async function fetchHostMeta(
  url: URL,
  fetchImpl: typeof fetch,
): Promise<string | undefined> {
  try {
    const response = await fetchImpl(url, {
      headers: { Accept: "application/xrd+xml" },
    });
    if (!response.ok) {
      return undefined;
    }
    return await response.text();
  } catch {
    return undefined;
  }
}

function parseHostMeta(
  text: string,
  parseXml?: (text: string) => Document,
): Document | undefined {
  try {
    if (parseXml) {
      return parseXml(text);
    }
    const Parser = (globalThis as { DOMParser?: typeof DOMParser }).DOMParser;
    if (!Parser) {
      return undefined;
    }
    return new Parser().parseFromString(text, "application/xml");
  } catch {
    return undefined;
  }
}

function resolveHref(link: Element, base: URL): string {
  const href = link.getAttribute("href");
  if (!href) {
    return FALLBACK_ROOT;
  }
  let resolved: URL;
  try {
    resolved = new URL(href, base);
  } catch {
    return FALLBACK_ROOT;
  }
  if (resolved.origin !== base.origin) {
    throw new Error(
      `host-meta restconf link points to a different origin (${resolved.origin}); refusing to borrow its path`,
    );
  }
  const path = resolved.pathname.replace(/\/+$/, "");
  if (path === "") {
    throw new Error(
      "host-meta restconf link resolves to the origin root; the request builders cannot address it",
    );
  }
  return path;
}

/** Discover the RESTCONF root from the server's host-meta (`/.well-known/host-meta`) — falls back to `/restconf` honestly when discovery is impossible.
 * @param options - Server origin, fetch injection and XML parser.
 * @returns The discovered RESTCONF root (`/restconf` fallback when discovery is impossible).
 *
 * @public
 */
export async function discoverRestconfRoot(
  options: DiscoverRestconfRootOptions,
): Promise<string> {
  const base = new URL(options.baseUrl);
  const url = new URL("/.well-known/host-meta", base);
  const fetchImpl = options.fetchImpl ?? globalThis.fetch;
  if (!fetchImpl) {
    return FALLBACK_ROOT;
  }

  const text = await fetchHostMeta(url, fetchImpl);
  if (text === undefined) {
    return FALLBACK_ROOT;
  }

  const doc = parseHostMeta(text, options.parseXml);
  if (!doc || !doc.documentElement) {
    return FALLBACK_ROOT;
  }
  if (doc.getElementsByTagName("parsererror").length > 0) {
    return FALLBACK_ROOT;
  }

  const links = linksOf(doc);
  if (links.length === 0) {
    return FALLBACK_ROOT;
  }
  if (links.length > 1) {
    throw new Error(
      `host-meta returned ${links.length} restconf links; exactly one is required (RFC 8040 §3.1)`,
    );
  }

  return resolveHref(links[0]!, base);
}
