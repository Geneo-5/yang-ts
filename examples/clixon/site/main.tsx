import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  createFormModel,
  discoverRestconfRoot,
  createRestconfClient,
  createRestconfGetRequest,
  createRestconfUpdateRequest,
} from "../../../src/index.ts";
import { YangField } from "../../../src/react/field.ts";
import { LIBRARY } from "./yang/library.ts";

const MODULE = "clixon-config";
const CONTAINER = "clixon-config";
const ORIGIN = window.location.origin;

const BOOTSTRAP_VALUES = {
  CLICON_BACKEND_PIDFILE: "/tmp/backend.pid",
  CLICON_SOCK: "/tmp/backend.sock",
  CLICON_XMLDB_DIR: "/datastore",
};
const DEMO_LEAVES = [
  { name: "CLICON_CLI_TAB_MODE" },
  { name: "CLICON_EVENT_SELECT" },
  { name: "CLICON_LOG_STRING_LIMIT" },
  { name: "CLICON_CLI_LINESCROLLING" },
  { name: "CLICON_VALIDATE_TARGET_STATE" },
  { name: "CLICON_NACM_AUTOCLI" },
];

const containerPath = [{ module: MODULE, name: CONTAINER }];

function leafPath(name) {
  return [...containerPath, { module: MODULE, name }];
}

function featuresOf(schema) {
  const features = [];
  for (const mod of [...schema.modules, ...schema.submodules]) {
    const declared = [];
    for (const child of mod.children ?? []) {
      if (child.keyword !== "feature") {
        continue;
      }
      const description = (child.children ?? []).find(
        (statement) => statement.keyword === "description",
      )?.argument;
      declared.push({ name: child.argument, description });
    }
    if (declared.length > 0) {
      features.push({ module: mod.argument, features: declared });
    }
  }
  return features;
}

function countNodes(schema) {
  const counts = {
    containers: 0,
    lists: 0,
    leaves: 0,
    rpcs: 0,
    notifications: 0,
  };
  const walk = (node) => {
    if (node.kind === "container") {
      counts.containers += 1;
    }
    if (node.kind === "list") {
      counts.lists += 1;
    }
    if (node.kind === "leaf" || node.kind === "leaf-list") {
      counts.leaves += 1;
    }
    for (const child of node.children ?? []) {
      walk(child);
    }
  };
  for (const root of schema.roots) {
    walk(root);
  }
  for (const operation of schema.operations) {
    if (operation.kind === "notification") {
      counts.notifications += 1;
    } else {
      counts.rpcs += 1;
    }
  }
  return counts;
}

async function compileLibrary(text) {
  const parsed = parseYang(text);
  const loader = { loadModule: async (name) => LIBRARY[name] };
  const set = await resolveModuleSet([parsed], loader);
  const schema = compileYangModules(set);
  const model = createFormModel(schema, {
    modules: set.modules,
    module: MODULE,
  });
  return {
    schema,
    model,
    features: featuresOf(schema),
    counts: countNodes(schema),
  };
}

function fieldPath(model, name) {
  return model?.fields.find((field) => field.path === `/${CONTAINER}/${name}`)
    ?.path;
}

function fieldDefault(model, name) {
  const field = model?.fields.find(
    (candidate) => candidate.path === `/${CONTAINER}/${name}`,
  );
  if (!field?.defaultValue) {
    return undefined;
  }
  if (field.yangType === "boolean") {
    return field.defaultValue === "true";
  }
  if (/^(int|uint|decimal|number|float|double)/.test(field.yangType)) {
    const parsed = Number(field.defaultValue);
    return Number.isNaN(parsed) ? undefined : parsed;
  }
  return field.defaultValue;
}

function leafValue(body, name) {
  if (!body || typeof body !== "object") {
    return undefined;
  }
  for (const [member, value] of Object.entries(body)) {
    const local = member.includes(":")
      ? member.slice(member.indexOf(":") + 1)
      : member;
    if (
      local === name &&
      (typeof value === "number" ||
        typeof value === "boolean" ||
        typeof value === "string")
    ) {
      return value;
    }
    if (
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      name in value
    ) {
      return value[name];
    }
  }
  return undefined;
}

async function bootstrapPut(root, values) {
  const response = await fetch(`${ORIGIN}${root}/data/${MODULE}:${CONTAINER}`, {
    method: "PUT",
    headers: { "content-type": "application/yang-data+json" },
    body: JSON.stringify({
      "clixon-config:clixon-config": values,
    }),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => "");
    throw new Error(
      `PUT bootstrap answered ${response.status}${detail ? ` — ${detail.slice(0, 200)}` : ""}`,
    );
  }
}

function useDiscovery() {
  const [discovery, setDiscovery] = useState({
    status: "loading",
    root: null,
    error: null,
  });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const root = await discoverRestconfRoot({ baseUrl: ORIGIN });
        if (!cancelled) {
          setDiscovery({ status: "ok", root, error: null });
        }
      } catch (error) {
        if (!cancelled) {
          setDiscovery({
            status: "error",
            root: "/restconf",
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);
  return discovery;
}

function useCompile(root) {
  const [compile, setCompile] = useState({
    status: "loading",
    source: null,
    model: null,
    features: [],
    counts: null,
    completeness: null,
    error: null,
  });
  useEffect(() => {
    if (!root) {
      return undefined;
    }
    let cancelled = false;
    (async () => {
      let text = LIBRARY[MODULE];
      let source = "embedded copy (site/yang/)";
      try {
        const response = await fetch(
          `${ORIGIN}${root}/schema/clixon-config.yang`,
        );
        if (response.ok) {
          text = await response.text();
          source = "live (/restconf/schema/clixon-config.yang)";
        }
      } catch {
        /* fall back to the embedded copy */
      }
      try {
        const compiled = await compileLibrary(text);
        if (!cancelled) {
          setCompile({
            status: "ok",
            source,
            model: compiled.model,
            features: compiled.features,
            counts: compiled.counts,
            completeness: compiled.model.completeness,
            error: null,
          });
        }
      } catch (error) {
        if (!cancelled) {
          setCompile({
            status: "error",
            source: null,
            model: null,
            features: [],
            counts: null,
            completeness: null,
            error: error instanceof Error ? error.message : String(error),
          });
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [root]);
  return compile;
}

function App() {
  const discovery = useDiscovery();
  const root = discovery.root;
  const compile = useCompile(root);
  const [values, setValues] = useState({});
  const [draft, setDraft] = useState({});
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const clientRef = useRef(null);

  if (!clientRef.current) {
    clientRef.current = createRestconfClient({ baseUrl: ORIGIN });
  }
  const client = clientRef.current;

  const readAll = useCallback(
    async (restconfRoot) => {
      const next = {};
      for (const leaf of DEMO_LEAVES) {
        try {
          const response = await client.send(
            createRestconfGetRequest(leafPath(leaf.name), restconfRoot),
          );
          const body = await response.json();
          next[leaf.name] = {
            status: "ok",
            value: leafValue(body, leaf.name),
            error: null,
            missing: false,
          };
        } catch (error) {
          const message =
            error instanceof Error ? error.message : String(error);
          const missing = /Instance does not exist|data-missing|404|409/i.test(
            message,
          );
          next[leaf.name] = {
            status: "error",
            value: undefined,
            error: message,
            missing,
          };
        }
      }
      setValues(next);
    },
    [client],
  );

  useEffect(() => {
    if (!root) {
      return;
    }
    void readAll(root);
  }, [root, readAll]);

  const changedLeaves = DEMO_LEAVES.filter((leaf) => {
    const drafted = draft[leaf.name];
    if (drafted === undefined) {
      return false;
    }
    return drafted !== values[leaf.name]?.value;
  });
  const anyMissing = DEMO_LEAVES.some((leaf) => values[leaf.name]?.missing);

  const apply = async () => {
    if (busy || changedLeaves.length === 0) {
      return;
    }
    setBusy(true);
    setOutcome(null);
    try {
      if (anyMissing) {
        const merged = { ...BOOTSTRAP_VALUES };
        for (const leaf of DEMO_LEAVES) {
          const drafted = draft[leaf.name];
          if (drafted !== undefined) {
            merged[leaf.name] = drafted;
            continue;
          }
          const read = values[leaf.name]?.value;
          if (read !== undefined) {
            merged[leaf.name] = read;
            continue;
          }
          const fallback = fieldDefault(model, leaf.name);
          if (fallback !== undefined) {
            merged[leaf.name] = fallback;
          }
        }
        await bootstrapPut(root, merged);
        setOutcome({ action: "bootstrap", error: null });
      } else {
        for (const leaf of changedLeaves) {
          await client.send(
            createRestconfUpdateRequest(
              leafPath(leaf.name),
              { module: MODULE, name: leaf.name, data: draft[leaf.name] },
              root,
            ),
          );
        }
        setOutcome({
          action: "patch",
          count: changedLeaves.length,
          error: null,
        });
      }
      setDraft({});
      await readAll(root);
    } catch (error) {
      setOutcome({
        action: anyMissing ? "bootstrap" : "patch",
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(false);
    }
  };

  const model = compile.model;

  return (
    <>
      <header>
        <h1>Clixon · clixon-config</h1>
        <p className="sub">
          A real RESTCONF server (clicon/clixon 7.9.0) serving its own library —
          the deb ships no demo model, so the site edits safe leaves of the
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
          <span className="err">
            discovery fell back to <code>{discovery.root}</code>:{" "}
            {discovery.error}
          </span>
        )}
        <div className="yang-scroll">
          <table className="yang-table">
            <thead>
              <tr>
                <th>yang</th>
                <th>features</th>
              </tr>
            </thead>
            <tbody>
              {compile.status === "ok" &&
                compile.features.map((entry) => (
                  <tr key={entry.module}>
                    <td>
                      <code>{entry.module}.yang</code>
                    </td>
                    <td>
                      {entry.features.map((feature) => (
                        <span key={feature.name} className="feature">
                          <code>{feature.name}</code>
                          {feature.description
                            ? ` — ${feature.description}`
                            : ""}
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              {compile.status === "loading" && (
                <tr>
                  <td colSpan={2} className="muted">
                    compiling embedded library…
                  </td>
                </tr>
              )}
              {compile.status === "error" && (
                <tr>
                  <td colSpan={2} className="err">
                    compile failed: {compile.error}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <h2>Schema (embedded library, compiled in the browser)</h2>
      <div className="card">
        {compile.status === "loading" && (
          <span className="muted">parsing and compiling…</span>
        )}
        {compile.status === "ok" && compile.counts && (
          <>
            <p>
              <code>{MODULE}</code> — {compile.counts.containers} containers ·{" "}
              {compile.counts.lists} lists · {compile.counts.leaves} leaves ·{" "}
              {compile.counts.rpcs} rpc · completeness{" "}
              <code>{compile.completeness}</code>
            </p>
            <p className="muted">source: {compile.source}</p>
          </>
        )}
        {compile.status === "error" && (
          <span className="err">compile failed: {compile.error}</span>
        )}
      </div>

      <h2>Read · safe leaves</h2>
      <div className="card">
        <table className="yang-table">
          <thead>
            <tr>
              <th>leaf</th>
              <th>value</th>
            </tr>
          </thead>
          <tbody>
            {DEMO_LEAVES.map((leaf) => {
              const entry = values[leaf.name];
              return (
                <tr key={leaf.name}>
                  <td>
                    <code>{leaf.name}</code>
                  </td>
                  <td>
                    {!entry || entry.status === "loading" ? (
                      <span className="muted">reading…</span>
                    ) : entry.status === "ok" ? (
                      <code>{String(entry.value)}</code>
                    ) : entry.missing ? (
                      <span className="muted">instance does not exist yet</span>
                    ) : (
                      <span className="err">{entry.error}</span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <h2>Edit · safe leaves (generated from the yang)</h2>
      <div className="card">
        {model &&
          DEMO_LEAVES.map((leaf) => (
            <div className="field" key={leaf.name}>
              <YangField
                model={model}
                path={fieldPath(model, leaf.name)}
                name={`leaf-${leaf.name}`}
                value={draft[leaf.name] ?? values[leaf.name]?.value}
                onChange={(next) =>
                  setDraft((previous) => ({ ...previous, [leaf.name]: next }))
                }
              />
            </div>
          ))}
        {!model && (
          <span className="muted">waiting for the compiled model…</span>
        )}
        <button
          type="button"
          onClick={apply}
          disabled={busy || changedLeaves.length === 0}
        >
          {busy
            ? "applying…"
            : anyMissing
              ? "bootstrap instance (PUT)"
              : "patch changed leaves"}
        </button>
        {outcome && (
          <p className={outcome.error ? "err" : "ok"}>
            {outcome.error
              ? `${outcome.action} failed: ${outcome.error}`
              : outcome.action === "bootstrap"
                ? "bootstrap PUT sent — mandatory leaves + demo leaves; re-read above"
                : `${outcome.count ?? 0} leaf patch(es) sent — re-read above (config may apply at startup, not live)`}
          </p>
        )}
      </div>

      <h2>Recorded gaps (clixon 7.9.0)</h2>
      <div className="card gap">
        <ul>
          <li>
            The deb ships no demo model — the site edits safe leaves of the
            server&apos;s own library (<code>clixon-config</code>), never a demo
            dataset.
          </li>
          <li>
            Stage 12 record: <code>fields</code> honored (projected key
            returned), <code>depth</code> NOT honored (<code>?depth=1</code> →
            404, <code>?depth=2</code> → empty container,{" "}
            <code>?depth=unbounded</code> → full). XML flavor answered ✓ (Stage
            12).
          </li>
          <li>
            The leaf instance does not exist at startup — RFC 8040 §4.6 refuses
            a PATCH on a missing instance, so the site bootstraps once with a
            raw PUT carrying the three mandatory leaves (
            <code>CLICON_BACKEND_PIDFILE</code>, <code>CLICON_SOCK</code>,{" "}
            <code>CLICON_XMLDB_DIR</code>) plus the demo leaves, then PATCHes
            thereafter.
          </li>
          <li>
            RPCs exist in the library (<code>clixon-lib:debug</code>,{" "}
            <code>ping</code>, <code>stats</code>, <code>commit</code>,{" "}
            <code>process-control</code>, …) but are not offered — they are
            server-admin operations (process management, commit), not safe demo
            targets.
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
