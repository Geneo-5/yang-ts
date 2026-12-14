import { useCallback, useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  createFormModel,
  discoverRestconfRoot,
  createFetchEventSource,
  createRestconfDatastoreRequest,
  createRestconfRpcRequest,
} from "../../../src/index.ts";
import { YangField } from "../../../src/react/field.ts";
import embeddedOvenYang from "./yang/oven.yang";

const MODULE = "oven";
const ORIGIN = window.location.origin;
const RUNNING_DS = "ietf-datastores:running";
const SCHEMA_PATH = `/yang/${MODULE}@2018-01-19`;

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

function basicAuthHeader(credentials) {
  if (!credentials) {
    return {};
  }
  return {
    Authorization: `Basic ${btoa(`${credentials.username}:${credentials.password}`)}`,
  };
}

function useAuth() {
  const [credentials, setCredentials] = useState(null);
  const connect = useCallback((username, password) => {
    setCredentials({ username, password });
  }, []);
  const disconnect = useCallback(() => setCredentials(null), []);
  const header = useMemo(() => basicAuthHeader(credentials), [credentials]);
  return { credentials, connect, disconnect, header };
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

function useCompile(root, header) {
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
        const response = await fetch(`${ORIGIN}${SCHEMA_PATH}`, {
          headers: header,
        });
        if (response.ok) {
          text = await response.text();
          source = `live (${SCHEMA_PATH})`;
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
  }, [root, header]);
  return compile;
}

function unwrapOven(data) {
  if (!data || typeof data !== "object") {
    return undefined;
  }
  return data.oven ?? data[`${MODULE}:oven`] ?? data;
}

function useOven(root, header) {
  const [oven, setOven] = useState({ status: "idle", data: null, error: null });
  const refresh = useCallback(async () => {
    if (!root) {
      return;
    }
    setOven((previous) => ({ ...previous, status: "loading" }));
    try {
      const response = await fetch(
        `${ORIGIN}${root}/ds/${RUNNING_DS}/${MODULE}:oven`,
        { headers: header },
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
  }, [root, header]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { oven, refresh };
}

function useOvenState(root, header) {
  const [state, setState] = useState({
    status: "idle",
    data: null,
    error: null,
  });
  const refresh = useCallback(async () => {
    if (!root) {
      return;
    }
    try {
      const response = await fetch(
        `${ORIGIN}${root}/data/${MODULE}:oven-state`,
        {
          headers: header,
        },
      );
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
  }, [root, header]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(() => {
      void refresh();
    }, 1000);
    return () => clearInterval(timer);
  }, [refresh]);
  return { state, refresh: refresh };
}

function useNotifications(header) {
  const [frames, setFrames] = useState([]);
  const [status, setStatus] = useState("connecting");
  useEffect(() => {
    const source = createFetchEventSource({
      url: `${ORIGIN}/streams/NETCONF/JSON`,
      headers: { ...header, Accept: "text/event-stream" },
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
  }, [header]);
  return { frames, status };
}

async function patchOven(root, header, turnedOn, temperature) {
  const request = createRestconfDatastoreRequest(
    "PATCH",
    RUNNING_DS,
    [{ module: MODULE, name: "oven" }],
    {
      module: MODULE,
      name: "oven",
      data: { "turned-on": turnedOn, temperature },
    },
    undefined,
    root,
  );
  const response = await fetch(`${ORIGIN}${request.path}`, {
    method: request.method,
    headers: { ...request.headers, ...header },
    body: JSON.stringify(request.body),
  });
  if (!response.ok) {
    throw new Error(`PATCH answered ${response.status}`);
  }
}

async function invokeRpc(root, header, operation, input) {
  const request = createRestconfRpcRequest(operation, input, root);
  const response = await fetch(`${ORIGIN}${request.path}`, {
    method: request.method,
    headers: { ...request.headers, ...header },
    ...(request.body ? { body: JSON.stringify(request.body) } : {}),
  });
  const text = await response.text();
  return { status: response.status, ok: response.ok, text: text.slice(0, 400) };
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

function LoginCard({ credentials, onConnect, onDisconnect }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  if (credentials) {
    return (
      <div className="card">
        <span>
          signed in as <code>{credentials.username}</code> — RW sections
          unlocked
        </span>{" "}
        <button type="button" onClick={onDisconnect}>
          disconnect
        </button>
      </div>
    );
  }
  return (
    <div className="card">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (username && password) {
            onConnect(username, password);
          }
        }}
      >
        <label className="field-label" htmlFor="login-username">
          username
        </label>
        <input
          id="login-username"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoComplete="username"
        />
        <label className="field-label" htmlFor="login-password">
          password
        </label>
        <input
          id="login-password"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="current-password"
        />
        <button type="submit" disabled={!username || !password}>
          connect (Basic auth)
        </button>
      </form>
      <p className="muted">
        Demo-only account — see the README. Credentials live in page state only
        (session-only, never stored).
      </p>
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

function EditCard({ model, oven, root, header, onRefresh }) {
  const [turnedOn, setTurnedOn] = useState(undefined);
  const [temperature, setTemperature] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const data = oven?.data ?? {};
  const apply = async () => {
    if (busy || oven?.status !== "ok") {
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      await patchOven(
        root,
        header,
        turnedOn ?? Boolean(data["turned-on"]),
        temperature ?? data.temperature ?? 0,
      );
      setResult({ error: null });
      await onRefresh();
    } catch (error) {
      setResult({
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card">
      <label className="field-label" htmlFor="oven-turned-on">
        turned-on (generated from <code>/oven/turned-on</code>)
      </label>
      <YangField
        model={model}
        path="/oven/turned-on"
        name="oven-turned-on"
        value={turnedOn ?? Boolean(data["turned-on"])}
        onChange={setTurnedOn}
      />
      <label className="field-label" htmlFor="oven-temperature">
        temperature (generated from <code>/oven/temperature</code>)
      </label>
      <YangField
        model={model}
        path="/oven/temperature"
        name="oven-temperature"
        value={temperature ?? data.temperature ?? 0}
        onChange={setTemperature}
      />
      <button
        type="button"
        onClick={apply}
        disabled={busy || oven?.status !== "ok"}
      >
        {busy ? "patching…" : "patch oven"}
      </button>
      {result && (
        <p className={result.error ? "err" : "ok"}>
          {result.error
            ? `patch failed: ${result.error}`
            : "patch sent — re-read above"}
        </p>
      )}
    </div>
  );
}

function RpcCard({ model, root, header, onRefresh }) {
  const operations = model?.operations ?? [];
  const insertFood = operations.find(
    (operation) => operation.name === "insert-food",
  );
  const removeFood = operations.find(
    (operation) => operation.name === "remove-food",
  );
  const [time, setTime] = useState("now");
  const [busy, setBusy] = useState(null);
  const [outcomes, setOutcomes] = useState({});
  const invoke = async (operation, input) => {
    setBusy(operation.name);
    setOutcomes((previous) => ({ ...previous, [operation.name]: null }));
    try {
      const outcome = await invokeRpc(root, header, operation, input);
      setOutcomes((previous) => ({ ...previous, [operation.name]: outcome }));
      await onRefresh();
    } catch (error) {
      setOutcomes((previous) => ({
        ...previous,
        [operation.name]: {
          status: null,
          ok: false,
          text: error instanceof Error ? error.message : String(error),
        },
      }));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="card">
      {insertFood && (
        <>
          <label className="field-label" htmlFor="insert-food-time">
            insert-food · time (generated from{" "}
            <code>/insert-food/input/time</code>)
          </label>
          <YangField
            model={model}
            path={`/${insertFood.name}/input/time`}
            name="insert-food-time"
            value={time}
            onChange={setTime}
          />
          <button
            type="button"
            onClick={() => invoke(insertFood, { time })}
            disabled={busy !== null}
          >
            {busy === insertFood.name ? "sending…" : "send insert-food"}
          </button>
        </>
      )}
      {removeFood && (
        <>
          <label className="field-label">remove-food</label>
          <button
            type="button"
            onClick={() => invoke(removeFood, undefined)}
            disabled={busy !== null}
          >
            {busy === removeFood.name ? "sending…" : "send remove-food"}
          </button>
        </>
      )}
      {Object.entries(outcomes).map(
        ([name, outcome]) =>
          outcome && (
            <p key={name} className={outcome.ok ? "ok" : "err"}>
              <code>{name}</code> → {outcome.status ?? "—"} {outcome.text}
            </p>
          ),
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
          <li className="muted">
            no notifications yet — the oven emits oven-ready
          </li>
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

function GapsCard({ authenticated }) {
  return (
    <div className="card gap">
      <ul>
        <li>
          {authenticated
            ? "Authenticated (oven-admin, PAM): PATCH and RPCs are permitted by the oven-admins NACM rule-list."
            : "Anonymous access is read-only by rousette's opinionated policy: discovery, compile, reads and the notification stream — PATCH and RPCs stay locked until you connect."}
        </li>
        <li>
          Transport divergence: rousette speaks cleartext HTTP/2 only — Caddy
          translates browser HTTP/1.1 into h2c (see the README).
        </li>
        <li>
          The schema is served from the YANG Library at{" "}
          <code>{SCHEMA_PATH}</code> — bare <code>/yang/oven</code> answers 404
          for every module ( revision-qualified URLs only), not under{" "}
          <code>/restconf/schema/</code>.
        </li>
        <li>
          Config reads/writes go through the NMDA datastore grammar —{" "}
          <code>/restconf/ds/ietf-datastores:running/oven:oven</code> — while
          state reads stay on the plain operational path{" "}
          <code>/restconf/data/oven:oven-state</code>.
        </li>
        <li>
          oven-state is <code>config false</code> — it lives in the operational
          datastore and is populated by the device, so this demo sees an empty
          tree unless something writes it.
        </li>
        <li>
          RPCs execute against sysrepo, which has no device logic for{" "}
          <code>insert-food</code>/<code>remove-food</code> — expect a 204 or an
          honest error, not device behaviour. oven-ready likewise never fires
          device-side, so the stream stays silent.
        </li>
        <li>
          Notifications stream at <code>/streams/NETCONF/JSON</code> — the
          envelope wraps the notification tree in{" "}
          <code>ietf-restconf:notification</code> with an <code>eventTime</code>
          .
        </li>
      </ul>
    </div>
  );
}

function App() {
  const { credentials, connect, disconnect, header } = useAuth();
  const discovery = useDiscovery();
  const root = discovery.root ?? "/restconf";
  const compile = useCompile(root, header);
  const { oven, refresh: refreshOven } = useOven(root, header);
  const { state } = useOvenState(root, header);
  const { frames, status: notificationStatus } = useNotifications(header);
  return (
    <>
      <header>
        <h1>Rousette · oven</h1>
        <p className="sub">
          A real RESTCONF server (CESNET/rousette, oven.yang) — the model is
          served live from the YANG Library at <code>{SCHEMA_PATH}</code> and
          compiled in the browser to drive generated fields.{" "}
          {credentials
            ? "Connected — RW sections are unlocked."
            : "Anonymous — read-only."}
        </p>
      </header>

      <h2>Authentication</h2>
      <LoginCard
        credentials={credentials}
        onConnect={connect}
        onDisconnect={disconnect}
      />

      <h2>Discovery</h2>
      <DiscoveryCard discovery={discovery} features={compile.features} />

      <h2>Schema (served live, compiled in the browser)</h2>
      <SchemaCard compile={compile} />

      <h2>Read · oven (config)</h2>
      <OvenReadCard oven={oven} />

      {credentials && (
        <>
          <h2>Write · oven (PATCH merge)</h2>
          <EditCard
            model={compile.model}
            oven={oven}
            root={root}
            header={header}
            onRefresh={refreshOven}
          />

          <h2>RPCs · insert-food / remove-food</h2>
          <RpcCard
            model={compile.model}
            root={root}
            header={header}
            onRefresh={refreshOven}
          />
        </>
      )}

      <h2>
        State · oven-state (rendered read-only from the model){" "}
        <span className="live-hint">live · refreshes every second</span>
      </h2>
      <OvenStateCard model={compile.model} state={state} />

      <h2>Notifications (live SSE)</h2>
      <NotificationCard frames={frames} status={notificationStatus} />

      <h2>Recorded gaps (rousette, oven demo)</h2>
      <GapsCard authenticated={Boolean(credentials)} />
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
