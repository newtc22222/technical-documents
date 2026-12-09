#!/usr/bin/env node
// Sync the LinguFlow technical docs from a checkout of the lingu-flow-next
// repository (private) into docs/lingu-flow/ of this public site.
//
// The repository is the source of truth; never edit the synced pages here.
// Driven by scripts/lingu-next-sync.config.json:
//   - "pages" maps a source file to a doc path and its front matter,
//   - "adr" copies every docs/adr/NNNN-*.md (front matter made from the H1),
//   - links between synced files become relative doc links (anchors kept);
//     links to anything else (code, unpublished docs, folders) become plain
//     text, because the source repository is private,
//   - outside code, `{`, `}` and `<` before a tag name are escaped so MDX reads
//     them as text (`{id}`, `<consumer>`); code spans and fences stay as they are,
//   - every page gets a note naming the source commit.
// Pages not listed (docs/DEPLOY.md, the Vietnamese design docs) are never
// published: they name internal hosts or are not written for this site.
//
// Usage:
//   npm run sync:lingu-next -- --repo <path-to-lingu-flow-next> [--check]
//   --check  report what would change without writing files (exit 1 if anything would)
// LINGU_NEXT_DIR can be used instead of --repo. Run `npm run build` afterwards.

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const config = JSON.parse(
  fs.readFileSync(path.join(repoRoot, "scripts", "lingu-next-sync.config.json"), "utf8"),
);

const args = process.argv.slice(2);
const argValue = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const sourceDir = argValue("--repo") ?? process.env.LINGU_NEXT_DIR;
const checkOnly = args.includes("--check");

if (!sourceDir || !fs.existsSync(path.join(sourceDir, "docs", "adr"))) {
  console.error("lingu-flow-next checkout not found. Pass --repo <path> or set LINGU_NEXT_DIR.");
  process.exit(2);
}
const docsDir = path.join(repoRoot, config.docsDir);
const commit = execFileSync("git", ["-C", sourceDir, "rev-parse", "--short", "HEAD"], {
  encoding: "utf8",
}).trim();

const posix = path.posix;
const readText = (file) => fs.readFileSync(file, "utf8").replace(/^﻿/, "").replace(/\r\n/g, "\n");

// source path (repo-relative, posix) -> { path (docs-relative), frontMatter }
const pages = new Map();
for (const [src, page] of Object.entries(config.pages)) pages.set(src, page);
const adrDir = posix.join("docs", "adr");
for (const name of fs.readdirSync(path.join(sourceDir, adrDir)).sort()) {
  const m = name.match(/^(\d{4})-.+\.md$/);
  if (!m) continue;
  const h1 = readText(path.join(sourceDir, adrDir, name)).match(/^#\s+(.+)$/m)?.[1] ?? name;
  const title = h1.replace(/^(?:ADR\s+)?\d{4}\s*[—:-]\s*/, "").trim();
  pages.set(posix.join(adrDir, name), {
    path: posix.join(config.adr.path, name),
    frontMatter: {
      id: name.replace(/\.md$/, ""),
      title: `ADR ${m[1]}: ${title}`,
      sidebar_label: `${m[1]} ${title}`,
      sidebar_position: Number(m[1]),
      description: `Architecture decision record ${m[1]} of LinguFlow: ${title}.`,
    },
  });
}

// Code spans and fenced blocks are left untouched.
const CODE_SPAN = /(`+)[\s\S]*?\1/g;
const LINK = /(!?)\[((?:[^[\]`]|`[^`]*`)*)\]\(\s*<?([^)\s>]+)>?\s*\)/g;

// MDX reads `{...}` as an expression and `<name` as JSX: escape both outside code spans.
function escapeMdx(line) {
  let out = "";
  let last = 0;
  for (const m of line.matchAll(CODE_SPAN)) {
    out += escapeText(line.slice(last, m.index)) + m[0];
    last = m.index + m[0].length;
  }
  return out + escapeText(line.slice(last));
}
const escapeText = (s) => s.replace(/[{}]/g, "\\$&").replace(/<(?=[A-Za-z/!?])/g, "&lt;");

// Columns of leading whitespace, a tab counting to the next multiple of 4.
const indentWidth = (ws) => [...ws].reduce((n, c) => (c === "\t" ? n + 4 - (n % 4) : n + 1), 0);

function rewriteLinks(text, srcRel, destRel) {
  // The open fence ("```", "````", "~~~"...), or null outside a fenced block.
  // CommonMark: a block closes only on a line of the same character, at least
  // as long, with nothing but whitespace after it. An opening fence may be
  // indented (inside a list item); its closer may be indented at most 3 spaces
  // more than the opener, so deeper lines stay code.
  let fence = null;
  let fenceIndent = 0;
  return text
    .split("\n")
    .map((line) => {
      if (fence) {
        const close = line.match(/^([ \t]*)(`{3,}|~{3,})\s*$/);
        if (
          close &&
          indentWidth(close[1]) <= fenceIndent + 3 &&
          close[2][0] === fence[0] &&
          close[2].length >= fence.length
        )
          fence = null;
        return line;
      }
      const open = line.match(/^([ \t]*)(`{3,}|~{3,})/);
      if (open) {
        fenceIndent = indentWidth(open[1]);
        fence = open[2];
        return line;
      }
      const code = [...line.matchAll(CODE_SPAN)].map((m) => [m.index, m.index + m[0].length]);
      const linked = line.replace(LINK, (whole, bang, label, target, offset) => {
        if (bang || code.some(([a, b]) => offset > a && offset < b)) return whole;
        if (/^[a-z][a-z0-9+.-]*:/i.test(target) || target.startsWith("#")) return whole;
        const [file, anchor] = target.split("#");
        const resolved = posix.normalize(posix.join(posix.dirname(srcRel), file));
        const page = pages.get(resolved);
        if (!page) return label; // not published here: keep the text only
        let rel = posix.relative(posix.dirname(destRel), page.path);
        if (!rel.startsWith(".")) rel = `./${rel}`;
        return `[${label}](${rel}${anchor ? `#${anchor}` : ""})`;
      });
      return escapeMdx(linked);
    })
    .join("\n");
}

function render(srcRel, page) {
  const body = rewriteLinks(readText(path.join(sourceDir, srcRel)), srcRel, page.path);
  const fm = page.frontMatter;
  const yaml = Object.entries(fm)
    .map(([k, v]) => `${k}: ${typeof v === "number" ? v : JSON.stringify(v)}`)
    .join("\n");
  const note =
    `:::info[Synced from the repository]\n` +
    `Generated from \`${srcRel}\` in the LinguFlow repository at commit \`${commit}\` ` +
    `by \`scripts/sync-lingu-next.mjs\`. Edit the source, not this page.\n:::\n`;
  // The note goes right after the H1 (or at the top when there is none).
  const withNote = /^#\s.+\n/.test(body)
    ? body.replace(/^(#\s.+\n)/, `$1\n${note}`)
    : `${note}\n${body}`;
  return `---\n${yaml}\n---\n\n${withNote.trimEnd()}\n`;
}

let changed = 0;
for (const [srcRel, page] of pages) {
  const dest = path.join(docsDir, page.path);
  const next = render(srcRel, page);
  const current = fs.existsSync(dest) ? readText(dest) : null;
  if (current === next) continue;
  changed++;
  console.log(`${current === null ? "new    " : "changed"} ${posix.join(config.docsDir, page.path)}`);
  if (!checkOnly) {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, next);
  }
}
console.log(`${changed} page(s) ${checkOnly ? "differ" : "written"} (source commit ${commit}).`);
process.exit(checkOnly && changed ? 1 : 0);
