import { createServer } from "node:http";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const jsonType = "application/yang-data+json";

function restconfError(tag, message) {
  return {
    "ietf-restconf:errors": {
      error: [
        {
          "error-type": "protocol",
          "error-tag": tag,
          "error-message": message,
        },
      ],
    },
  };
}

/** Start a small in-memory RESTCONF endpoint for local examples and browser tests. */
export function createMockRestconfServer({
  data = { "oven:oven": { "turned-on": false, temperature: 0 } },
  modules = {
    oven: readFileSync(new URL("../oven.yang", import.meta.url), "utf8"),
  },
  cors = true,
  // Opt-in YANG action invocations: POST {+restconf}/data/<parentKey>/<name>
  // responds 200 with the <module>:output wrapper (or 204 when no output).
  actions = [],
  // Opt-in: answer 400 invalid-value to any GET carrying a `fields` parameter
  // (a server without the optional fields capability, RFC 8040 §4.8/§5.1).
  rejectFields = false,
} = {}) {
  const resources = new Map(
    Object.entries(data).map(([path, value]) => [path, structuredClone(value)]),
  );
  let revision = 1;
  // Second-granularity modification stamp: sent as Last-Modified and enforced via If-Unmodified-Since.
  let modifiedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  const bumpModifiedAt = () => {
    modifiedAt = new Date(Math.floor(Date.now() / 1000) * 1000);
  };
  const server = createServer(async (request, response) => {
    const headers = { "Content-Type": jsonType, "Cache-Control": "no-store" };
    if (cors) {
      headers["Access-Control-Allow-Origin"] = request.headers.origin ?? "*";
      headers["Access-Control-Allow-Methods"] =
        "GET, POST, PUT, PATCH, DELETE, OPTIONS";
      headers["Access-Control-Allow-Headers"] =
        "Accept, Content-Type, If-Match";
      headers["Access-Control-Expose-Headers"] =
        "ETag, Last-Modified, Location";
    }
    const send = (status, body, extra = {}) => {
      response.writeHead(status, {
        ...headers,
        "Last-Modified": modifiedAt.toUTCString(),
        ...extra,
      });
      response.end(body === undefined ? undefined : JSON.stringify(body));
    };
    if (request.method === "OPTIONS") return send(204);

    const url = new URL(request.url ?? "/", "http://localhost");
    if (request.headers["x-mock-error"] === "true") {
      return send(409, restconfError("in-use", "Requested mock conflict"));
    }
    if (
      rejectFields &&
      request.method === "GET" &&
      new URL(request.url ?? "/", "http://localhost").searchParams.has("fields")
    ) {
      return send(
        400,
        restconfError("invalid-value", "Unsupported query parameter: fields"),
      );
    }
    if (
      url.pathname === "/restconf/data/ietf-yang-library:yang-library" &&
      request.method === "GET"
    ) {
      const moduleRows = Object.entries(modules).map(([name]) => ({
        name,
        revision: name === "oven" ? "2018-01-19" : "2026-01-01",
        namespace: name === "oven" ? "urn:sysrepo:oven" : `urn:example:${name}`,
        "conformance-type": "implement",
        location: `http://${request.headers.host}/yang?module=${encodeURIComponent(name)}`,
      }));
      return send(
        200,
        {
          "ietf-yang-library:yang-library": {
            "content-id": "mock-1",
            "module-set": [{ name: "mock", module: moduleRows }],
          },
        },
        { ETag: `"${revision}"` },
      );
    }
    if (url.pathname === "/yang" && request.method === "GET") {
      const source = modules[url.searchParams.get("module") ?? ""];
      if (typeof source !== "string")
        return send(
          404,
          restconfError("data-missing", "YANG module not found"),
        );
      response.writeHead(200, {
        ...headers,
        "Content-Type": "application/yang",
      });
      return response.end(source);
    }
    if (
      url.pathname.startsWith("/restconf/operations/") &&
      request.method === "POST"
    ) {
      return send(200, { output: {} }, { ETag: `"${revision}"` });
    }
    if (request.method === "POST") {
      const key = decodeURIComponent(
        url.pathname.replace(/^\/restconf\/data\/?/, ""),
      );
      const action = actions.find(
        (item) => key === `${item.parentKey}/${item.name}`,
      );
      if (action) {
        if (action.output === undefined) return send(204);
        return send(
          200,
          { [`${action.module}:output`]: structuredClone(action.output) },
          { ETag: `"${revision}"` },
        );
      }
    }

    // RFC 8527: NMDA datastore resources live under /restconf/ds/<datastore>/;
    // the remainder after the datastore segment is the resource key.
    const dsMatch = url.pathname.match(/^\/restconf\/ds\/[^/]+\/?(.*)$/);
    const key = decodeURIComponent(
      dsMatch ? dsMatch[1] : url.pathname.replace(/^\/restconf\/data\/?/, ""),
    );
    if (!key || key === url.pathname)
      return send(404, restconfError("invalid-value", "Unknown RESTCONF path"));
    if (request.method === "GET") {
      if (!resources.has(key))
        return send(404, restconfError("data-missing", "Resource not found"));
      // YANG Library leaves under a mount-point instance are served wrapped
      // under their own leaf, exactly like the top-level yang-library resource.
      const libraryLeaf = key.match(
        /\/(ietf-yang-library:(?:yang-library|modules-state))$/,
      );
      if (libraryLeaf) {
        return send(
          200,
          { [libraryLeaf[1]]: structuredClone(resources.get(key)) },
          { ETag: `"${revision}"` },
        );
      }
      return send(
        200,
        { [key]: structuredClone(resources.get(key)) },
        { ETag: `"${revision}"` },
      );
    }
    if (!["POST", "PUT", "PATCH", "DELETE"].includes(request.method ?? "")) {
      return send(
        405,
        restconfError("operation-not-supported", "Method not supported"),
        { Allow: "GET, POST, PUT, PATCH, DELETE, OPTIONS" },
      );
    }
    if (
      request.headers["if-match"] &&
      request.headers["if-match"] !== `"${revision}"`
    ) {
      return send(
        412,
        restconfError("precondition-failed", "ETag does not match"),
        { ETag: `"${revision}"` },
      );
    }
    const unmodifiedSince = request.headers["if-unmodified-since"];
    if (unmodifiedSince && Date.parse(unmodifiedSince) < modifiedAt.getTime()) {
      return send(
        412,
        restconfError(
          "precondition-failed",
          "Resource modified since the conditional date",
        ),
        { ETag: `"${revision}"` },
      );
    }
    if (request.method === "DELETE") {
      if (!resources.delete(key))
        return send(404, restconfError("data-missing", "Resource not found"));
      revision++;
      bumpModifiedAt();
      return send(204);
    }
    let body;
    try {
      let raw = "";
      for await (const chunk of request) raw += chunk;
      body = raw ? JSON.parse(raw) : {};
    } catch {
      return send(
        400,
        restconfError("malformed-message", "Request body must be JSON"),
      );
    }
    if (!body || typeof body !== "object" || Array.isArray(body)) {
      return send(
        400,
        restconfError("invalid-value", "Request body must be an object"),
      );
    }
    if (request.method === "POST" && resources.has(key))
      return send(409, restconfError("data-exists", "Resource already exists"));
    if (request.method === "PATCH" && !resources.has(key))
      return send(404, restconfError("data-missing", "Resource not found"));
    const resourceName = key.split("/").at(-1)?.split("=")[0];
    const unwrapped =
      resourceName &&
      body[resourceName] &&
      typeof body[resourceName] === "object"
        ? body[resourceName]
        : body;
    const value =
      request.method === "PATCH"
        ? { ...resources.get(key), ...unwrapped }
        : unwrapped;
    resources.set(key, structuredClone(value));
    revision++;
    bumpModifiedAt();
    return send(
      request.method === "POST" ? 201 : 200,
      { [key]: value },
      {
        ETag: `"${revision}"`,
        ...(request.method === "POST" ? { Location: `${url.pathname}` } : {}),
      },
    );
  });

  return {
    server,
    listen(port = 0, host = "127.0.0.1") {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          const address = server.address();
          if (!address || typeof address === "string")
            return reject(new Error("Mock server did not bind a TCP port"));
          resolve(`http://${host}:${address.port}`);
        });
      });
    },
    close() {
      return new Promise((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const mock = createMockRestconfServer({
    cors: process.env.MOCK_CORS !== "false",
  });
  const url = await mock.listen(
    Number(process.env.PORT ?? 8081),
    process.env.HOST ?? "127.0.0.1",
  );
  console.log(`Mock RESTCONF server listening at ${url}`);
}
