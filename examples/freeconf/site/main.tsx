import { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { discoverRestconfRoot } from "../../../src/index.ts";

const ORIGIN = window.location.origin;

function App() {
  const [discovery, setDiscovery] = useState({
    status: "loading",
    root: null,
    error: null,
  });
  const [car, setCar] = useState({ status: "idle", data: null, error: null });
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(null);
  const [patch, setPatch] = useState(null);
  const rootRef = useRef("/restconf");

  const readCar = useCallback(async (root) => {
    setCar({ status: "loading", data: null, error: null });
    try {
      const response = await fetch(`${ORIGIN}${root}/data/car`);
      if (!response.ok) throw new Error(`GET answered ${response.status}`);
      const data = await response.json();
      setCar({ status: "ok", data, error: null });
    } catch (error) {
      setCar({
        status: "error",
        data: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const root = await discoverRestconfRoot({ baseUrl: ORIGIN });
        if (cancelled) return;
        rootRef.current = root;
        setDiscovery({ status: "ok", root, error: null });
        await readCar(root);
      } catch (error) {
        if (!cancelled) {
          rootRef.current = "/restconf";
          setDiscovery({
            status: "error",
            root: "/restconf",
            error: error instanceof Error ? error.message : String(error),
          });
          await readCar("/restconf");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [readCar]);

  const applyPatch = async (event) => {
    event.preventDefault();
    const raw = draft.trim();
    const numeric = Number(raw);
    if (!raw || !Number.isInteger(numeric) || busy) return;
    setBusy("patch");
    setPatch(null);
    try {
      const root = rootRef.current;
      const response = await fetch(`${ORIGIN}${root}/data/car`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ speed: numeric }),
      });
      if (!response.ok) throw new Error(`PATCH answered ${response.status}`);
      setPatch({ action: "patch", status: "sent", value: numeric });
      await readCar(root);
    } catch (error) {
      setPatch({
        action: "patch",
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
        <h1>FreeCONF · car</h1>
        <p className="sub">
          A real RESTCONF server (freeconf/restconf, car demo) — the model is
          embedded in the Go binary, so the site drives the hardwired demo
          device directly.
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
      </div>

      <h2>Schema</h2>
      <div className="card gap">
        <span>
          Not compiled — the car model is embedded in the Go binary (
          <code>car.New()</code>,{" "}
          <code>source.Dir(&quot;../../yang&quot;)</code>) and is not servable
          or importable. Loading another model would mean replacing the
          demo&apos;s device wiring (forking the demo) — a recorded capability
          gap, never worked around.
        </span>
      </div>

      <h2>Read · car</h2>
      <div className="card">
        {car.status === "loading" && <span className="muted">reading…</span>}
        {car.status === "ok" && car.data && (
          <>
            <p>
              <strong>speed</strong>: <code>{car.data.speed}</code> ·{" "}
              <strong>running</strong>: <code>{String(car.data.running)}</code>{" "}
              · <strong>miles</strong>: <code>{car.data.miles}</code> ·{" "}
              <strong>oilLevel</strong>: <code>{car.data.oilLevel}</code>
            </p>
            <p className="muted">
              tires:{" "}
              {(car.data.tire ?? [])
                .map(
                  (t) =>
                    `pos ${t.pos} ${t.size} wear ${t.wear}${t.flat ? " FLAT" : ""}`,
                )
                .join(" · ")}
            </p>
          </>
        )}
        {car.status === "error" && (
          <span className="err">read failed: {car.error}</span>
        )}
      </div>

      <h2>Edit · speed</h2>
      <div className="card">
        <form className="add" onSubmit={applyPatch}>
          <input
            type="text"
            inputMode="numeric"
            placeholder="new speed"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            disabled={busy !== null}
          />
          <button type="submit" disabled={busy !== null || !draft.trim()}>
            {busy === "patch" ? "patching…" : "patch speed"}
          </button>
        </form>
        {patch && (
          <p className={patch.error ? "err" : "ok"}>
            {patch.error
              ? `patch failed: ${patch.error}`
              : `patch sent — re-read above`}
          </p>
        )}
      </div>

      <h2>Recorded gaps (freeconf/restconf, car demo)</h2>
      <div className="card gap">
        <ul>
          <li>
            Root <code>/restconf</code> answers 500 with the demo-wiring message
            (<code>findDevice</code> panics — the demo never calls{" "}
            <code>ServeDevices</code>) — discovery falls back to{" "}
            <code>/restconf</code> by design.
          </li>
          <li>
            Schema IS served: <code>/restconf/schema/ietf-restconf.yang</code>{" "}
            answers 200 with real YANG.
          </li>
          <li>
            The hardwired demo device answers 200 at{" "}
            <code>/restconf/data/car</code> — <code>application/json</code>, not{" "}
            <code>application/yang-data+json</code> — with real data (speed,
            running, miles, oilLevel, tires).
          </li>
          <li>
            PATCH on <code>speed</code> answers 200 and the re-read reflects the
            new value — live, verified.
          </li>
          <li>
            Only the RFC 8040 root document and device-qualified paths fail; the
            car device itself works.
          </li>
        </ul>
      </div>
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
