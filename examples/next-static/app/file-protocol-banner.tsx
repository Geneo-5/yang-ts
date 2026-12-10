// Surfaces an inert static export opened as a file:// document: the absolute
// /_next/... chunks, yang-config.json and the RESTCONF origin cannot load
// there, so the page would sit dead — say so instead. Deliberately an inline
// script: it must run even when every external chunk 404s.
export default function FileProtocolBanner() {
  return (
    <script
      dangerouslySetInnerHTML={{
        __html: [
          'if (location.protocol === "file:") {',
          '  const banner = document.createElement("div");',
          '  banner.setAttribute("role", "alert");',
          '  banner.style.cssText = "margin: 1rem; padding: 0.75rem 1rem; border: 1px solid #c00; border-radius: 6px; background: #fee; color: #900; font-weight: 600;";',
          '  banner.textContent = "This is a static export — open it over HTTP (e.g. npx serve examples/next-static/out), not via file://. See examples/README.md.";',
          '  document.body.prepend(banner);',
          '}',
        ].join(" "),
      }}
    />
  );
}
