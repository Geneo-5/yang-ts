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
  createRestconfAddRequest,
  createRestconfRpcRequest,
} from "../../../src/index.ts";
import { YangField } from "../../../src/react/field.ts";
import modelSource from "./yang/example-jukebox@2016-08-15.yang";

const MODULE = "example-jukebox";
const RUNNING_ROOT = "/restconf_running"; // container-level reads crash staging — recorded gap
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

function albumPath(artist, album) {
  return [
    ...artistPath(artist),
    { module: MODULE, name: "album", keys: [{ name: "name", value: album }] },
  ];
}

function playlistPath(name) {
  return [
    { module: MODULE, name: "jukebox" },
    { module: MODULE, name: "playlist", keys: [{ name: "name", value: name }] },
  ];
}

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

async function compileJukebox(text) {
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

function fieldPath(model, suffix) {
  return model?.fields.find((field) => field.path === suffix)?.path;
}

async function commitStaging() {
  const response = await fetch(
    `${ORIGIN}/restconf/operations/jetconf:conf-commit`,
    { method: "POST", headers: { accept: "application/yang-data+json" } },
  );
  return { status: response.status };
}

async function readRunning(client, path) {
  const response = await client.send(
    createRestconfGetRequest(path, RUNNING_ROOT),
  );
  return await response.json();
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

function useCompile() {
  const [compile, setCompile] = useState({
    status: "loading",
    model: null,
    features: [],
    counts: null,
    error: null,
  });
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const compiled = await compileJukebox(modelSource);
        if (!cancelled) {
          setCompile({
            status: "ok",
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
  }, []);
  return compile;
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
                <code>example-jukebox@2016-08-15.yang</code>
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
        <span className="muted">parsing and compiling…</span>
      )}
      {compile.status === "ok" && compile.counts && (
        <>
          <p>
            <code>{MODULE}</code> — {compile.counts.containers} containers ·{" "}
            {compile.counts.lists} lists · {compile.counts.leaves} leaves ·{" "}
            {compile.counts.rpcs} rpc · {compile.counts.notifications}{" "}
            notifications · completeness{" "}
            <code>{compile.model.completeness}</code>
          </p>
          <p className="muted">
            source: embedded copy (server does not serve schema — recorded gap)
          </p>
        </>
      )}
      {compile.status === "error" && (
        <span className="err">compile failed: {compile.error}</span>
      )}
    </div>
  );
}

function Field({ model, suffix, label, value, onChange, className, help }) {
  const path = fieldPath(model, suffix);
  return (
    <div className="field">
      <span className="field-label" title={help}>
        {label}
      </span>
      <YangField
        model={model}
        path={path}
        name={suffix}
        value={value}
        onChange={onChange}
        className={className ?? "yang-input"}
      />
    </div>
  );
}

function ArtistReadCard({ client }) {
  const [artist, setArtist] = useState("Foo Fighters");
  const [read, setRead] = useState({ status: "idle", body: null, error: null });
  const refresh = useCallback(async () => {
    const trimmed = artist.trim();
    if (!trimmed) {
      return;
    }
    setRead((previous) => ({ ...previous, status: "loading" }));
    try {
      const body = await readRunning(client, artistPath(trimmed));
      setRead({ status: "ok", body, error: null });
    } catch (error) {
      if (error && error.status === 404) {
        setRead({ status: "ok", body: null, error: null });
      } else {
        setRead({
          status: "error",
          body: null,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }
  }, [artist, client]);
  const entries = read.body?.[`${MODULE}:artist`];
  const artistEntry = Array.isArray(entries) ? entries[0] : undefined;
  return (
    <div className="card">
      <form
        className="add"
        onSubmit={(event) => {
          event.preventDefault();
          refresh();
        }}
      >
        <input
          type="text"
          aria-label="artist name"
          value={artist}
          onChange={(event) => setArtist(event.target.value)}
        />
        <button type="submit" className="ghost">
          {read.status === "loading" ? "reading…" : "read"}
        </button>
      </form>
      {read.status === "ok" && artistEntry && (
        <table className="yang-table">
          <thead>
            <tr>
              <th>album</th>
              <th>genre</th>
              <th>year</th>
              <th>songs</th>
            </tr>
          </thead>
          <tbody>
            {(artistEntry.album ?? []).map((album) => (
              <tr key={album.name}>
                <td>{album.name}</td>
                <td>
                  <code>{album.genre}</code>
                </td>
                <td>{album.year}</td>
                <td>
                  {(album.song ?? []).map((song) => (
                    <span key={song.name} className="feature">
                      <code>{song.name}</code> · {song.format} · {song.length}s
                    </span>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {read.status === "ok" && !artistEntry && (
        <p className="muted">“{artist}” not found in the running datastore</p>
      )}
      {read.status === "error" && (
        <p className="err">read failed: {read.error}</p>
      )}
    </div>
  );
}

function AlbumCard({ model, client }) {
  const [artist, setArtist] = useState("Foo Fighters");
  const [name, setName] = useState("");
  const [genre, setGenre] = useState("example-jukebox:rock");
  const [year, setYear] = useState(undefined);
  const [label, setLabel] = useState("");
  const [catalogue, setCatalogue] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const apply = async () => {
    if (busy || !name.trim() || !artist.trim()) {
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const admin = {};
      if (label.trim()) {
        admin.label = label.trim();
      }
      if (catalogue.trim()) {
        admin["catalogue-number"] = catalogue.trim();
      }
      const data = {
        name: name.trim(),
        genre: genre.trim(),
        year,
        ...(Object.keys(admin).length ? { admin } : {}),
      };
      if (year === undefined) {
        delete data.year;
      }
      await client.send(
        createRestconfAddRequest(
          artistPath(artist.trim()),
          { module: MODULE, name: "album", data },
          WRITE_ROOT,
        ),
      );
      const commit = await commitStaging();
      setResult({
        error: null,
        note: `album staged → conf-commit answered ${commit.status}`,
      });
      setName("");
      setLabel("");
      setCatalogue("");
      setYear(undefined);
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
      <div className="field">
        <span className="field-label">artist (parent)</span>
        <input
          type="text"
          className="yang-input"
          aria-label="parent artist"
          value={artist}
          onChange={(event) => setArtist(event.target.value)}
          disabled={busy}
        />
      </div>
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/name"
        label="album name"
        value={name}
        onChange={setName}
      />
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/genre"
        label="genre (identityref)"
        value={genre}
        onChange={setGenre}
        help="e.g. example-jukebox:rock — base genre"
      />
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/year"
        label="year (1900+)"
        value={year}
        onChange={setYear}
      />
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/admin/label"
        label="label"
        value={label}
        onChange={setLabel}
      />
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/admin/catalogue-number"
        label="catalogue-number"
        value={catalogue}
        onChange={setCatalogue}
      />
      <button
        type="button"
        onClick={apply}
        disabled={busy || !name.trim() || !artist.trim()}
      >
        {busy ? "staging…" : "stage album"}
      </button>
      {result && (
        <p className={result.error ? "err" : "ok"}>
          {result.error ? `failed: ${result.error}` : result.note}
        </p>
      )}
    </div>
  );
}

function SongCard({ model, client }) {
  const [artist, setArtist] = useState("Foo Fighters");
  const [album, setAlbum] = useState("Wasting Light");
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [format, setFormat] = useState("");
  const [length, setLength] = useState(undefined);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const apply = async () => {
    if (
      busy ||
      !name.trim() ||
      !location.trim() ||
      !artist.trim() ||
      !album.trim()
    ) {
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const data = { name: name.trim(), location: location.trim() };
      if (format.trim()) {
        data.format = format.trim();
      }
      if (length !== undefined) {
        data.length = length;
      }
      await client.send(
        createRestconfAddRequest(
          albumPath(artist.trim(), album.trim()),
          { module: MODULE, name: "song", data },
          WRITE_ROOT,
        ),
      );
      const commit = await commitStaging();
      setResult({
        error: null,
        note: `song staged → conf-commit answered ${commit.status}`,
      });
      setName("");
      setLocation("");
      setFormat("");
      setLength(undefined);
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
      <div className="field">
        <span className="field-label">parent (artist / album)</span>
        <div className="row">
          <input
            type="text"
            className="yang-input"
            aria-label="parent artist"
            value={artist}
            onChange={(event) => setArtist(event.target.value)}
            disabled={busy}
          />
          <input
            type="text"
            className="yang-input"
            aria-label="parent album"
            value={album}
            onChange={(event) => setAlbum(event.target.value)}
            disabled={busy}
          />
        </div>
      </div>
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/song[*]/name"
        label="song name"
        value={name}
        onChange={setName}
      />
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/song[*]/location"
        label="location (mandatory)"
        value={location}
        onChange={setLocation}
      />
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/song[*]/format"
        label="format"
        value={format}
        onChange={setFormat}
      />
      <Field
        model={model}
        suffix="/jukebox/library/artist[*]/album[*]/song[*]/length"
        label="length (seconds)"
        value={length}
        onChange={setLength}
      />
      <button
        type="button"
        onClick={apply}
        disabled={
          busy ||
          !name.trim() ||
          !location.trim() ||
          !artist.trim() ||
          !album.trim()
        }
      >
        {busy ? "staging…" : "stage song"}
      </button>
      {result && (
        <p className={result.error ? "err" : "ok"}>
          {result.error ? `failed: ${result.error}` : result.note}
        </p>
      )}
    </div>
  );
}

function PlaylistCard({ model, client }) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const apply = async () => {
    if (busy || !name.trim()) {
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      const data = { name: name.trim() };
      if (description.trim()) {
        data.description = description.trim();
      }
      await client.send(
        createRestconfAddRequest(
          [{ module: MODULE, name: "jukebox" }],
          { module: MODULE, name: "playlist", data },
          WRITE_ROOT,
        ),
      );
      const commit = await commitStaging();
      setResult({
        error: null,
        note: `playlist staged → conf-commit answered ${commit.status}`,
      });
      setName("");
      setDescription("");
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
      <Field
        model={model}
        suffix="/jukebox/playlist[*]/name"
        label="playlist name"
        value={name}
        onChange={setName}
      />
      <Field
        model={model}
        suffix="/jukebox/playlist[*]/description"
        label="description"
        value={description}
        onChange={setDescription}
      />
      <button type="button" onClick={apply} disabled={busy || !name.trim()}>
        {busy ? "staging…" : "stage playlist"}
      </button>
      {result && (
        <p className={result.error ? "err" : "ok"}>
          {result.error ? `failed: ${result.error}` : result.note}
        </p>
      )}
    </div>
  );
}

function PlaylistSongCard({ model, client }) {
  const [playlist, setPlaylist] = useState("");
  const [index, setIndex] = useState(1);
  const [id, setId] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const apply = async () => {
    if (busy || !playlist.trim() || !id.trim() || index === undefined) {
      return;
    }
    setBusy(true);
    setResult(null);
    try {
      await client.send(
        createRestconfAddRequest(
          playlistPath(playlist.trim()),
          { module: MODULE, name: "song", data: { index, id: id.trim() } },
          WRITE_ROOT,
        ),
      );
      const commit = await commitStaging();
      setResult({
        error: null,
        note: `playlist song staged → conf-commit answered ${commit.status}`,
      });
      setId("");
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
      <div className="field">
        <span className="field-label">playlist (parent)</span>
        <input
          type="text"
          className="yang-input"
          aria-label="parent playlist"
          value={playlist}
          onChange={(event) => setPlaylist(event.target.value)}
          disabled={busy}
        />
      </div>
      <Field
        model={model}
        suffix="/jukebox/playlist[*]/song[*]/index"
        label="index"
        value={index}
        onChange={setIndex}
      />
      <Field
        model={model}
        suffix="/jukebox/playlist[*]/song[*]/id"
        label="id (instance-identifier)"
        value={id}
        onChange={setId}
        help="e.g. /example-jukebox:jukebox/library/artist[name='Foo Fighters']/album[name='Wasting Light']/song[name='Wasting Light']"
      />
      <button
        type="button"
        onClick={apply}
        disabled={busy || !playlist.trim() || !id.trim() || index === undefined}
      >
        {busy ? "staging…" : "stage playlist song"}
      </button>
      {result && (
        <p className={result.error ? "err" : "ok"}>
          {result.error ? `failed: ${result.error}` : result.note}
        </p>
      )}
    </div>
  );
}

function PlayRpcCard({ model, client }) {
  const [playlist, setPlaylist] = useState("");
  const [songNumber, setSongNumber] = useState(0);
  const [busy, setBusy] = useState(false);
  const [outcome, setOutcome] = useState(null);
  const operations = model?.operations ?? [];
  const play = operations.find((operation) => operation.name === "play");
  const invoke = async () => {
    if (busy || !play || !playlist.trim() || songNumber === undefined) {
      return;
    }
    setBusy(true);
    setOutcome(null);
    try {
      const request = createRestconfRpcRequest(
        play,
        { playlist: playlist.trim(), "song-number": songNumber },
        WRITE_ROOT,
      );
      const response = await client.send(request);
      setOutcome({ error: null, status: response.status });
    } catch (error) {
      setOutcome({
        error: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="card">
      {!play && (
        <span className="muted">no play operation in the compiled model</span>
      )}
      {play && (
        <>
          <Field
            model={model}
            suffix="/play/input/playlist"
            label="playlist"
            value={playlist}
            onChange={setPlaylist}
          />
          <Field
            model={model}
            suffix="/play/input/song-number"
            label="song number (0-based)"
            value={songNumber}
            onChange={setSongNumber}
          />
          <button
            type="button"
            onClick={invoke}
            disabled={busy || !playlist.trim() || songNumber === undefined}
          >
            {busy ? "invoking…" : "play"}
          </button>
          {outcome && (
            <p className={outcome.error ? "err" : "ok"}>
              {outcome.error
                ? `failed: ${outcome.error}`
                : `answered ${outcome.status} — server logged the file location`}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function GapsCard() {
  return (
    <div className="card gap">
      <ul>
        <li>
          Container-level reads crash (AttributeError in node_get_ii) — staging
          and running paths — so entries are read individually, never listed.
        </li>
        <li>
          Container-level writes are unsupported (transport
          operation-not-supported) — <code>player/gap</code> cannot be patched;
          albums/songs/playlists are staged per entry.
        </li>
        <li>
          Schema is not served over RESTCONF (404 on all paths) — the model is
          embedded and compiled in the page instead.
        </li>
        <li>
          host-meta answers 404 — discovery falls back to <code>/restconf</code>
          .
        </li>
        <li>
          <code>conf-start</code> answers 400 operation-not-supported — writes
          commit via <code>jetconf:conf-commit</code> only.
        </li>
        <li>
          The model declares no features and no notifications — the Discovery
          table shows “none declared” and there is no SSE stream to subscribe
          to.
        </li>
        <li>
          The <code>play</code> RPC indexes playlist songs 0-based and resolves
          each song’s <code>id</code> via instance-identifier — a bad{" "}
          <code>id</code> answers RawTypeError.
        </li>
        <li>
          Album-level <code>DELETE</code> wedges <code>conf-commit</code>{" "}
          (staging sticks, commit answers 400 <code>instance-required</code>) —
          recovery is a container restart. Entry deletes are therefore not
          offered.
        </li>
      </ul>
    </div>
  );
}

function App() {
  const discovery = useDiscovery();
  const compile = useCompile();
  const clientRef = useRef(null);
  if (!clientRef.current) {
    clientRef.current = createRestconfClient({ baseUrl: ORIGIN });
  }
  const client = clientRef.current;
  return (
    <>
      <header>
        <h1>Jetconf · example-jukebox</h1>
        <p className="sub">
          A real RESTCONF server (CZ-NIC jetconf 0.3.6) serving the pinned{" "}
          <code>example-jukebox</code> model — writes staged then committed,
          reads from the running datastore. Form fields are generated from the
          compiled model.
        </p>
      </header>

      <h2>Discovery</h2>
      <DiscoveryCard discovery={discovery} features={compile.features} />

      <h2>Schema (embedded, compiled in the browser)</h2>
      <SchemaCard compile={compile} />

      <h2>Read · artist</h2>
      <ArtistReadCard client={client} />

      <h2>Add · album</h2>
      <AlbumCard model={compile.model} client={client} />

      <h2>Add · song</h2>
      <SongCard model={compile.model} client={client} />

      <h2>Add · playlist</h2>
      <PlaylistCard model={compile.model} client={client} />

      <h2>Add · playlist song</h2>
      <PlaylistSongCard model={compile.model} client={client} />

      <h2>RPC · play</h2>
      <PlayRpcCard model={compile.model} client={client} />

      <h2>Recorded gaps (jetconf 0.3.6)</h2>
      <GapsCard />
    </>
  );
}

createRoot(document.getElementById("root")).render(<App />);
