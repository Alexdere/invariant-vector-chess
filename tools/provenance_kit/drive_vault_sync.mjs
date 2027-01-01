#!/usr/bin/env node
/**
 * drive_vault_sync.mjs
 * Zero-dependency Node.js 22 ESM CLI for append-only repository document
 * inventory (DOCUMENTS_INVENTORY_LEDGER.json + DOCUMENTS_INVENTORY.md) and
 * dual-cloud Google Drive Master Research Vault synchronization via `gdrive`.
 *
 * Hard NO_DELETE invariant: zero code path ever invokes `trash`,
 * `empty-trash`, or `remove-permission`.
 *
 * Modes:
 *   node drive_vault_sync.mjs --inventory-docs [--repo <dir>] [--out-dir <dir>]
 *   node drive_vault_sync.mjs --sync-drive [--vault-name "Alexdere_Master_Research_Vault"]
 *       [--state-file <path>] [--repos-json <path>] [--repo <dir>]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hashCVE1 } from "./cve1_hash.mjs";
import { MANIFEST_FILENAME, scanInventory } from "./stamp_repo.mjs";

export const APPEND_ONLY_POLICY = true;

export const DEFAULT_REPOS = [
  "invariant-vector-chess",
  "eidola-unified_ag",
  "constraint-first-theory",
  "worldbuilding_maps",
  "eidola_workstation",
  "fundamental-relations-organized_2a",
  "fundamental-relations-organized",
  "exploration-Collatz-and-its-related-conjectures",
  "graphmap",
  "new11.aug",
  "concepts-and-designs",
  "fundamental-relations",
];

const UTILITY_SUBFOLDERS = ["_Master_Inventory", "_Inbox_Notes_and_Ideas"];

const EXCLUDED_DIRS = new Set([".git", "node_modules", "__pycache__"]);
const DOC_EXTS = new Set([".md", ".html", ".cff", ".pdf", ".txt"]);
const DOC_BASENAMES = new Set(["NOTICE", "LICENSE", "llms.txt"]);
const INVENTORY_OUTPUT_NAMES = new Set([
  "DOCUMENTS_INVENTORY_LEDGER.json",
  "DOCUMENTS_INVENTORY.md",
]);

const SECTION_ORDER = [
  "Root & Atlas",
  "notree_core & Bench",
  "versions/",
  "branches/",
  "exploring_related_math/",
  "app/",
  "tools/",
  "notes_vault/",
];

const ALLOWED_GDRIVE_READONLY = new Set(["search", "ls", "info", "url"]);
const ALLOWED_GDRIVE_MUTATE = new Set(["mkdir", "upload"]);
const FORBIDDEN_GDRIVE_OPS = new Set([
  "trash",
  "empty-trash",
  "remove-permission",
  "delete",
]);

const DEFAULT_PACE_MS = 650;
const DEFAULT_BACKOFF_MS = [6000, 15000, 30000, 45000];

function toPosix(relPath) {
  return relPath.split(path.sep).join("/");
}

function sha256Buffer(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function sleepSync(ms) {
  if (!ms || ms <= 0) return;
  const sab = new SharedArrayBuffer(4);
  Atomics.wait(new Int32Array(sab), 0, 0, ms);
}

function tryGit(repoDir, args) {
  try {
    return execFileSync("git", args, {
      cwd: repoDir,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return null;
  }
}

function batchFirstGitDates(repoDir) {
  const map = new Map();
  const inside = tryGit(repoDir, ["rev-parse", "--is-inside-work-tree"]);
  if (!inside || inside.trim() !== "true") return map;

  const logOut = tryGit(repoDir, [
    "-c",
    "core.quotePath=false",
    "log",
    "--relative",
    "--name-only",
    "--format=COMMIT:%aI",
    "--reverse",
    "--",
    ".",
  ]);
  if (!logOut) return map;

  let currentDate = null;
  for (const rawLine of logOut.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) continue;
    if (line.startsWith("COMMIT:")) {
      currentDate = line.slice(7).trim() || null;
    } else if (currentDate && !map.has(line)) {
      map.set(line, currentDate);
    }
  }
  return map;
}

function isDocArtifact(relPosix) {
  const base = path.posix.basename(relPosix);
  if (DOC_BASENAMES.has(base)) return true;
  const ext = path.posix.extname(base).toLowerCase();
  return DOC_EXTS.has(ext);
}

function walkDocArtifacts(rootDir, ledgerPath, mdPath, currentDir = rootDir, out = []) {
  const absLedger = path.resolve(ledgerPath);
  const absMd = path.resolve(mdPath);
  const outDir = path.dirname(absLedger);

  for (const ent of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (EXCLUDED_DIRS.has(ent.name)) continue;
    const full = path.join(currentDir, ent.name);
    if (ent.isDirectory()) {
      walkDocArtifacts(rootDir, ledgerPath, mdPath, full, out);
    } else if (ent.isFile()) {
      const resolved = path.resolve(full);
      if (resolved === absLedger || resolved === absMd) continue;
      if (
        path.dirname(resolved) === outDir &&
        INVENTORY_OUTPUT_NAMES.has(ent.name)
      ) {
        continue;
      }
      const rel = toPosix(path.relative(rootDir, full));
      if (isDocArtifact(rel)) {
        out.push({ full, rel });
      }
    }
  }
  out.sort((a, b) =>
    Buffer.compare(Buffer.from(a.rel, "utf8"), Buffer.from(b.rel, "utf8"))
  );
  return out;
}

function extractDocTitle(rel, ext, text) {
  const base = path.posix.basename(rel);
  if (ext === ".pdf") return base;

  if (ext === ".cff") {
    const m = text.match(/^title:\s*(?:"([^"]*)"|'([^']*)'|([^\n#]+))/m);
    if (m) return (m[1] ?? m[2] ?? m[3] ?? "").trim() || base;
  }

  if (ext === ".html") {
    const tm = text.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (tm) {
      const clean = tm[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (clean) return clean;
    }
    const h1m = text.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
    if (h1m) {
      const clean = h1m[1].replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
      if (clean) return clean;
    }
    return base;
  }

  if (ext === ".md") {
    // Check YAML frontmatter title first if present
    const fm = text.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    if (fm) {
      const tm = fm[1].match(/^title:\s*(?:"([^"]*)"|'([^']*)'|([^\n#]+))/m);
      if (tm) {
        const t = (tm[1] ?? tm[2] ?? tm[3] ?? "").trim();
        if (t) return t;
      }
    }
    const h1 = text.match(/^#\s+(.+?)\s*#*$/m);
    if (h1 && h1[1].trim()) {
      return h1[1].trim().replace(/`/g, "");
    }
  }

  if (base === "LICENSE") {
    return "GNU Affero General Public License v3.0 (LICENSE)";
  }

  for (const line of text.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    return trimmed.slice(0, 120);
  }
  return base;
}

function extractRegimeStamp(rel, ext, text) {
  if (ext === ".pdf") return null;

  const head = text.split(/\r?\n/).slice(0, 40).join("\n");
  const stampMatch = head.match(
    /\[((?:CORE(?:\s*\+\s*ASSOCIATIVE MEMORY)?|HOST\s*\/\s*BRIDGE|HYBRID(?:\s*\/\s*COMPRESSION CANDIDATE)?|AUXILIARY(?:\s*YARDSTICK)?|EXPLORATORY ALGEBRA|OUTSIDE CORE FOCUS|ARCHIVE)[^\]\n]*)\]/i
  );
  if (stampMatch) {
    return `[${stampMatch[1].trim()}]`;
  }

  const explicitLine = head.match(/Regime(?:\s+Stamp)?\s*:\**\s*`?(\[[^\]]+\])`?/i);
  if (explicitLine) {
    return explicitLine[1].trim();
  }

  if (rel.startsWith("versions/v0_original_google_doc/")) {
    return "[ARCHIVE · DEFECTIVE BASELINE]";
  }
  if (rel.startsWith("versions/v1_invariant_vector_core/")) {
    return "[CORE · 0-TREE]";
  }
  if (rel.startsWith("branches/04_")) {
    return "[HYBRID / COMPRESSION CANDIDATE · EXPLICIT NON-0-TREE]";
  }
  if (rel.startsWith("branches/10_")) {
    return "[HOST / BRIDGE · EIDOLA INTEROP]";
  }
  if (rel.startsWith("branches/")) {
    return "[CORE · 0-TREE]";
  }
  if (rel.startsWith("exploring_related_math/")) {
    return "[EXPLORATORY ALGEBRA]";
  }
  if (rel.startsWith("app/")) {
    return "[HOST / BRIDGE · EIDOLA INTEROP]";
  }
  if (rel.startsWith("notree_core/")) {
    return "[CORE · 0-TREE]";
  }
  if (rel.startsWith("tools/provenance_kit/")) {
    return "[HOST / PROVENANCE KIT]";
  }
  return null;
}

function classifySection(rel) {
  if (rel.startsWith("notree_core/") || rel.startsWith("notree_bench/") || rel.startsWith("adapters/") || rel.startsWith("hybrids/")) {
    return "notree_core & Bench";
  }
  if (rel.startsWith("versions/")) return "versions/";
  if (rel.startsWith("branches/")) return "branches/";
  if (rel.startsWith("exploring_related_math/")) return "exploring_related_math/";
  if (rel.startsWith("app/")) return "app/";
  if (rel.startsWith("tools/")) return "tools/";
  if (rel.startsWith("notes_vault/")) return "notes_vault/";
  if (!rel.includes("/") || rel.startsWith(".github/") || rel.startsWith("docs/")) {
    return "Root & Atlas";
  }
  return "Other Docs";
}

function countLinesAndWords(ext, text) {
  if (ext === ".pdf") return { lines: 0, words: 0 };
  if (!text) return { lines: 0, words: 0 };
  const strippedTrailing = text.replace(/\r?\n$/, "");
  const lines = strippedTrailing === "" ? 0 : strippedTrailing.split(/\r?\n/).length;
  const trimmed = text.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return { lines, words };
}

function readInventoryLedger(ledgerPath) {
  if (!fs.existsSync(ledgerPath)) {
    return {
      schema: "documents-inventory-ledger/1",
      append_only: true,
      no_delete: true,
      last_scanned_at: null,
      records: [],
      status_notes: [],
    };
  }
  const parsed = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
  return {
    schema: parsed.schema || "documents-inventory-ledger/1",
    append_only: true,
    no_delete: true,
    last_scanned_at: parsed.last_scanned_at || null,
    records: Array.isArray(parsed.records) ? [...parsed.records] : [],
    status_notes: Array.isArray(parsed.status_notes) ? [...parsed.status_notes] : [],
  };
}

function mdEscape(val) {
  return String(val ?? "")
    .replace(/\|/g, "\\|")
    .replace(/\r?\n/g, " ")
    .trim();
}

function renderInventoryMarkdown(repoDir, ledger, activePathSet, missingPathSet) {
  // Latest record per path for the active view
  const latestByPath = new Map();
  const revCountByPath = new Map();
  for (const r of ledger.records) {
    revCountByPath.set(r.path, (revCountByPath.get(r.path) || 0) + 1);
    const prev = latestByPath.get(r.path);
    if (!prev || (r.revision || 1) >= (prev.revision || 1)) {
      latestByPath.set(r.path, r);
    }
  }

  const activeDocs = [...latestByPath.values()].filter((r) =>
    activePathSet.has(r.path)
  );
  const missingDocs = [...latestByPath.values()].filter((r) =>
    missingPathSet.has(r.path)
  );

  const totalBytes = activeDocs.reduce((acc, d) => acc + (d.bytes || 0), 0);
  const totalWords = activeDocs.reduce((acc, d) => acc + (d.words || 0), 0);

  const grouped = new Map();
  for (const sec of SECTION_ORDER) grouped.set(sec, []);
  for (const doc of [...activeDocs, ...missingDocs]) {
    const sec = classifySection(doc.path);
    if (!grouped.has(sec)) grouped.set(sec, []);
    grouped.get(sec).push(doc);
  }
  for (const list of grouped.values()) {
    list.sort((a, b) =>
      Buffer.compare(Buffer.from(a.path, "utf8"), Buffer.from(b.path, "utf8"))
    );
  }

  const lines = [
    `# Documents Inventory — \`${path.basename(repoDir)}\``,
    "",
    `> **Append-Only Ledger:** \`DOCUMENTS_INVENTORY_LEDGER.json\` (\`append_only: true\`, \`no_delete: true\`)  `,
    `> **Last Scanned:** \`${ledger.last_scanned_at}\` | **Active Docs:** \`${activeDocs.length}\` | **Total Ledger Rows:** \`${ledger.records.length}\` | **Missing Preserved:** \`${missingDocs.length}\` | **Active Bytes:** \`${totalBytes.toLocaleString("en-US")}\` | **Active Words:** \`${totalWords.toLocaleString("en-US")}\``,
    "",
    "## Section Summary",
    "",
    "| Section | Docs | Bytes | Words |",
    "|---|---:|---:|---:|",
  ];

  for (const [sec, items] of grouped.entries()) {
    if (items.length === 0 && !SECTION_ORDER.includes(sec)) continue;
    const secBytes = items
      .filter((i) => activePathSet.has(i.path))
      .reduce((a, b) => a + (b.bytes || 0), 0);
    const secWords = items
      .filter((i) => activePathSet.has(i.path))
      .reduce((a, b) => a + (b.words || 0), 0);
    lines.push(
      `| ${sec} | ${items.length} | ${secBytes.toLocaleString("en-US")} | ${secWords.toLocaleString("en-US")} |`
    );
  }

  for (const [sec, items] of grouped.entries()) {
    if (items.length === 0 && !SECTION_ORDER.includes(sec)) continue;
    lines.push("", `## ${sec}`, "");
    if (items.length === 0) {
      lines.push("_No matching documentation artifacts in this section yet._");
      continue;
    }
    lines.push(
      "| Path | Title | Ext | Bytes | Lines | Words | Rev | Regime Stamp | First Git Date | SHA-256 (12) | CVE/1 (12) |",
      "|---|---|---|---:|---:|---:|---:|---|---|---|---|"
    );
    for (const d of items) {
      const statusBadge = missingPathSet.has(d.path) ? " `[MISSING]`" : "";
      const revStr = `${d.revision || 1}`;
      lines.push(
        `| \`${mdEscape(d.path)}\`${statusBadge} | ${mdEscape(d.title)} | \`${mdEscape(d.ext || "-")}\` | ${d.bytes} | ${d.lines} | ${d.words} | ${revStr} | ${mdEscape(d.regime_stamp || "-")} | ${mdEscape(d.first_git_date || "-")} | \`${(d.sha256 || "").slice(0, 12)}\` | \`${(d.cve1_hash || "").slice(0, 12)}\` |`
      );
    }
  }

  lines.push("");
  return lines.join("\n");
}

export function inventoryDocs(opts = {}) {
  const repoDir = path.resolve(opts.repo || process.cwd());
  const outDir = path.resolve(
    opts.outDir || path.join(repoDir, "docs", "inventory")
  );
  const ledgerPath = path.join(outDir, "DOCUMENTS_INVENTORY_LEDGER.json");
  const mdPath = path.join(outDir, "DOCUMENTS_INVENTORY.md");
  const nowIso = opts.timestamp || new Date().toISOString();

  const gitDates = batchFirstGitDates(repoDir);
  const rawDocs = walkDocArtifacts(repoDir, ledgerPath, mdPath);
  const scanned = rawDocs.map(({ full, rel }) => {
    const buf = fs.readFileSync(full);
    const ext = path.posix.extname(rel).toLowerCase();
    const text = ext === ".pdf" ? "" : buf.toString("utf8");
    const { lines, words } = countLinesAndWords(ext, text);
    return {
      path: rel,
      title: extractDocTitle(rel, ext, text),
      ext,
      bytes: buf.length,
      lines,
      words,
      sha256: sha256Buffer(buf),
      cve1_hash: hashCVE1(buf),
      regime_stamp: extractRegimeStamp(rel, ext, text),
      first_git_date: gitDates.get(rel) || null,
    };
  });

  const ledger = readInventoryLedger(ledgerPath);

  // Build lookup structures WITHOUT mutating any existing record in ledger.records
  const existingPairs = new Set(
    ledger.records.map((r) => `${r.path}\0${r.sha256}`)
  );
  const latestByPath = new Map();
  const maxRevByPath = new Map();
  for (const r of ledger.records) {
    const rev = typeof r.revision === "number" ? r.revision : 1;
    maxRevByPath.set(r.path, Math.max(maxRevByPath.get(r.path) || 0, rev));
    const prev = latestByPath.get(r.path);
    if (!prev || rev >= (prev.revision || 1)) {
      latestByPath.set(r.path, r);
    }
  }

  let appendedCount = 0;
  let supersededCount = 0;
  const activePathSet = new Set(scanned.map((d) => d.path));

  for (const doc of scanned) {
    const pairKey = `${doc.path}\0${doc.sha256}`;
    const priorLatest = latestByPath.get(doc.path);

    if (existingPairs.has(pairKey)) {
      // Exact (path, sha256) record remains untouched forever.
      // Check if previously marked missing_from_disk and now restored
      const lastNote = [...ledger.status_notes]
        .reverse()
        .find((n) => n.path === doc.path);
      if (lastNote && lastNote.type === "missing_from_disk") {
        ledger.status_notes.push({
          type: "restored_on_disk",
          path: doc.path,
          sha256: doc.sha256,
          detected_at: nowIso,
          note: "Previously missing file observed on disk again.",
        });
      }
      continue;
    }

    const nextRev = (maxRevByPath.get(doc.path) || 0) + 1;
    const supersedes_sha256 = priorLatest ? priorLatest.sha256 : null;
    if (priorLatest) supersededCount++;

    const newRow = {
      ...doc,
      revision: nextRev,
      supersedes_sha256,
      recorded_at: nowIso,
      status: "present",
    };
    ledger.records.push(newRow);
    existingPairs.add(pairKey);
    maxRevByPath.set(doc.path, nextRev);
    latestByPath.set(doc.path, newRow);
    appendedCount++;
  }

  // Detect any previously tracked path missing from disk -> append status note, NEVER delete row
  const missingPathSet = new Set();
  for (const [trackedPath, latestRec] of latestByPath.entries()) {
    if (activePathSet.has(trackedPath)) continue;
    missingPathSet.add(trackedPath);
    const lastNote = [...ledger.status_notes]
      .reverse()
      .find((n) => n.path === trackedPath);
    const alreadyNoted =
      lastNote &&
      lastNote.type === "missing_from_disk" &&
      lastNote.last_seen_sha256 === latestRec.sha256;
    if (!alreadyNoted) {
      ledger.status_notes.push({
        type: "missing_from_disk",
        path: trackedPath,
        last_seen_sha256: latestRec.sha256,
        last_seen_revision: latestRec.revision || 1,
        detected_at: nowIso,
        note: "File absent from disk during scan; existing ledger rows preserved under append-only policy.",
      });
    }
  }

  ledger.last_scanned_at = nowIso;

  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + "\n", "utf8");

  const markdown = renderInventoryMarkdown(
    repoDir,
    ledger,
    activePathSet,
    missingPathSet
  );
  fs.writeFileSync(mdPath, markdown, "utf8");

  return {
    repo: repoDir,
    outDir,
    ledgerPath,
    mdPath,
    scannedCount: scanned.length,
    appendedCount,
    supersededCount,
    missingCount: missingPathSet.size,
    totalRecords: ledger.records.length,
    ledger,
  };
}

function assertSafeGdriveArgs(args) {
  if (!Array.isArray(args) || args.length < 2) {
    throw new Error(`Invalid gdrive command arguments: ${JSON.stringify(args)}`);
  }
  const [namespace, op] = args;
  for (const token of args) {
    if (FORBIDDEN_GDRIVE_OPS.has(String(token))) {
      throw new Error(
        `NO_DELETE_POLICY_VIOLATION: forbidden gdrive operation '${token}'`
      );
    }
  }
  if (namespace === "readonly" && ALLOWED_GDRIVE_READONLY.has(op)) return;
  if (namespace === "mutate" && ALLOWED_GDRIVE_MUTATE.has(op)) return;
  throw new Error(
    `NO_DELETE_POLICY_VIOLATION: gdrive command '${namespace} ${op}' is outside append-only allowlist`
  );
}

function defaultGdriveRunner(args) {
  return execFileSync("gdrive", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

function folderUrl(id) {
  return `https://drive.google.com/drive/folders/${id}`;
}

function fileUrl(id, mimeType) {
  if (mimeType === "application/vnd.google-apps.document") {
    return `https://docs.google.com/document/d/${id}/edit`;
  }
  if (mimeType === "application/vnd.google-apps.folder") {
    return folderUrl(id);
  }
  return `https://drive.google.com/file/d/${id}/view`;
}

function parseGdriveJson(raw) {
  const trimmed = String(raw || "").trim();
  if (!trimmed || trimmed === "null") return null;
  return JSON.parse(trimmed);
}

function extractDriveObject(parsed, fallbackName) {
  const obj = Array.isArray(parsed) ? parsed[0] : parsed;
  if (!obj || typeof obj !== "object" || !obj.id) {
    throw new Error(
      `Unexpected gdrive JSON response for '${fallbackName}': ${JSON.stringify(parsed)}`
    );
  }
  return obj;
}

function loadReposList(reposJsonPath) {
  if (!reposJsonPath) return [...DEFAULT_REPOS];
  const resolved = path.resolve(reposJsonPath);
  const parsed = JSON.parse(fs.readFileSync(resolved, "utf8"));
  const arr = Array.isArray(parsed)
    ? parsed
    : Array.isArray(parsed?.repos)
      ? parsed.repos
      : [];
  const names = arr
    .map((item) => (typeof item === "string" ? item : item?.name))
    .map((s) => String(s || "").trim())
    .filter(Boolean);
  if (names.length === 0) {
    throw new Error(`No repository names found in --repos-json (${resolved})`);
  }
  return names;
}

function readVaultState(stateFilePath) {
  if (!fs.existsSync(stateFilePath)) {
    return {
      schema: "drive-vault-state/1",
      append_only_policy: APPEND_ONLY_POLICY,
      no_delete: true,
      vault: null,
      folders: {},
      files: [],
      sync_history: [],
    };
  }
  const parsed = JSON.parse(fs.readFileSync(stateFilePath, "utf8"));
  return {
    schema: parsed.schema || "drive-vault-state/1",
    append_only_policy: APPEND_ONLY_POLICY,
    no_delete: true,
    vault: parsed.vault || null,
    folders: parsed.folders && typeof parsed.folders === "object" ? { ...parsed.folders } : {},
    files: Array.isArray(parsed.files) ? [...parsed.files] : [],
    sync_history: Array.isArray(parsed.sync_history) ? [...parsed.sync_history] : [],
  };
}

export function syncDriveVault(opts = {}) {
  if (!APPEND_ONLY_POLICY) {
    throw new Error("APPEND_ONLY_POLICY must remain true");
  }

  const repoDir = path.resolve(opts.repo || process.cwd());
  const repoName = path.basename(repoDir);
  const vaultName = String(opts.vaultName || "Alexdere_Master_Research_Vault").trim();
  const stateFile = path.resolve(
    opts.stateFile || path.join(repoDir, "docs", "inventory", "DRIVE_VAULT_STATE.json")
  );
  const repos = loadReposList(opts.reposJson);
  const dateStr = opts.date || new Date().toISOString().slice(0, 10);
  const nowIso = opts.timestamp || new Date().toISOString();

  const runner = opts.runner || defaultGdriveRunner;
  const sleepFn = opts.sleep || sleepSync;
  const paceMs = typeof opts.paceMs === "number" ? opts.paceMs : DEFAULT_PACE_MS;
  const backoffMs = Array.isArray(opts.backoffMs)
    ? opts.backoffMs
    : DEFAULT_BACKOFF_MS;

  let lastCallTs = 0;

  function callGdrive(args) {
    assertSafeGdriveArgs(args);
    for (let attempt = 0; attempt <= backoffMs.length; attempt++) {
      if (lastCallTs > 0 && paceMs > 0) {
        const elapsed = Date.now() - lastCallTs;
        if (elapsed < paceMs) {
          sleepFn(paceMs - elapsed);
        }
      }
      try {
        const out = runner(args);
        lastCallTs = Date.now();
        return out;
      } catch (err) {
        lastCallTs = Date.now();
        const combined = [
          err?.message || "",
          err?.stderr ? String(err.stderr) : "",
          err?.stdout ? String(err.stdout) : "",
        ].join("\n");
        const isRateLimit =
          /rateLimitExceeded|userRateLimitExceeded|Quota exceeded|quotaExceeded|429|Too Many Requests/i.test(
            combined
          );
        if (isRateLimit && attempt < backoffMs.length) {
          sleepFn(backoffMs[attempt]);
          continue;
        }
        throw err;
      }
    }
  }

  function searchExact(name, parentId, type = null) {
    const args = ["readonly", "search", "--name-exact", name];
    if (parentId) args.push("--parent-id", parentId);
    if (type) args.push("--type", type);
    args.push("--json");
    const raw = callGdrive(args);
    const list = parseGdriveJson(raw);
    if (!Array.isArray(list)) return null;
    return (
      list.find(
        (item) =>
          item &&
          item.name === name &&
          !item.trashed &&
          (!type || type !== "folder" || item.mimeType === "application/vnd.google-apps.folder")
      ) || null
    );
  }

  function ensureFolder(name, parentId) {
    const existing = searchExact(name, parentId || "root", "folder");
    if (existing) {
      return {
        id: existing.id,
        name: existing.name,
        parent_id: parentId || "root",
        url: existing.webViewLink || folderUrl(existing.id),
        created: false,
      };
    }
    const args = ["mutate", "mkdir", name];
    if (parentId && parentId !== "root") {
      args.push("--parent", parentId);
    }
    args.push("--json");
    const raw = callGdrive(args);
    const createdObj = extractDriveObject(parseGdriveJson(raw), name);
    return {
      id: createdObj.id,
      name: createdObj.name || name,
      parent_id: parentId || "root",
      url: createdObj.webViewLink || folderUrl(createdObj.id),
      created: true,
    };
  }

  function uploadSnapshot({ localPath, remoteName, folderInfo, convertToDoc }) {
    const existing =
      searchExact(remoteName, folderInfo.id) ||
      (convertToDoc && remoteName.endsWith(".md")
        ? searchExact(remoteName.slice(0, -3), folderInfo.id)
        : null);

    const localSha256 = sha256Buffer(fs.readFileSync(localPath));

    if (existing) {
      return {
        name: existing.name || remoteName,
        requested_name: remoteName,
        id: existing.id,
        url: existing.webViewLink || fileUrl(existing.id, existing.mimeType),
        mime_type: existing.mimeType || null,
        folder: folderInfo.name,
        folder_id: folderInfo.id,
        folder_url: folderInfo.url,
        sha256: localSha256,
        fallback_raw_md: false,
        status: "already_present",
        synced_at: nowIso,
      };
    }

    let uploadedObj = null;
    let fallbackRawMd = false;

    if (convertToDoc) {
      try {
        const raw = callGdrive([
          "mutate",
          "upload",
          localPath,
          "--parent",
          folderInfo.id,
          "--mime-type",
          "application/vnd.google-apps.document",
          "--json",
        ]);
        uploadedObj = extractDriveObject(parseGdriveJson(raw), remoteName);
      } catch {
        // Fallback cleanly to raw .md upload if Google Doc conversion fails
        fallbackRawMd = true;
      }
    }

    if (!uploadedObj) {
      const raw = callGdrive([
        "mutate",
        "upload",
        localPath,
        "--parent",
        folderInfo.id,
        "--json",
      ]);
      uploadedObj = extractDriveObject(parseGdriveJson(raw), remoteName);
    }

    return {
      name: uploadedObj.name || remoteName,
      requested_name: remoteName,
      id: uploadedObj.id,
      url: uploadedObj.webViewLink || fileUrl(uploadedObj.id, uploadedObj.mimeType),
      mime_type: uploadedObj.mimeType || (fallbackRawMd ? "text/markdown" : null),
      folder: folderInfo.name,
      folder_id: folderInfo.id,
      folder_url: folderInfo.url,
      sha256: localSha256,
      fallback_raw_md: fallbackRawMd,
      status: "uploaded",
      synced_at: nowIso,
    };
  }

  // 1. Idempotently resolve/create vault root + utility subfolders + repo subfolders
  const vaultFolder = ensureFolder(vaultName, "root");
  const folderMap = {};

  for (const utilName of UTILITY_SUBFOLDERS) {
    folderMap[utilName] = ensureFolder(utilName, vaultFolder.id);
  }
  const allRepos = repos.includes(repoName) ? repos : [repoName, ...repos];
  for (const rName of allRepos) {
    folderMap[rName] = ensureFolder(rName, vaultFolder.id);
  }

  // 2. Stage timestamped snapshot files inside temp directory
  const scratchDir = fs.mkdtempSync(path.join(os.tmpdir(), "drive-vault-sync-"));
  const uploadedFiles = [];

  try {
    // 2a. PROVENANCE_MANIFEST_<date>_<shortRoot>.json
    const manifestPath = path.join(repoDir, MANIFEST_FILENAME);
    let manifestObj;
    if (fs.existsSync(manifestPath)) {
      manifestObj = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
    } else {
      const files = scanInventory(repoDir);
      manifestObj = {
        schema: "provenance-manifest/1",
        project: { title: repoName },
        summary: {
          file_count: files.length,
          total_bytes: files.reduce((a, b) => a + b.bytes, 0),
        },
        content_cve1_root: hashCVE1(files),
        files,
      };
    }
    const shortRoot = String(manifestObj.content_cve1_root || "000000000000").slice(0, 12);
    const manifestSnapName = `PROVENANCE_MANIFEST_${dateStr}_${shortRoot}.json`;
    const manifestSnapPath = path.join(scratchDir, manifestSnapName);
    fs.writeFileSync(
      manifestSnapPath,
      JSON.stringify(manifestObj, null, 2) + "\n",
      "utf8"
    );

    uploadedFiles.push(
      uploadSnapshot({
        localPath: manifestSnapPath,
        remoteName: manifestSnapName,
        folderInfo: folderMap[repoName] || folderMap["_Master_Inventory"],
        convertToDoc: false,
      })
    );

    // 2b. DOCUMENTS_INVENTORY_<date>.md
    const existingInvMd = path.join(repoDir, "docs", "inventory", "DOCUMENTS_INVENTORY.md");
    let invMdText;
    if (fs.existsSync(existingInvMd)) {
      invMdText = fs.readFileSync(existingInvMd, "utf8");
    } else {
      const tmpInvOut = path.join(scratchDir, "inv_out");
      const invRes = inventoryDocs({ repo: repoDir, outDir: tmpInvOut });
      invMdText = fs.readFileSync(invRes.mdPath, "utf8");
    }
    const invSnapName = `DOCUMENTS_INVENTORY_${dateStr}.md`;
    const invSnapPath = path.join(scratchDir, invSnapName);
    fs.writeFileSync(invSnapPath, invMdText, "utf8");

    uploadedFiles.push(
      uploadSnapshot({
        localPath: invSnapPath,
        remoteName: invSnapName,
        folderInfo: folderMap["_Master_Inventory"],
        convertToDoc: true,
      })
    );

    // 2c. PLAYBOOK_AND_REVIEW_<date>.md
    const playbookCandidates = [
      path.join(repoDir, "docs", "PROVENANCE_ORGANIZATION_AND_LLM_PLAYBOOK.md"),
      path.join(repoDir, "WHERE_WE_ARE.md"),
      path.join(repoDir, "README.md"),
    ];
    const playbookSrc = playbookCandidates.find((p) => fs.existsSync(p));
    if (playbookSrc) {
      const pbSnapName = `PLAYBOOK_AND_REVIEW_${dateStr}.md`;
      const pbSnapPath = path.join(scratchDir, pbSnapName);
      fs.copyFileSync(playbookSrc, pbSnapPath);
      uploadedFiles.push(
        uploadSnapshot({
          localPath: pbSnapPath,
          remoteName: pbSnapName,
          folderInfo: folderMap["_Master_Inventory"],
          convertToDoc: true,
        })
      );
    }

    // 2d. Optional notes vault index snapshot to _Inbox_Notes_and_Ideas
    const notesIndexPath = path.join(repoDir, "notes_vault", "INDEX.md");
    if (fs.existsSync(notesIndexPath)) {
      const notesSnapName = `NOTES_VAULT_INDEX_${dateStr}.md`;
      const notesSnapPath = path.join(scratchDir, notesSnapName);
      fs.copyFileSync(notesIndexPath, notesSnapPath);
      uploadedFiles.push(
        uploadSnapshot({
          localPath: notesSnapPath,
          remoteName: notesSnapName,
          folderInfo: folderMap["_Inbox_Notes_and_Ideas"],
          convertToDoc: true,
        })
      );
    }
  } finally {
    fs.rmSync(scratchDir, { recursive: true, force: true });
  }

  // 3. Persist append-only state JSON
  const state = readVaultState(stateFile);
  state.vault = {
    name: vaultFolder.name,
    id: vaultFolder.id,
    url: vaultFolder.url,
  };
  for (const [fName, fInfo] of Object.entries(folderMap)) {
    state.folders[fName] = {
      id: fInfo.id,
      name: fInfo.name,
      url: fInfo.url,
      parent_id: fInfo.parent_id,
    };
  }
  const knownFileKeys = new Set(
    state.files.map((f) => `${f.folder_id}:${f.id}:${f.requested_name || f.name}`)
  );
  for (const uf of uploadedFiles) {
    const key = `${uf.folder_id}:${uf.id}:${uf.requested_name || uf.name}`;
    if (!knownFileKeys.has(key)) {
      state.files.push(uf);
      knownFileKeys.add(key);
    }
  }
  state.sync_history.push({
    synced_at: nowIso,
    repo: repoName,
    vault_id: vaultFolder.id,
    folders_resolved: Object.keys(folderMap).length,
    snapshots_processed: uploadedFiles.length,
    snapshots_uploaded: uploadedFiles.filter((f) => f.status === "uploaded").length,
  });

  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state, null, 2) + "\n", "utf8");

  return {
    vault: vaultFolder,
    folders: folderMap,
    uploadedFiles,
    stateFile,
    state,
  };
}

function parseArgs(argv) {
  const opts = {
    mode: null,
    repo: process.cwd(),
    vaultName: "Alexdere_Master_Research_Vault",
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--inventory-docs") opts.mode = "inventory-docs";
    else if (a === "--sync-drive") opts.mode = "sync-drive";
    else if (a === "--repo") opts.repo = argv[++i];
    else if (a === "--out-dir") opts.outDir = argv[++i];
    else if (a === "--vault-name") opts.vaultName = argv[++i];
    else if (a === "--state-file") opts.stateFile = argv[++i];
    else if (a === "--repos-json") opts.reposJson = argv[++i];
    else if (a === "--date") opts.date = argv[++i];
    else if (a === "--help" || a === "-h") opts.mode = "help";
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function printHelp() {
  console.log(
    [
      "Usage:",
      "  node drive_vault_sync.mjs --inventory-docs [--repo <dir>] [--out-dir <dir>]",
      '  node drive_vault_sync.mjs --sync-drive [--vault-name "Alexdere_Master_Research_Vault"] [--state-file <path>] [--repos-json <path>] [--repo <dir>]',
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

  if (opts.mode === "inventory-docs") {
    const res = inventoryDocs(opts);
    console.log(
      [
        `Document Inventory Updated (${res.repo})`,
        `  scanned_docs   : ${res.scannedCount}`,
        `  appended_rows  : ${res.appendedCount}`,
        `  new_revisions  : ${res.supersededCount}`,
        `  missing_marked : ${res.missingCount}`,
        `  total_records  : ${res.totalRecords}`,
        `  ledger_path    : ${res.ledgerPath}`,
        `  markdown_path  : ${res.mdPath}`,
      ].join("\n")
    );
    return;
  }

  if (opts.mode === "sync-drive") {
    const res = syncDriveVault(opts);
    console.log(
      [
        `Drive Vault Sync Complete: ${res.vault.name}`,
        `  vault_url      : ${res.vault.url}`,
        `  folders_synced : ${Object.keys(res.folders).length}`,
        `  snapshots      : ${res.uploadedFiles.length}`,
        `  state_file     : ${res.stateFile}`,
      ].join("\n")
    );
    for (const f of res.uploadedFiles) {
      console.log(
        `  - [${f.status}${f.fallback_raw_md ? " raw-md-fallback" : ""}] ${f.folder}/${f.name} -> ${f.url}`
      );
    }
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
