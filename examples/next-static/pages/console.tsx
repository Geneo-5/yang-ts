import dynamic from "next/dynamic";

// Pages Router: the engine-consuming component is client-only — static
// prerendering ever sees just the loading placeholder (doc/NEXTJS.md §4).
const YangConsole = dynamic(() => import("../app/yang-console"), {
  ssr: false,
});

export default function ConsolePage() {
  return (
    <main className="page-shell">
      <header className="page-header">
        <p className="eyebrow">YANG Browser Engine · Pages Router</p>
        <h1>Static RESTCONF console</h1>
        <p>
          Discover a device model from its YANG Library, validate edits in the
          browser, then send them to RESTCONF.
        </p>
      </header>
      <YangConsole />
    </main>
  );
}
