import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  discoverRestconfRoot,
  createRestconfClient,
  createRestconfGetRequest,
  createRestconfAddRequest,
  createRestconfDeleteRequest,
} from "../../../src/index.ts";
import modelSource from "./yang/example-jukebox@2016-08-15.yang";

const MODULE = "example-jukebox";
const RUNNING_ROOT = "/restconf_running"; // container reads crash staging — recorded gap
const WRITE_ROOT = "/restconf";
const ORIGIN = window.location.origin;

const libraryPath = [
  { module: MODULE, name: "jukebox" },
  { module: MODULE, name: "library" },
];

function artistPath(name) {
  return [
    ...libraryPath,
    { module: MODULE, name: "artist", keys: [{ name: "name", value: name }] },
  ];
}

async function commitStaging() {
  const response = await fetch(
    `${ORIGIN}/restconf/operations/jetconf:conf-commit`,
    {
      method: "POST",
      headers: { accept: "application/yang-data+json" },
    },
  );
  return { status: response.status };
}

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
  return { containers, lists, leaves, operations: schema.operations.length };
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
  const [check, setCheck] = useState({
    status: "idle",
    name: null,
    found: null,
    error: null,
  });
  const [newName, setNewName] = useState("");
  const [checkName, setCheckName] = useState("");
  const [busy, setBusy] = useState(null);
  const [commit, setCommit] = useState(null);
  const clientRef = useRef(null);

  if (!clientRef.current) {
    clientRef.current = createRestconfClient({ baseUrl: ORIGIN });
  }

  const client = clientRef.current;

  const checkArtist = useCallback(
    async (name) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      setCheck({ status: "loading", name: trimmed, found: null, error: null });
      try {
        const response = await client.send(
          createRestconfGetRequest(artistPath(trimmed), RUNNING_ROOT),
        );
        const body = await response.json();
        const entries =
          body && typeof body === "object"
            ? body[`${MODULE}:artist`]
            : undefined;
        const found = Array.isArray(entries) && entries.length > 0;
        setCheck({ status: "ok", name: trimmed, found, error: null });
      } catch (error) {
        if (error && error.status === 404) {
          setCheck({ status: "ok", name: trimmed, found: false, error: null });
        } else {
          setCheck({
            status: "error",
            name: trimmed,
            found: null,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    },
    [client],
  );

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const root = await discoverRestconfRoot({ baseUrl: ORIGIN });
        if (!cancelled) setDiscovery({ status: "ok", root, error: null });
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
        const parsed = parseYang(modelSource);
        const set = await resolveModuleSet([parsed], async () => undefined);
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
  }, []);

  const addArtist = async (event) => {
    event.preventDefault();
    const name = newName.trim();
    if (!name || busy) return;
    setBusy("add");
    setCommit(null);
    try {
      await client.send(
        createRestconfAddRequest(
          libraryPath,
          { module: MODULE, name: "artist", data: { name } },
          WRITE_ROOT,
        ),
      );
      const result = await commitStaging();
      setCommit({ action: "add", status: result.status, name });
      setNewName("");
    } catch (error) {
      setCommit({
        action: "add",
        status: null,
        name,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(null);
    }
  };

  const deleteArtist = async (name) => {
    const trimmed = name.trim();
    if (!trimmed || busy) return;
    setBusy(trimmed);
    setCommit(null);
    try {
      await client.send(
        createRestconfDeleteRequest(artistPath(trimmed), WRITE_ROOT),
      );
      const result = await commitStaging();
      setCommit({ action: "delete", status: result.status, name: trimmed });
    } catch (error) {
      setCommit({
        action: "delete",
        status: null,
        name: trimmed,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <header>
        <h1>Jetconf · example-jukebox</h1>
        <p className="sub">
          A real RESTCONF server (CZ-NIC jetconf 0.3.6) serving the pinned{" "}
          <code>example-jukebox</code> model — writes staged then committed,
          reads from the running datastore.
        </p>
      </header>

      <h2>Discovery</h2>
      <div className="card">
        {discovery.status === "loading" && (
          <span className="muted">probing .well-known/host-meta…</span>
        )}
        {discovery.status === "ok" && (
          <span>
            restconf root: <code>{discovery.root}</code>{" "}
            <span className="muted">
              (host-meta answered 404 — fallback, recorded)
            </span>
          </span>
        )}
        {discovery.status === "error" && (
          <span className="err">discovery failed: {discovery.error}</span>
        )}
      </div>

      <h2>Schema (embedded, compiled in the browser)</h2>
      <div className="card">
        {compile.status === "loading" && (
          <span className="muted">parsing and compiling…</span>
        )}
        {compile.status === "ok" && compile.summary && (
          <span>
            <code>{MODULE}</code> — {compile.summary.containers} containers ·{" "}
            {compile.summary.lists} lists · {compile.summary.leaves} leaves ·{" "}
            {compile.summary.operations} RPCs
          </span>
        )}
        {compile.status === "error" && (
          <span className="err">compile failed: {compile.error}</span>
        )}
      </div>

      <h2>Add an artist</h2>
      <div className="card">
        <form className="add" onSubmit={addArtist}>
          <input
            type="text"
            placeholder="new artist name"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            disabled={busy !== null}
          />
          <button type="submit" disabled={busy !== null || !newName.trim()}>
            {busy === "add" ? "adding…" : "add artist"}
          </button>
        </form>
      </div>

      <h2>Check / delete an artist</h2>
      <div className="card">
        <form
          className="add"
          onSubmit={(event) => {
            event.preventDefault();
            checkArtist(checkName);
          }}
        >
          <input
            type="text"
            placeholder="artist name"
            value={checkName}
            onChange={(event) => setCheckName(event.target.value)}
            disabled={busy !== null}
          />
          <button
            type="submit"
            className="ghost"
            disabled={busy !== null || !checkName.trim()}
          >
            {check.status === "loading" ? "checking…" : "check"}
          </button>
          <button
            type="button"
            className="danger"
            disabled={busy !== null || !checkName.trim()}
            onClick={() => deleteArtist(checkName)}
          >
            {busy === checkName.trim() ? "deleting…" : "delete"}
          </button>
        </form>
        {check.status === "ok" && (
          <p className={check.found ? "ok" : "muted"}>
            {check.found
              ? `"${check.name}" exists in the running datastore`
              : `"${check.name}" not found`}
          </p>
        )}
        {check.status === "error" && (
          <p className="err">check failed: {check.error}</p>
        )}
      </div>

      {commit && (
        <div className="card">
          <p className={commit.error ? "err" : "ok"}>
            {commit.error
              ? `${commit.action} failed: ${commit.error}`
              : `${commit.action} "${commit.name}" → conf-commit answered ${commit.status}`}
          </p>
        </div>
      )}

      <h2>Recorded gaps (jetconf 0.3.6)</h2>
      <div className="card gap">
        <ul>
          <li>
            Container-level reads crash (AttributeError in node_get_ii) —
            staging and running paths — so artists are checked per entry, never
            listed.
          </li>
          <li>
            Schema is not served over RESTCONF (404 on all paths) — the model is
            embedded and compiled in the page instead.
          </li>
          <li>
            host-meta answers 404 — discovery falls back to{" "}
            <code>/restconf</code>.
          </li>
          <li>
            <code>conf-start</code> answers 400 operation-not-supported — writes
            commit via <code>jetconf:conf-commit</code> only.
          </li>
        </ul>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
