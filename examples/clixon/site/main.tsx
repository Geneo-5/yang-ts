import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  discoverRestconfRoot,
  createRestconfClient,
  createRestconfGetRequest,
  createRestconfUpdateRequest,
} from "../../../src/index.ts";
import { LIBRARY } from "./yang/library.ts";

const MODULE = "clixon-config";
const LEAF = "CLICON_CLI_TAB_MODE";
const ORIGIN = window.location.origin;

const containerPath = [{ module: MODULE, name: "clixon-config" }];
const leafPath = [...containerPath, { module: MODULE, name: LEAF }];

function summarize(schema) {
  let containers = 0;
  let lists = 0;
  let leaves = 0;
  const walk = (node) => {
    if (node.kind === "container") containers += 1;
    if (node.kind === "list") lists += 1;
    if (node.kind === "leaf" || node.kind === "leaf-list") leaves += 1;
    for (const child of node.children ?? []) walk(child);
  };
  for (const root of schema.roots) walk(root);
  return { containers, lists, leaves };
}

function leafValue(body) {
  if (!body || typeof body !== "object") return undefined;
  for (const [member, value] of Object.entries(body)) {
    const local = member.includes(":")
      ? member.slice(member.indexOf(":") + 1)
      : member;
    if (
      local === LEAF &&
      (typeof value === "number" || typeof value === "string")
    )
      return value;
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      LEAF in value
    )
      return value[LEAF];
  }
  return undefined;
}

function App() {
  const [discovery, setDiscovery] = useState({
    status: "loading",
    root: null,
    error: null,
  });
  const [compile, setCompile] = useState({
    status: "loading",
    summary: null,
    error: null,
  });
  const [value, setValue] = useState({
    status: "idle",
    text: null,
    error: null,
    missing: false,
  });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(null);
  const [patch, setPatch] = useState(null);
  const clientRef = useRef(null);

  if (!clientRef.current) {
    clientRef.current = createRestconfClient({ baseUrl: ORIGIN });
  }

  const client = clientRef.current;

  const readLeaf = useCallback(
    async (root) => {
      setValue({ status: "loading", text: null, error: null });
      try {
        const response = await client.send(
          createRestconfGetRequest(leafPath, root),
        );
        const body = await response.json();
        const found = leafValue(body);
        setValue({
          status: "ok",
          text:
            found === undefined
              ? "(leaf not present in response)"
              : String(found),
          error: null,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const missing = /Instance does not exist|data-missing|404|409/i.test(
          message,
        );
        setValue({ status: "error", text: null, error: message, missing });
      }
    },
    [client],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const root = await discoverRestconfRoot({ baseUrl: ORIGIN });
        if (cancelled) return;
        setDiscovery({ status: "ok", root, error: null });
        await readLeaf(root);
      } catch (error) {
        if (!cancelled)
          setDiscovery({
            status: "error",
            root: null,
            error: error instanceof Error ? error.message : String(error),
          });
      }
    })();
    (async () => {
      try {
        const parsed = parseYang(LIBRARY[MODULE]);
        const loader = { loadModule: async (name) => LIBRARY[name] };
        const set = await resolveModuleSet([parsed], loader);
        const schema = compileYangModules(set);
        if (!cancelled)
          setCompile({ status: "ok", summary: summarize(schema), error: null });
      } catch (error) {
        if (!cancelled)
          setCompile({
            status: "error",
            summary: null,
            error: error instanceof Error ? error.message : String(error),
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [readLeaf]);

  const bootstrapPut = async (root, numeric) => {
    const response = await fetch(
      `${ORIGIN}${root}/data/${MODULE}:clixon-config`,
      {
        method: "PUT",
        headers: { "content-type": "application/yang-data+json" },
        body: JSON.stringify({
          "clixon-config:clixon-config": {
            CLICON_BACKEND_PIDFILE: "/tmp/backend.pid",
            CLICON_SOCK: "/tmp/backend.sock",
            CLICON_XMLDB_DIR: "/datastore",
            [LEAF]: numeric,
          },
        }),
      },
    );
    if (!response.ok) {
      const detail = await response.text().catch(() => "");
      throw new Error(
        `PUT bootstrap answered ${response.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
      );
    }
  };

  const applyPatch = async (event) => {
    event.preventDefault();
    const raw = draft.trim();
    const numeric = Number(raw);
    if (!raw || !Number.isInteger(numeric) || busy) return;
    setBusy("patch");
    setPatch(null);
    try {
      const root = discovery.root ?? "/restconf";
      if (value.missing) {
        await bootstrapPut(root, numeric);
        setPatch({ action: "bootstrap", status: "sent", value: numeric });
      } else {
        await client.send(
          createRestconfUpdateRequest(
            leafPath,
            { module: MODULE, name: LEAF, data: numeric },
            root,
          ),
        );
        setPatch({ action: "patch", status: "sent", value: numeric });
      }
      await readLeaf(root);
    } catch (error) {
      setPatch({
        action: value.missing ? "bootstrap" : "patch",
        status: null,
        value: numeric,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <header>
        <h1>Clixon · clixon-config</h1>
        <p className="sub">
          A real RESTCONF server (clicon/clixon 7.9.0) serving its own library —
          the deb ships no demo model, so the site edits one safe leaf of the
          server&apos;s own configuration.
        </p>
      </header>

      <h2>Discovery</h2>
      <div className="card">
        {discovery.status === "loading" && (
          <span className="muted">probing .well-known/host-meta…</span>
        )}
        {discovery.status === "ok" && (
          <span>
            restconf root: <code>{discovery.root}</code>
          </span>
        )}
        {discovery.status === "error" && (
          <span className="err">discovery failed: {discovery.error}</span>
        )}
      </div>

      <h2>Schema (embedded library, compiled in the browser)</h2>
      <div className="card">
        {compile.status === "loading" && (
          <span className="muted">parsing and compiling…</span>
        )}
        {compile.status === "ok" && compile.summary && (
          <span>
            <code>{MODULE}</code> — {compile.summary.containers} containers ·{" "}
            {compile.summary.lists} lists · {compile.summary.leaves} leaves
          </span>
        )}
        {compile.status === "error" && (
          <span className="err">compile failed: {compile.error}</span>
        )}
      </div>

      <h2>Read · {LEAF}</h2>
      <div className="card">
        {value.status === "loading" && <span className="muted">reading…</span>}
        {value.status === "ok" && (
          <span>
            current value: <code>{value.text}</code>
          </span>
        )}
        {value.status === "error" && (
          <span className="err">
            read failed: {value.error}
            {value.missing && (
              <span className="muted">
                {" "}
                — instance does not exist yet; the edit button will bootstrap it
                with a PUT
              </span>
            )}
          </span>
        )}
      </div>

      <h2>Edit · {LEAF}</h2>
      <div className="card">
        <form className="add" onSubmit={applyPatch}>
          <input
            type="text"
            inputMode="numeric"
            placeholder="new integer value"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={busy !== null}
          />
          <button type="submit" disabled={busy !== null || !draft.trim()}>
            {busy === "patch" ? "patching…" : "patch leaf"}
          </button>
        </form>
        {patch && (
          <p className={patch.error ? "err" : "ok"}>
            {patch.error
              ? `${patch.action} failed: ${patch.error}`
              : patch.action === "bootstrap"
                ? `bootstrap PUT sent — re-read above (mandatory leaves + ${LEAF})`
                : `patch sent — re-read above (config may apply at startup, not live)`}
          </p>
        )}
      </div>

      <h2>Recorded gaps (clixon 7.9.0)</h2>
      <div className="card gap">
        <ul>
          <li>
            The deb ships no demo model — the site edits the server&apos;s own
            library leaf (<code>{LEAF}</code>, CLI tab mode), never a demo
            dataset.
          </li>
          <li>
            Stage 12 record: <code>fields</code> honored (projected key
            returned), <code>depth</code> NOT honored (<code>?depth=1</code> →
            404, <code>?depth=2</code> → empty container,{" "}
            <code>?depth=unbounded</code> → full).
          </li>
          <li>XML flavor answered ✓ (Stage 12).</li>
          <li>
            The leaf instance does not exist at startup — RFC 8040 §4.6 refuses
            a PATCH on a missing instance, so the site bootstraps once with a
            raw PUT carrying the three mandatory leaves (
            <code>CLICON_BACKEND_PIDFILE</code>, <code>CLICON_SOCK</code>,{" "}
            <code>CLICON_XMLDB_DIR</code>) plus the demo leaf, then PATCHes
            thereafter.
          </li>
          <li>
            Leaf edits answer on the wire; whether the running server applies
            them live is recorded honestly — config is typically
            startup-applied.
          </li>
        </ul>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
