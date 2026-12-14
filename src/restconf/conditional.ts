/**
 * 10.1.6 — turn a GET response's ETag/Last-Modified into the conditional
 * edit headers (If-Match / If-Unmodified-Since) that make an edit fail
 * loudly (412) when the resource moved underneath the reader.
 * @public
 */
export function conditionalHeaders(response: {
  headers: { get(name: string): string | null };
}): Record<string, string> {
  const headers: Record<string, string> = {};
  const etag = response.headers.get("etag");
  if (etag) {
    headers["If-Match"] = etag;
  }
  const lastModified = response.headers.get("last-modified");
  if (lastModified) {
    headers["If-Unmodified-Since"] = lastModified;
  }
  return headers;
}
