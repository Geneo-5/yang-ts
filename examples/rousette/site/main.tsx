import { useCallback, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  createFormModel,
  discoverRestconfRoot,
  createFetchEventSource,
} from "../../../src/index.ts";
import { YangField } from "../../../src/react/field.ts";
import embeddedOvenYang from "./yang/oven.yang";

const MODULE = "oven";
const ORIGIN = window.location.origin;

function featuresOf(schema) {
  const features = [];
  for (const mod of [...schema.modules, ...schema.submodules]) {
    for (const child of mod.children ?? []) {
      if (child.keyword !== "feature") {
        continue;
      }
      const description = (child.children ?? []).find(
        (statement) => statement.keyword === "description",
      )?.argument;
      features.push({
        module: mod.argument,
        name: child.argument,
        description,
      });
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

async function compileOven(text) {
  const parsed = parseYang(text);
  const set = await resolveModuleSet([parsed], {
    loadModule: async () => undefined,
  });
  const schema = compileYangModules(set);
  const model = createFormModel(schema, { module: MODULE });
  return {
    schema,
    model,
    features: featuresOf(schema),
    counts: countNodes(schema),
  };
}

function notificationFromFrame(data) {
  try {
    const parsed = JSON.parse(data);
    const notification = parsed?.["ietf-restconf:notification"];
    if (!notification) {
      return null;
    }
    const { eventTime, ...rest } = notification;
    return { eventTime, body: rest };
  } catch {
    return null;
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
    error: null,
  });
  useEffect(() => {
    if (!root) {
      return undefined;
    }
    let cancelled = false;
    (async () => {
      let text = embeddedOvenYang;
      let source = "embedded copy (site/yang/oven.yang)";
      try {
        const response = await fetch(`${ORIGIN}/yang/${MODULE}@2018-01-19`);
        if (response.ok) {
          text = await response.text();
          source = `live (/yang/${MODULE}@2018-01-19)`;
        }
      } catch {
        /* fall back to the embedded copy */
      }
      try {
        const compiled = await compileOven(text);
        if (!cancelled) {
          setCompile({
            status: "ok",
            source,
            model: compiled.model,
            features: compiled.features,
            counts: compiled.counts,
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

function unwrapOven(data) {
  if (!data || typeof data !== "object") {
    return undefined;
  }
  return data.oven ?? data[`${MODULE}:oven`] ?? data;
}

function useOven(root) {
  const [oven, setOven] = useState({ status: "idle", data: null, error: null });
  const refresh = useCallback(async () => {
    if (!root) {
      return;
    }
    setOven((previous) => ({ ...previous, status: "loading" }));
    try {
      const response = await fetch(
        `${ORIGIN}${root}/ds/ietf-datastores:running/${MODULE}:oven`,
      );
      if (!response.ok) {
        throw new Error(`GET answered ${response.status}`);
      }
      const data = unwrapOven(await response.json());
      setOven({ status: "ok", data, error: null });
    } catch (error) {
      setOven({
        status: "error",
        data: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [root]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { oven, refresh };
}

function useOvenState(root) {
  const [state, setState] = useState({ status: "idle", data: null, error: null });
  const refresh = useCallback(async () => {
    if (!root) {
      return;
    }
    try {
      const response = await fetch(`${ORIGIN}${root}/data/${MODULE}:oven-state`);
      if (!response.ok) {
        throw new Error(`GET answered ${response.status}`);
      }
      const data = await response.json();
      setState({
        status: "ok",
        data: data?.[`${MODULE}:oven-state`] ?? data,
        error: null,
      });
    } catch (error) {
      setState({
        status: "error",
        data: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [root]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { state, refresh: refresh };
}

function useNotifications() {
  const [frames, setFrames] = useState([]);
  const [status, setStatus] = useState("connecting");
  useEffect(() => {
    const source = createFetchEventSource({
      url: `${ORIGIN}/streams/NETCONF/JSON`,
      headers: { Accept: "text/event-stream" },
    });
    source.onopen = () => setStatus("open");
    source.onmessage = (message) => {
      const parsed = notificationFromFrame(message.data);
      if (!parsed) {
        return;
      }
      setFrames((previous) =>
        [{ ...parsed, at: Date.now() }, ...previous].slice(0, 50),
      );
    };
    source.onerror = () => setStatus("reconnecting");
    return () => source.close();
  }, []);
  return { frames, status };
}

function DiscoveryCard({ discovery, features }) {
  return (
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
            <tr>
              <td>
                <code>oven.yang</code>
              </td>
              <td>
                {features.length === 0 ? (
                  <span className="muted">none declared</span>
                ) : (
                  features.map((feature) => (
                    <span key={feature.name} className="feature">
                      <code>{feature.name}</code>
                      {feature.description ? ` — ${feature.description}` : ""}
                    </span>
                  ))
                )}
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function SchemaCard({ compile }) {
  return (
    <div className="card">
      {compile.status === "loading" && (
        <span className="muted">fetching and compiling…</span>
      )}
      {compile.status === "ok" && compile.counts && (
        <>
          <p>
            <code>{MODULE}</code> — {compile.counts.leaves} leaves ·{" "}
            {compile.counts.containers} containers · {compile.counts.rpcs} rpc ·{" "}
            {compile.counts.notifications} notification · completeness{" "}
            <code>{compile.model.completeness}</code>
          </p>
          <p className="muted">source: {compile.source}</p>
        </>
      )}
      {compile.status === "error" && (
        <span className="err">compile failed: {compile.error}</span>
      )}
    </div>
  );
}

function OvenReadCard({ oven }) {
  return (
    <div className="card">
      {oven.status === "loading" && <span className="muted">reading…</span>}
      {oven.status === "ok" && oven.data && (
        <p>
          <strong>turned-on</strong>:{" "}
          <code>{String(oven.data["turned-on"])}</code> ·{" "}
          <strong>temperature</strong>: <code>{oven.data.temperature}</code>
        </p>
      )}
      {oven.status === "error" && (
        <span className="err">read failed: {oven.error}</span>
      )}
    </div>
  );
}

function OvenStateCard({ model, state }) {
  if (state.status === "error") {
    return (
      <div className="card">
        <span className="err">state read failed: {state.error}</span>
      </div>
    );
  }
  const data = state.data ?? {};
  return (
    <div className="card">
      {state.status === "idle" && <span className="muted">reading…</span>}
      <label className="field-label" htmlFor="oven-state-temperature">
        temperature (config false — rendered read-only from the model)
      </label>
      <YangField
        model={model}
        path="/oven-state/temperature"
        name="oven-state-temperature"
        value={data.temperature}
        onChange={() => {}}
      />
      <label className="field-label" htmlFor="oven-state-food-inside">
        food-inside (config false — rendered read-only from the model)
      </label>
      <YangField
        model={model}
        path="/oven-state/food-inside"
        name="oven-state-food-inside"
        value={data["food-inside"]}
        onChange={() => {}}
      />
    </div>
  );
}

function NotificationCard({ frames, status }) {
  return (
    <div className="card">
      <p className="muted">
        stream: <code>/streams/NETCONF/JSON</code> · {status}
      </p>
      <ul className="notification-log">
        {frames.length === 0 && (
          <li className="muted">no notifications yet — the oven emits oven-ready</li>
        )}
        {frames.map((frame, index) => (
          <li key={`${frame.at}-${index}`}>
            <code>{Object.keys(frame.body ?? {}).join(", ") || "?"}</code>{" "}
            <span className="muted">{frame.eventTime ?? ""}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function GapsCard() {
  return (
    <div className="card gap">
      <ul>
        <li>
          Anonymous access is read-only by rousette&apos;s opinionated policy:
          the site can discover, compile, read config/state and subscribe to
          notifications — PATCH and RPCs are recorded gaps (the anonymous rule
          set permits <code>read</code> and <code>establish-subscription</code>
          only).
        </li>
        <li>
          Transport divergence: rousette speaks cleartext HTTP/2 only — Caddy
          translates browser HTTP/1.1 into h2c (see the README).
        </li>
        <li>
          The schema is served from the YANG Library at{" "}
          <code>/yang/oven@2018-01-19</code> — bare{" "}
          <code>/yang/oven</code> answers 404 for every module ( revision-qualified
          URLs only), not under <code>/restconf/schema/</code>.
        </li>
        <li>
          Config reads go through the NMDA datastore grammar —{" "}
          <code>/restconf/ds/ietf-datastores:running/oven:oven</code> — while state
          reads stay on the plain operational path{" "}
          <code>/restconf/data/oven:oven-state</code>.
        </li>
        <li>
          oven-state is <code>config false</code> — it lives in the operational
          datastore and is populated by the device, so the anonymous site sees an
          empty tree unless something writes it (RPCs are exec-denied).
        </li>
        <li>
          oven-ready only fires from the insert-food RPC, which anonymous access
          cannot exec — the stream connects (200, <code>text/event-stream</code>)
          but stays silent in this demo.
        </li>
        <li>
          Notifications stream at <code>/streams/NETCONF/JSON</code> — the
          envelope wraps the notification tree in{" "}
          <code>ietf-restconf:notification</code> with an <code>eventTime</code>.
        </li>
      </ul>
    </div>
  );
}

function App() {
  const discovery = useDiscovery();
  const root = discovery.root ?? "/restconf";
  const compile = useCompile(root);
  const { oven } = useOven(root);
  const { state } = useOvenState(root);
  const { frames, status: notificationStatus } = useNotifications();
  return (
    <>
      <header>
        <h1>Rousette · oven</h1>
        <p className="sub">
          A real RESTCONF server (CESNET/rousette, oven.yang) — the model is
          served live from the YANG Library at <code>/yang/oven</code> and
          compiled in the browser to drive read-only state fields.
        </p>
      </header>

      <h2>Discovery</h2>
      <DiscoveryCard discovery={discovery} features={compile.features} />

      <h2>Schema (served live, compiled in the browser)</h2>
      <SchemaCard compile={compile} />

      <h2>Read · oven (config)</h2>
      <OvenReadCard oven={oven} />

      <h2>State · oven-state (rendered read-only from the model)</h2>
      <OvenStateCard model={compile.model} state={state} />

      <h2>Notifications (live SSE)</h2>
      <NotificationCard frames={frames} status={notificationStatus} />

      <h2>Recorded gaps (rousette, oven demo)</h2>
      <GapsCard />
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
