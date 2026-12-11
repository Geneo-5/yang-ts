// Builds one demo site: bundles examples/<server>/site/main.tsx with the engine
// (repo src/) and React into examples/<server>/site/dist/, embedding the pinned
// YANG model as a text import. Not part of the default gate — demos are built
// and verified by hand (see examples/<server>/README.md).
//
// Model delivery (never vendored into the repo):
//   jetconf  — pinned jukebox-jetconf tarball (same ARG as the Dockerfile) →
//              extracts example-jukebox@2016-08-15.yang into site/yang/ (gitignored)
//   clixon   — pinned clixon deb (same route as the Dockerfile) → extracts
//              clixon-config@2026-06-01.yang into site/yang/ (gitignored)
//   freeconf — pinned freeconf/yang tarball (the dependency restconf @ dec59713
//              imports, go.mod) → extracts testdata/car/car.yang into site/yang/
//              (gitignored)
//   rousette — examples/oven.yang (ours) copied into site/yang/ (gitignored)
import { build } from "esbuild";
import { execFileSync } from "node:child_process";
import { mkdir, readFile, writeFile, copyFile, access } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const server = process.argv[2];
if (!["jetconf", "clixon", "freeconf", "rousette"].includes(server)) {
  console.error(
    "usage: node scripts/build-demo-site.mjs <jetconf|clixon|freeconf|rousette>",
  );
  process.exit(2);
}

const siteDir = path.join(root, "examples", server, "site");
const yangDir = path.join(siteDir, "yang");
const distDir = path.join(siteDir, "dist");
const JUKEBOX_COMMIT = "16fa6dd395d4f21b7c67b735433b8fb3148abb28";
const CLIXON_DEB =
  "https://github.com/clicon/clixon/releases/download/7.9.0/clixon_7.9.0-1_amd64.deb";

async function ensureModel() {
  await mkdir(yangDir, { recursive: true });
  if (server === "jetconf") {
    const target = path.join(yangDir, "example-jukebox@2016-08-15.yang");
    try {
      await access(target);
      return;
    } catch {
      /* fetch below */
    }
    const tmp = path.join(yangDir, ".jukebox.tar.gz");
    execFileSync(
      "curl",
      [
        "-fsSL",
        "-o",
        tmp,
        `https://codeload.github.com/CZ-NIC/jukebox-jetconf/tar.gz/${JUKEBOX_COMMIT}`,
      ],
      { stdio: "inherit" },
    );
    execFileSync(
      "tar",
      [
        "-xzf",
        tmp,
        "-C",
        yangDir,
        "--strip-components=2",
        `jukebox-jetconf-${JUKEBOX_COMMIT}/yang-modules/example-jukebox@2016-08-15.yang`,
      ],
      { stdio: "inherit" },
    );
    const { unlink } = await import("node:fs/promises");
    await unlink(tmp);
  } else if (server === "clixon") {
    // The deb ships no demo model — only the library. Copy the whole library
    // (clixon-config + its import closure) so the site can compile it.
    const target = path.join(yangDir, "clixon-config@2026-06-01.yang");
    const manifest = path.join(yangDir, "library.ts");
    try {
      await access(target);
      await access(manifest);
      return;
    } catch {
      /* fetch below */
    }
    const tmp = path.join(yangDir, ".clixon.deb");
    execFileSync("curl", ["-fsSL", "-o", tmp, CLIXON_DEB], {
      stdio: "inherit",
    });
    execFileSync("dpkg-deb", ["-x", tmp, path.join(yangDir, ".deb-root")], {
      stdio: "inherit",
    });
    const { readdir, copyFile: copyOne } = await import("node:fs/promises");
    const libDir = path.join(yangDir, ".deb-root", "usr/local/share/clixon");
    const files = (await readdir(libDir))
      .filter((file) => file.endsWith(".yang"))
      .sort();
    for (const file of files)
      await copyOne(path.join(libDir, file), path.join(yangDir, file));
    const {
      rm,
      unlink,
      writeFile: writeManifest,
    } = await import("node:fs/promises");
    await rm(path.join(yangDir, ".deb-root"), { recursive: true, force: true });
    await unlink(tmp);
    // Manifest mapping module argument -> bundled text, consumed by the site.
    const imports = files
      .map((file, index) => `import m${index} from "./${file}";`)
      .join("\n");
    const entries = files
      .map((file, index) => `  "${file.split("@")[0]}": m${index},`)
      .join("\n");
    await writeManifest(
      path.join(yangDir, "library.ts"),
      `${imports}\n\nexport const LIBRARY: Record<string, string> = {\n${entries}\n};\n`,
    );
  } else if (server === "rousette") {
    await copyFile(
      path.join(root, "examples", "oven.yang"),
      path.join(yangDir, "oven.yang"),
    );
  } else if (server === "freeconf") {
    // The car model is embedded in the Go binary via go:embed from the
    // freeconf/yang dependency — extract the exact file the pinned server
    // serves so the site compiles the same model it talks to.
    const YANG_COMMIT = "493940563c44";
    const target = path.join(yangDir, "car.yang");
    try {
      await access(target);
      return;
    } catch {
      /* fetch below */
    }
    const tmp = path.join(yangDir, ".yang.tar.gz");
    execFileSync(
      "curl",
      [
        "-fsSL",
        "-o",
        tmp,
        `https://codeload.github.com/freeconf/yang/tar.gz/${YANG_COMMIT}`,
      ],
      { stdio: "inherit" },
    );
    execFileSync(
      "tar",
      [
        "-xzf",
        tmp,
        "-C",
        yangDir,
        "--strip-components=3",
        `yang-${YANG_COMMIT}/testdata/car/car.yang`,
      ],
      { stdio: "inherit" },
    );
    const { unlink } = await import("node:fs/promises");
    await unlink(tmp);
  }
}

await ensureModel();
await mkdir(distDir, { recursive: true });

const { outputFiles } = await build({
  entryPoints: [path.join(siteDir, "main.tsx")],
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2020",
  jsx: "automatic",
  loader: { ".yang": "text" },
  outfile: path.join(distDir, "bundle.js"),
  write: true,
  logLevel: "silent",
});
void outputFiles;

const index = await readFile(path.join(siteDir, "index.html"), "utf8");
await writeFile(path.join(distDir, "index.html"), index);

const bundle = await readFile(path.join(distDir, "bundle.js"), "utf8");
console.log(
  `Wrote examples/${server}/site/dist/ (bundle ${(bundle.length / 1024).toFixed(0)} kB)`,
);
