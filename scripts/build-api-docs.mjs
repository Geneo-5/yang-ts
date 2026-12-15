#!/usr/bin/env node
// Generates doxygen-like Markdown reference pages from api-extractor's doc
// model (temp/doc-model/*.api.json). Zero dependencies; run AFTER
// `npm run docs:api` has regenerated the reports and the doc model.
// CI never generates these pages — they are committed locally.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = join(ROOT, "doc", "api", "generated");

const BARRELS = [
  {
    slug: "index",
    model: "yang-browser-engine",
    title: "Core API",
    narrative: "../index.md",
  },
  {
    slug: "react",
    model: "yang-browser-engine-react",
    title: "React API",
    narrative: "../react.md",
  },
  {
    slug: "next",
    model: "yang-browser-engine-next",
    title: "Next.js API",
    narrative: "../next.md",
  },
];

const RELEASE_TAGS = new Set(["public", "beta", "alpha", "internal"]);
const MODIFIER_TAGS = new Set(["virtual", "override", "sealed"]);
const GROUP_ORDER = ["Interface", "TypeAlias", "Function", "Variable", "Class"];
const GROUP_TITLES = {
  Interface: "Interfaces",
  TypeAlias: "Type aliases",
  Function: "Functions",
  Variable: "Variables",
  Class: "Classes",
};

function emptyParts() {
  return {
    summary: "",
    remarks: [],
    params: [],
    typeParams: [],
    returns: [],
    examples: [],
    defaultValue: null,
    deprecated: [],
    see: [],
    chips: [],
    other: [],
  };
}

function stripWrapper(raw) {
  return raw
    .replace(/^\/\*\*/, "")
    .replace(/\*\/\s*$/, "")
    .split(/\r?\n/)
    .map((line) => line.replace(/^\s*\* ?/, "").trimEnd());
}

function takeUntilTag(lines, i) {
  const out = [];
  while (i < lines.length && !/^@/.test(lines[i].trim())) {
    out.push(lines[i]);
    i++;
  }
  return { out, next: i };
}

function parseDocComment(raw) {
  if (!raw) return emptyParts();
  const lines = stripWrapper(raw);
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();

  let i = 0;
  const summaryLines = [];
  while (i < lines.length && !/^@/.test(lines[i].trim())) {
    if (lines[i].trim()) summaryLines.push(lines[i].trim());
    i++;
  }
  const parts = emptyParts();
  parts.summary = summaryLines.join(" ").replace(/\s+/g, " ").trim();

  while (i < lines.length) {
    const line = lines[i].trim();
    const m = line.match(/^@([\w-]+)(?:\s+(.*))?$/);
    if (!m) {
      parts.remarks.push(line);
      i++;
      continue;
    }
    const tag = m[1];
    const rest = (m[2] ?? "").trim();
    if (RELEASE_TAGS.has(tag) || MODIFIER_TAGS.has(tag)) {
      parts.chips.push(`@${tag}`);
      i++;
      continue;
    }
    if (tag === "packageDocumentation") {
      i++;
      continue;
    }
    if (tag === "privateRemarks") {
      const taken = takeUntilTag(lines, i + 1);
      i = taken.next;
      continue;
    }
    if (tag === "remarks") {
      if (rest) parts.remarks.push(rest);
      const taken = takeUntilTag(lines, i + 1);
      parts.remarks.push(...taken.out);
      i = taken.next;
      continue;
    }
    if (tag === "param" || tag === "typeParam") {
      const pm = rest.match(/^(\S+)\s*-\s*(.*)$/);
      const entry = pm
        ? { name: pm[1], description: pm[2] }
        : { name: rest, description: "" };
      (tag === "param" ? parts.params : parts.typeParams).push(entry);
      i++;
      continue;
    }
    if (tag === "returns") {
      if (rest) parts.returns.push(rest);
      const taken = takeUntilTag(lines, i + 1);
      parts.returns.push(...taken.out);
      i = taken.next;
      continue;
    }
    if (tag === "example") {
      const taken = takeUntilTag(lines, i + 1);
      parts.examples.push({ title: rest, body: taken.out });
      i = taken.next;
      continue;
    }
    if (tag === "defaultValue") {
      parts.defaultValue = rest;
      i++;
      continue;
    }
    if (tag === "deprecated") {
      if (rest) parts.deprecated.push(rest);
      const taken = takeUntilTag(lines, i + 1);
      parts.deprecated.push(...taken.out);
      i = taken.next;
      continue;
    }
    if (tag === "see") {
      parts.see.push(rest);
      i++;
      continue;
    }
    parts.other.push(line);
    i++;
  }
  return parts;
}

function signatureOf(symbol) {
  return (symbol.excerptTokens ?? [])
    .map((token) => token.text)
    .join("")
    .replace(/\s+$/, "")
    .trim();
}

function chipsOf(symbol, parts) {
  const chips = [];
  if (symbol.releaseTag) chips.push(`@${symbol.releaseTag.toLowerCase()}`);
  for (const chip of parts.chips) {
    if (!chips.includes(chip)) chips.push(chip);
  }
  return chips;
}

function renderFence(text) {
  return "```ts\n" + text + "\n```";
}

function renderRemarks(remarks) {
  const text = remarks
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? "\n" + text + "\n" : "";
}

function renderReturns(returns) {
  const text = returns
    .map((line) => line.trim())
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? "\n**Returns:** " + text + "\n" : "";
}

function renderParams(params) {
  if (!params.length) return "";
  const rows = params.map(
    (p) => `| \`${cell(p.name)}\` | ${cell(p.description) || "—"} |`,
  );
  return (
    "\n| Parameter | Description |\n| --- | --- |\n" + rows.join("\n") + "\n"
  );
}

function renderTypeParams(typeParams) {
  if (!typeParams.length) return "";
  const rows = typeParams.map(
    (p) => `| \`${cell(p.name)}\` | ${cell(p.description) || "—"} |`,
  );
  return (
    "\n| Type parameter | Description |\n| --- | --- |\n" +
    rows.join("\n") +
    "\n"
  );
}

function renderExamples(examples) {
  const blocks = [];
  for (const ex of examples) {
    const body = ex.body
      .map((line) => line.replace(/\s+$/, ""))
      .join("\n")
      .trim();
    if (!body && !ex.title) continue;
    const title = ex.title ? `\n**${ex.title}**\n` : "";
    blocks.push(title + "\n" + body + "\n");
  }
  return blocks.length ? "\n" + blocks.join("\n") : "";
}

function cell(text) {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .replace(/\|/g, "\\|")
    .trim();
}

function memberRow(member) {
  const sig = signatureOf(member);
  const summary =
    parseDocComment(member.docComment).summary || "_(undocumented)_";
  if (/^\[/.test(sig)) {
    return `| \`${cell(sig)}\` | — | ${cell(summary)} |`;
  }
  const colon = sig.indexOf(":");
  const isCtor = member.kind === "Constructor";
  let name;
  let type;
  if (isCtor) {
    name = "constructor";
    type =
      sig
        .replace(/^constructor/, "")
        .trim()
        .replace(/;\s*$/, "") || "—";
  } else if (colon > 0) {
    name = sig.slice(0, colon).trim();
    type = sig
      .slice(colon + 1)
      .replace(/;\s*$/, "")
      .trim();
  } else {
    name = member.name ?? sig;
    type = "—";
  }
  return `| \`${cell(name)}\` | ${cell(type)} | ${cell(summary)} |`;
}

function renderMembers(symbol) {
  const members = symbol.members ?? [];
  if (!members.length) return "";
  const rows = members.map(memberRow);
  return (
    "\n| Member | Type | Description |\n| --- | --- | --- |\n" +
    rows.join("\n") +
    "\n"
  );
}

function renderSymbol(symbol) {
  const parts = parseDocComment(symbol.docComment);
  const chips = chipsOf(symbol, parts);
  const chipLine = chips.length ? chips.join(" ") : "—";
  const sig = signatureOf(symbol);
  const out = [];
  out.push(`### ${symbol.name}`);
  out.push("");
  out.push(`\`${chipLine}\` · ${symbol.kind}`);
  out.push("");
  if (sig) out.push(renderFence(sig));
  out.push("");
  out.push(parts.summary || "_(undocumented)_");
  out.push(renderRemarks(parts.remarks));
  out.push(renderTypeParams(parts.typeParams));
  out.push(renderParams(parts.params));
  out.push(renderReturns(parts.returns));
  out.push(renderMembers(symbol));
  out.push(renderExamples(parts.examples));
  if (parts.defaultValue)
    out.push(`\n**Default:** \`${parts.defaultValue}\`\n`);
  for (const line of parts.deprecated) {
    if (line.trim()) out.push(`\n> **Deprecated:** ${line.trim()}\n`);
  }
  for (const link of parts.see) {
    if (link) out.push(`\n**See:** ${link}\n`);
  }
  for (const line of parts.other) {
    if (line.trim()) out.push(`\n${line.trim()}\n`);
  }
  return (
    out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd() + "\n"
  );
}

function groupSymbols(members) {
  const groups = new Map();
  for (const kind of GROUP_ORDER) groups.set(kind, []);
  for (const member of members) {
    if (!groups.has(member.kind)) groups.set(member.kind, []);
    groups.get(member.kind).push(member);
  }
  for (const list of groups.values())
    list.sort((a, b) => a.name.localeCompare(b.name));
  return groups;
}

function renderBarrel(barrel, doc) {
  const pkg = parseDocComment(doc.docComment);
  const entry = (doc.members ?? []).find((m) => m.kind === "EntryPoint");
  const symbols = entry?.members ?? [];
  const out = [];
  out.push(`# ${barrel.title} — \`${doc.name}\``);
  out.push("");
  if (pkg.summary) out.push(pkg.summary);
  const pkgRemarks = renderRemarks(pkg.remarks).trim();
  if (pkgRemarks) out.push("", pkgRemarks);
  out.push("");
  out.push(
    `_Reference page generated from the commented sources by \`scripts/build-api-docs.mjs\` (via \`npm run docs:generated\`). Narratives: [${barrel.narrative.replace("../", "")}](${barrel.narrative}). Contract report: see \`doc/api/\`._`,
  );
  out.push("");
  const groups = groupSymbols(symbols);
  for (const [kind, list] of groups) {
    if (!list.length) continue;
    out.push(`## ${GROUP_TITLES[kind] ?? kind}`);
    out.push("");
    for (const symbol of list) {
      out.push(renderSymbol(symbol));
    }
  }
  return (
    out
      .join("\n")
      .replace(/\n{3,}/g, "\n\n")
      .trimEnd() + "\n"
  );
}

function renderIndex(barrels) {
  const out = [];
  out.push("# API reference");
  out.push("");
  out.push(
    "Doxygen-like reference pages generated from the commented sources — signatures, résumés, parameters, returns, members and examples. Narratives teach the guided path; these pages are the reference.",
  );
  out.push("");
  out.push("| Surface | Page | Narrative |");
  out.push("| --- | --- | --- |");
  for (const barrel of barrels) {
    out.push(
      `| \`${barrel.model}\` | [${barrel.slug === "index" ? "index.md" : barrel.slug + ".md"}](${barrel.slug === "index" ? "index.md" : barrel.slug + ".md"}) | [${barrel.narrative.replace("../", "")}](${barrel.narrative}) |`,
    );
  }
  out.push("");
  out.push(
    "Generated locally by `npm run docs:generated` — never by CI. Contract reports live one level up in `doc/api/`.",
  );
  return out.join("\n").trimEnd() + "\n";
}

async function main() {
  await mkdir(OUT_DIR, { recursive: true });
  for (const barrel of BARRELS) {
    const raw = await readFile(
      join(ROOT, "temp", "doc-model", `${barrel.model}.api.json`),
      "utf8",
    );
    const doc = JSON.parse(raw);
    await writeFile(
      join(OUT_DIR, `${barrel.slug}.md`),
      renderBarrel(barrel, doc),
      "utf8",
    );
  }
  await writeFile(join(OUT_DIR, "README.md"), renderIndex(BARRELS), "utf8");
  console.log(`generated: ${BARRELS.length + 1} pages in doc/api/generated/`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
