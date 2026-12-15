/**
 * 10.1.6 — turn a GET response's ETag/Last-Modified into the conditional
 * edit headers (If-Match / If-Unmodified-Since) that make an edit fail
 * loudly (412) when the resource moved underneath the reader.
 * @param response - The GET response whose ETag/Last-Modified headers are read.
 * @returns Conditional edit headers (`If-Match` / `If-Unmodified-Since`), empty when neither is present.
 *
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
