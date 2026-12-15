import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  parseYang,
  resolveModuleSet,
  compileYangModules,
  createFormModel,
  discoverRestconfRoot,
  createRestconfClient,
  createRestconfRpcRequest,
  createRestconfActionRequest,
  createFetchEventSource,
} from "../../../src/index.ts";
import { YangField } from "../../../src/react/field.ts";
import embeddedCarYang from "./yang/car.yang";

const MODULE = "car";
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

async function compileCar(text) {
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
    return {
      eventTime: notification?.eventTime,
      event: notification?.event?.event,
    };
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
      let text = embeddedCarYang;
      let source = "embedded copy (site/yang/car.yang)";
      try {
        const response = await fetch(`${ORIGIN}${root}/schema/car.yang`);
        if (response.ok) {
          text = await response.text();
          source = "live (/restconf/schema/car.yang)";
        }
      } catch {
        /* fall back to the embedded copy */
      }
      try {
        const compiled = await compileCar(text);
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

function useCar(root) {
  const [car, setCar] = useState({ status: "idle", data: null, error: null });
  const refresh = useCallback(async () => {
    if (!root) {
      return;
    }
    setCar((previous) => ({ ...previous, status: "loading" }));
    try {
      const response = await fetch(`${ORIGIN}${root}/data/car`);
      if (!response.ok) {
        throw new Error(`GET answered ${response.status}`);
      }
      const data = await response.json();
      setCar({ status: "ok", data, error: null });
    } catch (error) {
      setCar({
        status: "error",
        data: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, [root]);
  useEffect(() => {
    void refresh();
  }, [refresh]);
  return { car, refresh };
}

function useNotifications(root) {
  const [frames, setFrames] = useState([]);
  const [status, setStatus] = useState("connecting");
  useEffect(() => {
    if (!root) {
      return undefined;
    }
    const source = createFetchEventSource({
      url: `${ORIGIN}${root}/data/car:update`,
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
  }, [root]);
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
                <code>car.yang</code>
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
            {compile.counts.lists} lists · {compile.counts.rpcs} rpc/actions ·{" "}
            {compile.counts.notifications} notifications · completeness{" "}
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

function CarReadCard({ car }) {
  return (
    <div className="card">
      {car.status === "loading" && <span className="muted">reading…</span>}
      {car.status === "ok" && car.data && (
        <>
          <p>
            <strong>speed</strong>: <code>{car.data.speed}</code> ·{" "}
            <strong>running</strong>: <code>{String(car.data.running)}</code> ·{" "}
            <strong>miles</strong>: <code>{car.data.miles}</code> ·{" "}
            <strong>oilLevel</strong>: <code>{car.data.oilLevel}</code> ·{" "}
            <strong>lastRotation</strong>: <code>{car.data.lastRotation}</code>
          </p>
          <table className="tire-table">
            <thead>
              <tr>
                <th>pos</th>
                <th>size</th>
                <th>wear</th>
                <th>worn</th>
                <th>flat</th>
              </tr>
            </thead>
            <tbody>
              {(car.data.tire ?? []).map((tire) => (
                <tr key={tire.pos}>
                  <td>{tire.pos}</td>
                  <td>{tire.size}</td>
                  <td>{tire.wear}</td>
                  <td>{String(tire.worn)}</td>
                  <td>{String(tire.flat)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {car.status === "error" && (
        <span className="err">read failed: {car.error}</span>
      )}
    </div>
  );
}

function SpeedCard({ model, root, car, refresh }) {
  const [draft, setDraft] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const speed =
    typeof car?.data?.speed === "number" ? car.data.speed : undefined;
  const apply = async () => {
    const value = draft ?? speed;
    if (busy || value === undefined) {
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const response = await fetch(`${ORIGIN}${root}/data/car`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ speed: value }),
      });
      if (!response.ok) {
        throw new Error(`PATCH answered ${response.status}`);
      }
      setResult({ error: null });
      await refresh();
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
      <label className="field-label" htmlFor="speed-field">
        speed (generated from <code>/speed</code>)
      </label>
      <YangField
        model={model}
        path="/speed"
        name="speed-field"
        value={draft ?? speed}
        onChange={setDraft}
      />
      <button
        type="button"
        onClick={apply}
        disabled={busy || speed === undefined}
      >
        {busy ? "patching…" : "patch speed"}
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

function TireCard({ car, root, refresh }) {
  const [drafts, setDrafts] = useState({});
  const [busy, setBusy] = useState(null);
  const [result, setResult] = useState(null);
  const apply = async (pos, size) => {
    if (busy !== null || !size.trim()) {
      return;
    }
    setBusy(pos);
    setResult(null);
    try {
      const response = await fetch(`${ORIGIN}${root}/data/car:tire=${pos}`, {
        method: "PATCH",
        headers: { "content-type": "application/yang-data+json" },
        body: JSON.stringify({ size }),
      });
      if (!response.ok) {
        throw new Error(`PATCH answered ${response.status}`);
      }
      setResult({ pos, error: null });
      await refresh();
    } catch (error) {
      setResult({
        pos,
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="card">
      {(car?.data?.tire ?? []).map((tire) => (
        <div key={tire.pos} className="tire-row">
          <span className="tire-pos">pos {tire.pos}</span>
          <input
            type="text"
            aria-label={`tire ${tire.pos} size`}
            value={drafts[tire.pos] ?? tire.size}
            disabled={busy !== null}
            onChange={(event) =>
              setDrafts((previous) => ({
                ...previous,
                [tire.pos]: event.target.value,
              }))
            }
          />
          <button
            type="button"
            disabled={
              busy !== null || (drafts[tire.pos] ?? tire.size) === tire.size
            }
            onClick={() => apply(tire.pos, drafts[tire.pos] ?? tire.size)}
          >
            {busy === tire.pos ? "patching…" : "patch"}
          </button>
          {result && result.pos === tire.pos && (
            <span className={result.error ? "err" : "ok"}>
              {result.error ? result.error : "sent"}
            </span>
          )}
        </div>
      ))}
      {(car?.data?.tire ?? []).length === 0 && (
        <span className="muted">no tires in the current read</span>
      )}
    </div>
  );
}

function RpcCard({ model, root, refresh }) {
  const clientRef = useRef(null);
  if (!clientRef.current) {
    clientRef.current = createRestconfClient({ baseUrl: ORIGIN });
  }
  const client = clientRef.current;
  const [busy, setBusy] = useState(null);
  const [outcomes, setOutcomes] = useState({});
  const [addOil, setAddOil] = useState({
    drainFirst: false,
    amount: undefined,
  });
  const [replacePos, setReplacePos] = useState(0);
  const operations = model?.operations ?? [];
  const rootRpcs = operations.filter((operation) => operation.kind === "rpc");
  const actions = operations.filter((operation) => operation.kind === "action");
  const addOilOp = rootRpcs.find((operation) => operation.name === "addOil");
  const simpleRpcs = rootRpcs.filter(
    (operation) => operation.name !== "addOil",
  );

  const invokeRpc = async (operation, input) => {
    setBusy(operation.name);
    setOutcomes((previous) => ({ ...previous, [operation.name]: null }));
    try {
      const request = createRestconfRpcRequest(operation, input, root);
      const response = await client.send(request);
      const body = await response.json();
      const output = body?.[`${operation.module}:output`];
      setOutcomes((previous) => ({
        ...previous,
        [operation.name]: { status: response.status, output, error: null },
      }));
      await refresh();
    } catch (error) {
      setOutcomes((previous) => ({
        ...previous,
        [operation.name]: {
          status: null,
          output: null,
          error: error instanceof Error ? error.message : String(error),
        },
      }));
    } finally {
      setBusy(null);
    }
  };

  const invokeAction = async (operation, pos) => {
    setBusy(operation.name);
    setOutcomes((previous) => ({ ...previous, [operation.name]: null }));
    try {
      const request = createRestconfActionRequest(
        operation,
        [
          {
            module: operation.module,
            name: "tire",
            keys: [{ name: "pos", value: pos }],
          },
        ],
        undefined,
        root,
      );
      const response = await client.send(request);
      setOutcomes((previous) => ({
        ...previous,
        [operation.name]: {
          status: response.status,
          output: null,
          error: null,
        },
      }));
      await refresh();
    } catch (error) {
      setOutcomes((previous) => ({
        ...previous,
        [operation.name]: {
          status: null,
          output: null,
          error: error instanceof Error ? error.message : String(error),
        },
      }));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="card">
      {simpleRpcs.map((operation) => (
        <div key={operation.name} className="rpc-row">
          <span className="rpc-name" title={operation.help}>
            <code>{operation.name}</code>
          </span>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => invokeRpc(operation)}
          >
            {busy === operation.name ? "invoking…" : "invoke"}
          </button>
          <RpcOutcome outcome={outcomes[operation.name]} />
        </div>
      ))}
      {addOilOp && (
        <div className="rpc-row rpc-input-row">
          <span className="rpc-name" title={addOilOp.help}>
            <code>{addOilOp.name}</code>
          </span>
          <YangField
            model={model}
            path={`/${addOilOp.name}/input/drainFirst`}
            name="addOil-drainFirst"
            value={addOil.drainFirst}
            onChange={(value) =>
              setAddOil((previous) => ({
                ...previous,
                drainFirst: value === true,
              }))
            }
          />
          <span className="muted">drain first</span>
          <YangField
            model={model}
            path={`/${addOilOp.name}/input/amount`}
            name="addOil-amount"
            value={addOil.amount}
            onChange={(value) =>
              setAddOil((previous) => ({ ...previous, amount: value }))
            }
          />
          <span className="muted">liters</span>
          <button
            type="button"
            disabled={busy !== null || addOil.amount === undefined}
            onClick={() =>
              invokeRpc(addOilOp, {
                drainFirst: addOil.drainFirst,
                amount: addOil.amount,
              })
            }
          >
            {busy === addOilOp.name ? "invoking…" : "add oil"}
          </button>
          <RpcOutcome outcome={outcomes[addOilOp.name]} />
        </div>
      )}
      {actions.map((operation) => (
        <div key={operation.name} className="rpc-row">
          <span className="rpc-name" title={operation.help}>
            <code>{operation.name}</code>{" "}
            <span className="muted">(tire action)</span>
          </span>
          <select
            aria-label="tire position"
            value={replacePos}
            disabled={busy !== null}
            onChange={(event) => setReplacePos(Number(event.target.value))}
          >
            {[0, 1, 2, 3].map((pos) => (
              <option key={pos} value={pos}>
                tire {pos}
              </option>
            ))}
          </select>
          <button
            type="button"
            disabled={busy !== null}
            onClick={() => invokeAction(operation, replacePos)}
          >
            {busy === operation.name ? "invoking…" : "replace"}
          </button>
          <RpcOutcome outcome={outcomes[operation.name]} />
        </div>
      ))}
    </div>
  );
}

function RpcOutcome({ outcome }) {
  if (!outcome) {
    return null;
  }
  if (outcome.error) {
    return <span className="err">failed: {outcome.error}</span>;
  }
  const output = outcome.output
    ? JSON.stringify(outcome.output)
    : `answered ${outcome.status}`;
  return <span className="ok">{output}</span>;
}

function NotificationCard({ frames, status }) {
  return (
    <div className="card">
      <p className="muted">
        stream: <code>/data/car:update</code> · {status}
      </p>
      <ul className="notification-log">
        {frames.length === 0 && (
          <li className="muted">no notifications yet — invoke an RPC</li>
        )}
        {frames.map((frame, index) => (
          <li key={`${frame.at}-${index}`}>
            <code>{frame.event ?? "?"}</code>{" "}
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
          Root <code>/restconf</code> answers 500 with the demo-wiring message (
          <code>findDevice</code> panics — the demo never calls{" "}
          <code>ServeDevices</code>) — discovery falls back to{" "}
          <code>/restconf</code> by design.
        </li>
        <li>
          The hardwired demo device answers <code>application/json</code>, not{" "}
          <code>application/yang-data+json</code> — flat bodies, recorded.
        </li>
        <li>
          Entry-level paths need the RFC 8040 <code>=</code> key syntax (
          <code>/data/car:tire=0</code>) — the <code>/tire/0</code> form answers
          404 server-side.
        </li>
        <li>
          Root PATCH honors <code>speed</code>; tire entry PATCH honors{" "}
          <code>size</code> — both live-verified 2026-12-11.
        </li>
        <li>
          Root RPCs and the tire <code>replace</code> action answer live; the
          notification stream answers <code>text/event-stream</code> frames.
        </li>
      </ul>
    </div>
  );
}

function App() {
  const discovery = useDiscovery();
  const root = discovery.root ?? "/restconf";
  const compile = useCompile(root);
  const { car, refresh } = useCar(root);
  const { frames, status: notificationStatus } = useNotifications(root);
  return (
    <>
      <header>
        <h1>FreeCONF · car</h1>
        <p className="sub">
          A real RESTCONF server (freeconf/restconf, car demo) — the model is
          served live at <code>/schema/car.yang</code> and compiled in the
          browser to drive form fields and RPCs.
        </p>
      </header>

      <h2>Discovery</h2>
      <DiscoveryCard discovery={discovery} features={compile.features} />

      <h2>Schema (served live, compiled in the browser)</h2>
      <SchemaCard compile={compile} />

      <h2>Read · car</h2>
      <CarReadCard car={car} />

      <h2>Edit · speed</h2>
      <SpeedCard
        model={compile.model}
        root={root}
        car={car}
        refresh={refresh}
      />

      <h2>Edit · tire sizes</h2>
      <TireCard car={car} root={root} refresh={refresh} />

      <h2>RPCs (rendered from the compiled form model)</h2>
      <RpcCard model={compile.model} root={root} refresh={refresh} />

      <h2>Notifications (live SSE)</h2>
      <NotificationCard frames={frames} status={notificationStatus} />

      <h2>Recorded gaps (freeconf/restconf, car demo)</h2>
      <GapsCard />
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
