#!/usr/bin/env node
/**
 * note_intake.mjs
 * Zero-dependency Node.js 22 ESM CLI for append-only personal note capture and
 * Notion export ingestion into <repo>/notes_vault/ with CVE/1 deduplication.
 *
 * Modes:
 *   node note_intake.mjs --add --title "..." (--text "..." | --file <path>)
 *       [--tags "t1,t2"] [--source "manual|notion|voice"] [--repo <dir>]
 *   node note_intake.mjs --import-notion --path <dir_or_md_file>
 *       [--tags "t1,t2"] [--repo <dir>]
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { hashCVE1 } from "./cve1_hash.mjs";

const EXCLUDED_DIRS = new Set([".git", "node_modules", "__pycache__"]);
const NOTION_EXTS = new Set([".md", ".txt", ".csv"]);

export function stripNotionUuid(name) {
  const ext = path.extname(name);
  const stem = ext ? name.slice(0, -ext.length) : name;
  // Strip Notion's trailing 32-hex ID (with optional _all suffix or hyphenated UUID)
  const stripped = stem
    .replace(/(?:[\s_-]+)?[0-9a-fA-F]{32}(?:_all)?$/, "")
    .replace(
      /(?:[\s_-]+)?[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}(?:_all)?$/,
      ""
    )
    .trim();
  return stripped || stem.trim() || "untitled";
}

export function slugifyTitle(title) {
  const ascii = String(title || "note")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/g, "");
  return ascii || "note";
}

function normalizeTags(tags) {
  const list = Array.isArray(tags)
    ? tags
    : typeof tags === "string"
      ? tags.split(",")
      : [];
  const seen = new Set();
  const out = [];
  for (const raw of list) {
    const t = String(raw || "").trim();
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

function computeContentCve1Hash(bodyNormalized, title) {
  if (bodyNormalized.trim().length > 0) {
    return hashCVE1(bodyNormalized);
  }
  return hashCVE1({ empty_note_title: String(title || "untitled"), body: "" });
}

function readNotesLedger(ledgerPath) {
  if (!fs.existsSync(ledgerPath)) {
    return {
      schema: "notes-ledger/1",
      append_only: true,
      entries: [],
    };
  }
  const parsed = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
  if (Array.isArray(parsed)) {
    return {
      schema: "notes-ledger/1",
      append_only: true,
      entries: [...parsed],
    };
  }
  return {
    schema: parsed.schema || "notes-ledger/1",
    append_only: true,
    ...parsed,
    entries: Array.isArray(parsed.entries) ? [...parsed.entries] : [],
  };
}

function ensureIndexHeader(indexPath) {
  if (fs.existsSync(indexPath)) return;
  fs.mkdirSync(path.dirname(indexPath), { recursive: true });
  const header = [
    "# Notes Vault Index (Append-Only)",
    "",
    "> Append-only index of notes ingested into `notes_vault/`. Existing entries are never deleted or overwritten; duplicates are suppressed by `content_cve1_hash`.",
    "",
    "| Created At | ID | Title | Source | Tags | Entry | `content_cve1_hash` |",
    "|---|---|---|---|---|---|---|",
    "",
  ].join("\n");
  fs.writeFileSync(indexPath, header, "utf8");
}

function mdCell(val) {
  return String(val ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

function appendIndexRow(indexPath, entry) {
  ensureIndexHeader(indexPath);
  const existing = fs.readFileSync(indexPath, "utf8");
  const prefix = existing.length > 0 && !existing.endsWith("\n") ? "\n" : "";
  const tagsStr = entry.tags.length > 0 ? entry.tags.join(", ") : "-";
  const row = `| ${mdCell(entry.created_at)} | \`${mdCell(entry.id)}\` | ${mdCell(entry.title)} | ${mdCell(entry.source)} | ${mdCell(tagsStr)} | [${mdCell(entry.entry_path)}](./${entry.entry_path}) | \`${entry.content_cve1_hash.slice(0, 16)}\` |\n`;
  fs.appendFileSync(indexPath, prefix + row, "utf8");
}

function renderFrontmatter(entry) {
  return [
    "---",
    `id: ${JSON.stringify(entry.id)}`,
    `title: ${JSON.stringify(entry.title)}`,
    `created_at: ${JSON.stringify(entry.created_at)}`,
    `source: ${JSON.stringify(entry.source)}`,
    `tags: ${JSON.stringify(entry.tags)}`,
    `content_cve1_hash: ${JSON.stringify(entry.content_cve1_hash)}`,
    "---",
    "",
  ].join("\n");
}

export function addNote(opts = {}) {
  const repoDir = path.resolve(opts.repo || process.cwd());
  const title = String(opts.title || "").trim();
  if (!title) {
    throw new Error("addNote requires a non-empty --title");
  }

  let rawBody;
  if (opts.text !== undefined && opts.text !== null) {
    rawBody = String(opts.text);
  } else if (opts.file) {
    const filePath = path.resolve(opts.file);
    if (!fs.existsSync(filePath)) {
      throw new Error(`Input file not found: ${filePath}`);
    }
    rawBody = fs.readFileSync(filePath, "utf8");
  } else {
    throw new Error("addNote requires either --text or --file");
  }

  const bodyNormalized = rawBody.replace(/\r\n/g, "\n");
  const source = String(opts.source || "manual").trim() || "manual";
  const tags = normalizeTags(opts.tags);
  const created_at = opts.createdAt || new Date().toISOString();
  const yyyymmdd = created_at.slice(0, 10).replace(/-/g, "");
  const content_cve1_hash = computeContentCve1Hash(bodyNormalized, title);

  const vaultDir = path.join(repoDir, "notes_vault");
  const entriesDir = path.join(vaultDir, "entries");
  const ledgerPath = path.join(vaultDir, "NOTES_LEDGER.json");
  const indexPath = path.join(vaultDir, "INDEX.md");

  fs.mkdirSync(entriesDir, { recursive: true });

  const ledger = readNotesLedger(ledgerPath);
  const existing = ledger.entries.find(
    (e) => e.content_cve1_hash === content_cve1_hash
  );
  if (existing) {
    return {
      added: false,
      duplicate: true,
      entry: existing,
      ledgerPath,
      indexPath,
    };
  }

  const slug = slugifyTitle(title);
  let shortLen = 8;
  let id = `${yyyymmdd}-${slug}-${content_cve1_hash.slice(0, shortLen)}`;
  let relEntryPath = `entries/${id}.md`;
  let absEntryPath = path.join(vaultDir, relEntryPath);

  while (fs.existsSync(absEntryPath) && shortLen < 32) {
    shortLen += 4;
    id = `${yyyymmdd}-${slug}-${content_cve1_hash.slice(0, shortLen)}`;
    relEntryPath = `entries/${id}.md`;
    absEntryPath = path.join(vaultDir, relEntryPath);
  }

  const entry = {
    id,
    title,
    created_at,
    source,
    tags,
    content_cve1_hash,
    entry_path: relEntryPath,
    bytes: Buffer.byteLength(bodyNormalized, "utf8"),
  };
  if (opts.originPath) {
    entry.origin_path = String(opts.originPath);
  }

  const mdDoc =
    renderFrontmatter(entry) +
    "\n" +
    (bodyNormalized.endsWith("\n") ? bodyNormalized : bodyNormalized + "\n");
  fs.writeFileSync(absEntryPath, mdDoc, "utf8");

  ledger.entries.push(entry);
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + "\n", "utf8");
  appendIndexRow(indexPath, entry);

  return {
    added: true,
    duplicate: false,
    entry,
    entryFilePath: absEntryPath,
    ledgerPath,
    indexPath,
  };
}

function collectNotionFiles(targetPath, out = []) {
  const st = fs.statSync(targetPath);
  if (st.isFile()) {
    const ext = path.extname(targetPath).toLowerCase();
    if (NOTION_EXTS.has(ext)) {
      out.push(targetPath);
    }
    return out;
  }
  if (st.isDirectory()) {
    const entries = fs.readdirSync(targetPath, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const ent of entries) {
      if (EXCLUDED_DIRS.has(ent.name)) continue;
      const full = path.join(targetPath, ent.name);
      if (ent.isDirectory()) {
        collectNotionFiles(full, out);
      } else if (ent.isFile()) {
        const ext = path.extname(ent.name).toLowerCase();
        if (NOTION_EXTS.has(ext)) {
          out.push(full);
        }
      }
    }
  }
  return out;
}

function extractOriginalHeading(ext, rawText, fallbackTitle) {
  if (ext === ".md") {
    const lines = rawText.replace(/\r\n/g, "\n").split("\n");
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const h1 = trimmed.match(/^#\s+(.+?)\s*#*$/);
      if (h1 && h1[1].trim()) {
        return h1[1].trim();
      }
      break;
    }
  }
  return fallbackTitle;
}

export function importNotionExport(opts = {}) {
  const repoDir = path.resolve(opts.repo || process.cwd());
  const importPath = opts.path ? path.resolve(opts.path) : null;
  if (!importPath) {
    throw new Error("--import-notion requires --path <dir_or_md_file>");
  }
  if (!fs.existsSync(importPath)) {
    throw new Error(`Notion export path not found: ${importPath}`);
  }

  const baseTags = normalizeTags(opts.tags);
  const source = String(opts.source || "notion").trim() || "notion";
  const isSingleFile = fs.statSync(importPath).isFile();
  const rootImportDir = isSingleFile ? path.dirname(importPath) : importPath;
  const files = collectNotionFiles(importPath);

  const added = [];
  const duplicates = [];

  for (const full of files) {
    const rel = path.relative(rootImportDir, full).split(path.sep).join("/");
    const ext = path.extname(full).toLowerCase();
    const baseName = path.basename(full);
    const cleanStem = stripNotionUuid(baseName);
    const rawText = fs.readFileSync(full, "utf8");

    const title = extractOriginalHeading(ext, rawText, cleanStem);

    // Derive clean parent folder tags (stripping Notion UUIDs from dir segments)
    const relParts = rel.split("/").slice(0, -1);
    const folderTags = relParts
      .map((seg) => stripNotionUuid(seg))
      .filter(Boolean);
    const combinedTags = normalizeTags([...baseTags, ...folderTags]);

    const noteBody =
      ext === ".csv" && !rawText.trimStart().startsWith("```")
        ? `# ${cleanStem}\n\n\`\`\`csv\n${rawText.replace(/\r\n/g, "\n").trimEnd()}\n\`\`\`\n`
        : rawText;

    const res = addNote({
      repo: repoDir,
      title,
      text: noteBody,
      tags: combinedTags,
      source,
      originPath: rel,
      createdAt: opts.createdAt,
    });

    if (res.added) {
      added.push(res.entry);
    } else {
      duplicates.push(res.entry);
    }
  }

  return {
    repo: repoDir,
    importPath,
    scannedCount: files.length,
    addedCount: added.length,
    duplicateCount: duplicates.length,
    added,
    duplicates,
  };
}

function parseArgs(argv) {
  const opts = {
    mode: null,
    repo: process.cwd(),
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--add") opts.mode = "add";
    else if (a === "--import-notion") opts.mode = "import-notion";
    else if (a === "--repo") opts.repo = argv[++i];
    else if (a === "--title") opts.title = argv[++i];
    else if (a === "--text") opts.text = argv[++i];
    else if (a === "--file") opts.file = argv[++i];
    else if (a === "--tags") opts.tags = argv[++i];
    else if (a === "--source") opts.source = argv[++i];
    else if (a === "--path") opts.path = argv[++i];
    else if (a === "--created-at") opts.createdAt = argv[++i];
    else if (a === "--help" || a === "-h") opts.mode = "help";
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function printHelp() {
  console.log(
    [
      "Usage:",
      '  node note_intake.mjs --add --title "..." (--text "..." | --file <path>) [--tags "t1,t2"] [--source "manual|notion|voice"] [--repo <dir>]',
      '  node note_intake.mjs --import-notion --path <dir_or_md_file> [--tags "t1,t2"] [--repo <dir>]',
    ].join("\n")
  );
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === "help" || !opts.mode) {
    printHelp();
    if (!opts.mode) process.exit(1);
    return;
  }

  if (opts.mode === "add") {
    const res = addNote(opts);
    if (res.duplicate) {
      console.log(
        `DUPLICATE SKIPPED (content_cve1_hash=${res.entry.content_cve1_hash.slice(0, 16)}): ${res.entry.entry_path}`
      );
    } else {
      console.log(
        `ADDED NOTE: ${res.entry.entry_path}\n` +
          `  title             : ${res.entry.title}\n` +
          `  source            : ${res.entry.source}\n` +
          `  tags              : ${res.entry.tags.join(", ") || "-"}\n` +
          `  content_cve1_hash : ${res.entry.content_cve1_hash}`
      );
    }
    return;
  }

  if (opts.mode === "import-notion") {
    const res = importNotionExport(opts);
    console.log(
      `NOTION IMPORT COMPLETE (${res.importPath})\n` +
        `  scanned    : ${res.scannedCount}\n` +
        `  added      : ${res.addedCount}\n` +
        `  duplicates : ${res.duplicateCount}`
    );
    return;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (err) {
    console.error(`ERROR: ${err.message}`);
    process.exit(1);
  }
}
