#!/usr/bin/env node
/**
 * release_and_split.mjs
 * Zero-dependency Node.js 22 ESM CLI for dual-license auditing, append-only
 * version/license bumping (RELEASE_LEDGER.json), and "Public Concept +
 * Private Internal Pro" cryptographic split exports.
 *
 * Modes:
 *   node release_and_split.mjs --audit-license [--repo <dir>]
 *   node release_and_split.mjs --bump --version <X.Y.Z> [--license <SPDX>] [--repo <dir>]
 *   node release_and_split.mjs --public-export --spec <spec.json> --out <targetDir> [--repo <dir>]
 */

import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { hashCVE1 } from "./cve1_hash.mjs";
import {
  MANIFEST_FILENAME,
  scanInventory,
  buildManifest,
  verifyManifest,
  scaffoldRepo,
} from "./stamp_repo.mjs";

const KIT_DIR = path.dirname(fileURLToPath(import.meta.url));
const KIT_REPO_ROOT = path.resolve(KIT_DIR, "..", "..");

const EXCLUDED_WALK_DIRS = new Set([".git", "node_modules", "__pycache__"]);
const SKIP_SPLIT_COPY_FILES = new Set([
  "PROVENANCE_MANIFEST.json",
  "PROVENANCE_MANIFEST.json.ots",
  "PROVENANCE_MANIFEST.json.tsr",
  "PROVENANCE_MANIFEST.json.tsq",
  "PROVENANCE_MANIFEST.json.asc",
  "SHA256SUMS.txt",
  "RELEASE_LEDGER.json",
  "PUBLIC_SPLIT_ATTESTATION.json",
]);

function toPosix(relPath) {
  return relPath.split(path.sep).join("/");
}

function walkRepoFiles(rootDir, currentDir = rootDir, out = []) {
  for (const ent of fs.readdirSync(currentDir, { withFileTypes: true })) {
    if (EXCLUDED_WALK_DIRS.has(ent.name)) continue;
    const full = path.join(currentDir, ent.name);
    if (ent.isDirectory()) {
      walkRepoFiles(rootDir, full, out);
    } else if (ent.isFile()) {
      const rel = toPosix(path.relative(rootDir, full));
      out.push({ full, rel });
    }
  }
  out.sort((a, b) =>
    Buffer.compare(Buffer.from(a.rel, "utf8"), Buffer.from(b.rel, "utf8"))
  );
  return out;
}

function extractYamlScalar(text, key) {
  const re = new RegExp(`^${key}:\\s*(?:"([^"]*)"|'([^']*)'|([^\\n#]+))`, "m");
  const m = text.match(re);
  if (!m) return null;
  return (m[1] ?? m[2] ?? m[3] ?? "").trim() || null;
}

function countYamlKeyOccurrences(text, key) {
  const re = new RegExp(`^${key}:`, "gm");
  return (text.match(re) || []).length;
}

function validateCffText(cffText) {
  const errors = [];
  const cffVersion = extractYamlScalar(cffText, "cff-version");
  const title = extractYamlScalar(cffText, "title");
  const license = extractYamlScalar(cffText, "license");
  const version = extractYamlScalar(cffText, "version");

  if (!cffVersion) errors.push("CITATION.cff missing 'cff-version'");
  if (!title) errors.push("CITATION.cff missing 'title'");
  if (!/^authors:\s*$/m.test(cffText) && !/^authors:\s*\[/m.test(cffText)) {
    errors.push("CITATION.cff missing 'authors'");
  } else if (
    !/^\s*-\s*(?:name|family-names|given-names)\s*:/m.test(cffText) &&
    !/^authors:\s*\[[^\]]+\]/m.test(cffText)
  ) {
    errors.push("CITATION.cff 'authors' has no recognizable author entry");
  }
  if (!license) errors.push("CITATION.cff missing scalar 'license'");
  if (countYamlKeyOccurrences(cffText, "license") > 1) {
    errors.push("CITATION.cff has duplicate 'license' keys");
  }
  if (countYamlKeyOccurrences(cffText, "version") > 1) {
    errors.push("CITATION.cff has duplicate 'version' keys");
  }

  for (const line of cffText.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.+)$/);
    if (kv) {
      const val = kv[2].trim();
      if (
        (val.startsWith('"') && !val.endsWith('"')) ||
        (val.startsWith("'") && !val.endsWith("'"))
      ) {
        errors.push(`CITATION.cff has unclosed quote on key '${kv[1]}'`);
      }
    }
  }

  return {
    ok: errors.length === 0,
    errors,
    cffVersion,
    title,
    license,
    version,
  };
}

function isAgplCompatibleSpdx(val) {
  if (!val || typeof val !== "string") return false;
  const norm = val.trim();
  return /^(?:AGPL-3\.0(?:-or-later|-only)?|SEE LICENSE IN LICENSE)$/i.test(norm);
}

function parsePyprojectLicense(tomlText) {
  const findings = [];
  const lines = tomlText.split(/\r?\n/);
  let section = "";
  let inClassifiers = false;

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i];
    const line = raw.replace(/#.*$/, "").trim();
    if (!line) continue;

    const secMatch = line.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim();
      inClassifiers = false;
      continue;
    }

    if (
      section === "project" ||
      section === "tool.poetry" ||
      section === ""
    ) {
      const licMatch = line.match(/^license\s*=\s*(.+)$/);
      if (licMatch) {
        const rhs = licMatch[1].trim();
        const strMatch = rhs.match(/^["']([^"']+)["']$/);
        if (strMatch) {
          findings.push({ source: `[${section || "root"}].license`, value: strMatch[1] });
        } else {
          const textMatch = rhs.match(/text\s*=\s*["']([^"']+)["']/);
          if (textMatch) {
            findings.push({ source: `[${section || "root"}].license.text`, value: textMatch[1] });
          }
        }
      }

      if (/^classifiers\s*=\s*\[/.test(line)) {
        inClassifiers = !line.includes("]");
      }
      if (inClassifiers || /^classifiers\s*=/.test(line)) {
        const clsMatches = [...line.matchAll(/["'](License\s*::[^"']+)["']/g)];
        for (const cm of clsMatches) {
          findings.push({ source: "classifiers", value: cm[1] });
        }
        if (inClassifiers && line.includes("]")) {
          inClassifiers = false;
        }
      }
    }
  }
  return findings;
}

export function auditDualLicense(repoOrOpts = process.cwd()) {
  const repoDir = path.resolve(
    typeof repoOrOpts === "string"
      ? repoOrOpts
      : repoOrOpts?.repo || process.cwd()
  );

  const checks = [];
  const errors = [];
  const recordCheck = (id, passed, detail) => {
    checks.push({ id, ok: passed, detail });
    if (!passed) errors.push(`[${id}] ${detail}`);
  };

  // (a) LICENSE exists, >= 34,000 bytes, contains AGPLv3 header & version line
  const licensePath = path.join(repoDir, "LICENSE");
  let licenseIsAgpl3 = false;
  if (!fs.existsSync(licensePath) || !fs.statSync(licensePath).isFile()) {
    recordCheck("a_license", false, "Missing LICENSE file at repository root");
  } else {
    const buf = fs.readFileSync(licensePath);
    const txt = buf.toString("utf8");
    const sizeOk = buf.length >= 34000;
    const hasTitle = txt.includes("GNU AFFERO GENERAL PUBLIC LICENSE");
    const hasVer = txt.includes("Version 3, 19 November 2007");
    if (!sizeOk || !hasTitle || !hasVer) {
      const reasons = [];
      if (!sizeOk) reasons.push(`size ${buf.length}B < 34000B`);
      if (!hasTitle) reasons.push("missing 'GNU AFFERO GENERAL PUBLIC LICENSE'");
      if (!hasVer) reasons.push("missing 'Version 3, 19 November 2007'");
      recordCheck("a_license", false, `Invalid LICENSE: ${reasons.join("; ")}`);
    } else {
      licenseIsAgpl3 = true;
      recordCheck("a_license", true, `LICENSE verified (${buf.length} bytes, AGPL-3.0)`);
    }
  }

  // (b) COMMERCIAL_LICENSE.md exists and declares dual-licensing + rights holder
  const commPath = path.join(repoDir, "COMMERCIAL_LICENSE.md");
  if (!fs.existsSync(commPath) || !fs.statSync(commPath).isFile()) {
    recordCheck("b_commercial_license", false, "Missing COMMERCIAL_LICENSE.md");
  } else {
    const commText = fs.readFileSync(commPath, "utf8");
    const hasDual = /dual[- ]licens/i.test(commText) && /commercial/i.test(commText);
    const hasHolder =
      /(?:rights\s*holder|maintained\s+by|copyright(?:\s+holder)?|licensor)[\s:*`_-]+[A-Za-z0-9_.-]+/i.test(
        commText
      );
    if (!hasDual || !hasHolder) {
      const reasons = [];
      if (!hasDual) reasons.push("does not declare dual-licensing + commercial option");
      if (!hasHolder) reasons.push("missing explicit rights holder / maintainer declaration");
      recordCheck(
        "b_commercial_license",
        false,
        `Invalid COMMERCIAL_LICENSE.md: ${reasons.join("; ")}`
      );
    } else {
      recordCheck(
        "b_commercial_license",
        true,
        "COMMERCIAL_LICENSE.md declares dual-licensing & rights holder"
      );
    }
  }

  // (c) NOTICE exists with SPDX-License-Identifier: AGPL-3.0-or-later
  const noticePath = path.join(repoDir, "NOTICE");
  let noticeSpdx = null;
  if (!fs.existsSync(noticePath) || !fs.statSync(noticePath).isFile()) {
    recordCheck("c_notice", false, "Missing NOTICE file");
  } else {
    const noticeText = fs.readFileSync(noticePath, "utf8");
    const m = noticeText.match(/SPDX-License-Identifier:\s*([^\s\r\n]+)/);
    noticeSpdx = m ? m[1].trim() : null;
    if (noticeSpdx !== "AGPL-3.0-or-later") {
      recordCheck(
        "c_notice",
        false,
        `NOTICE missing exact 'SPDX-License-Identifier: AGPL-3.0-or-later' (found: ${noticeSpdx || "none"})`
      );
    } else {
      recordCheck("c_notice", true, "NOTICE includes SPDX-License-Identifier: AGPL-3.0-or-later");
    }
  }

  // (d) CONTRIBUTING.md exists and includes Dual-Licensing Inbound Contribution Grant
  const contribPath = path.join(repoDir, "CONTRIBUTING.md");
  if (!fs.existsSync(contribPath) || !fs.statSync(contribPath).isFile()) {
    recordCheck("d_contributing", false, "Missing CONTRIBUTING.md");
  } else {
    const contribText = fs.readFileSync(contribPath, "utf8");
    if (!contribText.includes("Dual-Licensing Inbound Contribution Grant")) {
      recordCheck(
        "d_contributing",
        false,
        "CONTRIBUTING.md missing 'Dual-Licensing Inbound Contribution Grant'"
      );
    } else {
      recordCheck(
        "d_contributing",
        true,
        "CONTRIBUTING.md includes Dual-Licensing Inbound Contribution Grant"
      );
    }
  }

  // (e) CITATION.cff and .zenodo.json exist, parse cleanly, and agree on license
  const cffPath = path.join(repoDir, "CITATION.cff");
  const zenodoPath = path.join(repoDir, ".zenodo.json");
  let cffParsed = null;
  let zenodoParsed = null;
  const eErrors = [];

  if (!fs.existsSync(cffPath) || !fs.statSync(cffPath).isFile()) {
    eErrors.push("Missing CITATION.cff");
  } else {
    cffParsed = validateCffText(fs.readFileSync(cffPath, "utf8"));
    if (!cffParsed.ok) eErrors.push(...cffParsed.errors);
  }

  if (!fs.existsSync(zenodoPath) || !fs.statSync(zenodoPath).isFile()) {
    eErrors.push("Missing .zenodo.json");
  } else {
    try {
      const z = JSON.parse(fs.readFileSync(zenodoPath, "utf8"));
      if (!z || typeof z !== "object" || Array.isArray(z)) {
        eErrors.push(".zenodo.json must be a JSON object");
      } else {
        zenodoParsed = z;
        if (typeof z.license !== "string" || !z.license.trim()) {
          eErrors.push(".zenodo.json missing non-empty 'license' field");
        }
      }
    } catch (err) {
      eErrors.push(`.zenodo.json failed JSON.parse: ${err.message}`);
    }
  }

  if (cffParsed?.license && zenodoParsed?.license) {
    const cLic = cffParsed.license.trim();
    const zLic = zenodoParsed.license.trim();
    if (cLic !== zLic) {
      eErrors.push(
        `License mismatch between CITATION.cff (${cLic}) and .zenodo.json (${zLic})`
      );
    } else if (
      !/^(?:AGPL-3\.0-or-later|AGPL-3\.0-only|AGPL-3\.0)$/i.test(cLic) ||
      (noticeSpdx && cLic !== noticeSpdx)
    ) {
      eErrors.push(
        `CITATION.cff/.zenodo.json license (${cLic}) disagrees with expected AGPL-3.0-or-later / NOTICE (${noticeSpdx || "missing"})`
      );
    }
  }

  if (eErrors.length > 0) {
    recordCheck("e_citation_zenodo", false, eErrors.join("; "));
  } else {
    recordCheck(
      "e_citation_zenodo",
      true,
      `CITATION.cff and .zenodo.json parse cleanly and agree on '${cffParsed.license}'`
    );
  }

  // (f) root package.json / pyproject.toml (if present) do not carry conflicting license
  const pkgPath = path.join(repoDir, "package.json");
  const pyprojPath = path.join(repoDir, "pyproject.toml");
  const fErrors = [];
  const checkedManifests = [];

  if (fs.existsSync(pkgPath) && fs.statSync(pkgPath).isFile()) {
    checkedManifests.push("package.json");
    try {
      const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
      if (pkg.license !== undefined) {
        const pkgLic =
          typeof pkg.license === "string"
            ? pkg.license
            : pkg.license?.type || JSON.stringify(pkg.license);
        if (licenseIsAgpl3 && !isAgplCompatibleSpdx(pkgLic)) {
          fErrors.push(
            `package.json carries conflicting license '${pkgLic}' when LICENSE is AGPL-3.0`
          );
        }
      }
      if (Array.isArray(pkg.licenses)) {
        for (const l of pkg.licenses) {
          const val = typeof l === "string" ? l : l?.type || "";
          if (licenseIsAgpl3 && !isAgplCompatibleSpdx(val)) {
            fErrors.push(
              `package.json legacy 'licenses' carries conflicting entry '${val}'`
            );
          }
        }
      }
    } catch (err) {
      fErrors.push(`package.json failed JSON.parse: ${err.message}`);
    }
  }

  if (fs.existsSync(pyprojPath) && fs.statSync(pyprojPath).isFile()) {
    checkedManifests.push("pyproject.toml");
    const toml = fs.readFileSync(pyprojPath, "utf8");
    const findings = parsePyprojectLicense(toml);
    for (const f of findings) {
      if (f.source === "classifiers") {
        if (
          licenseIsAgpl3 &&
          !/Affero/i.test(f.value) &&
          !/AGPL/i.test(f.value)
        ) {
          fErrors.push(
            `pyproject.toml classifier '${f.value}' conflicts with AGPL-3.0 LICENSE`
          );
        }
      } else if (licenseIsAgpl3 && !isAgplCompatibleSpdx(f.value)) {
        fErrors.push(
          `pyproject.toml ${f.source} carries conflicting license '${f.value}' when LICENSE is AGPL-3.0`
        );
      }
    }
  }

  if (fErrors.length > 0) {
    recordCheck("f_pkg_pyproject", false, fErrors.join("; "));
  } else {
    const desc =
      checkedManifests.length > 0
        ? `Checked ${checkedManifests.join(", ")}: no license conflict`
        : "No root package.json or pyproject.toml present (clean)";
    recordCheck("f_pkg_pyproject", true, desc);
  }

  return {
    ok: errors.length === 0,
    repo: repoDir,
    detectedLicense: cffParsed?.license || zenodoParsed?.license || noticeSpdx || null,
    checks,
    errors,
  };
}

function readBundledAgplText() {
  const candidates = [
    path.join(KIT_REPO_ROOT, "LICENSE"),
    path.join(KIT_DIR, "LICENSE.AGPL-3.0"),
  ];
  for (const p of candidates) {
    if (fs.existsSync(p)) {
      const txt = fs.readFileSync(p, "utf8");
      if (txt.includes("GNU AFFERO GENERAL PUBLIC LICENSE")) return txt;
    }
  }
  return null;
}

function tryFetchSpdxLicenseTextSync(spdxId) {
  const url = `https://raw.githubusercontent.com/spdx/license-list-data/main/text/${encodeURIComponent(
    spdxId
  )}.txt`;
  try {
    const script = [
      "const ctrl = new AbortController();",
      "const timer = setTimeout(() => ctrl.abort(), 3500);",
      `fetch(${JSON.stringify(url)}, { signal: ctrl.signal })`,
      "  .then(async (r) => {",
      "    clearTimeout(timer);",
      "    if (!r.ok) process.exit(2);",
      "    const t = await r.text();",
      "    if (!t || t.length < 100) process.exit(3);",
      "    process.stdout.write(t);",
      "  })",
      "  .catch(() => process.exit(1));",
    ].join("\n");
    const txt = execFileSync(process.execPath, ["-e", script], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout: 5000,
    });
    return txt || null;
  } catch {
    return null;
  }
}

function upsertYamlScalarLine(text, key, newValue, insertAfterKey = null) {
  const quoted = JSON.stringify(newValue);
  const lines = text.split(/\r?\n/);
  const out = [];
  let replaced = false;
  let skippingBlock = false;
  let blockIndent = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (skippingBlock) {
      const trimmed = line.trim();
      const indent = line.search(/\S/);
      if (trimmed === "" || (indent >= blockIndent && (trimmed.startsWith("-") || indent > 0))) {
        continue;
      }
      skippingBlock = false;
    }

    const keyMatch = line.match(new RegExp(`^(${key}):\\s*(.*)$`));
    if (keyMatch) {
      if (!replaced) {
        out.push(`${key}: ${quoted}`);
        replaced = true;
      }
      const rest = keyMatch[2].trim();
      if (!rest || rest === "|-" || rest === "|+" || rest === "|" || rest === ">-" || rest === ">") {
        skippingBlock = true;
        blockIndent = 1;
      }
      continue;
    }
    out.push(line);
  }

  if (!replaced) {
    if (insertAfterKey) {
      const idx = out.findIndex((l) => new RegExp(`^${insertAfterKey}:`).test(l));
      if (idx !== -1) {
        out.splice(idx + 1, 0, `${key}: ${quoted}`);
      } else {
        out.push(`${key}: ${quoted}`);
      }
    } else {
      out.push(`${key}: ${quoted}`);
    }
  }

  const joined = out.join("\n");
  return joined.endsWith("\n") ? joined : joined + "\n";
}

function removeYamlKey(text, key) {
  const lines = text.split(/\r?\n/);
  const out = [];
  let skippingBlock = false;
  for (const line of lines) {
    if (skippingBlock) {
      const trimmed = line.trim();
      const indent = line.search(/\S/);
      if (trimmed === "" || (indent >= 1 && (trimmed.startsWith("-") || indent > 0))) {
        continue;
      }
      skippingBlock = false;
    }
    const m = line.match(new RegExp(`^${key}:\\s*(.*)$`));
    if (m) {
      const rest = m[1].trim();
      if (!rest || rest === "|-" || rest === "|" || rest === ">-" || rest === ">") {
        skippingBlock = true;
      }
      continue;
    }
    out.push(line);
  }
  const joined = out.join("\n");
  return joined.endsWith("\n") ? joined : joined + "\n";
}

function updatePyprojectToml(tomlText, version, targetLicense, updateLicense) {
  const lines = tomlText.split(/\r?\n/);
  const out = [];
  let section = "";
  let inLicenseTable = false;
  let inClassifiers = false;

  for (let i = 0; i < lines.length; i++) {
    let line = lines[i];
    const trimmed = line.trim();

    const secMatch = trimmed.match(/^\[([^\]]+)\]$/);
    if (secMatch) {
      section = secMatch[1].trim();
      inLicenseTable = false;
      inClassifiers = false;
      out.push(line);
      continue;
    }

    if (inLicenseTable) {
      if (trimmed === "" || /^[A-Za-z0-9_.-]+\s*=/.test(trimmed)) {
        continue;
      }
      inLicenseTable = false;
    }

    if (inClassifiers) {
      if (updateLicense && /License\s*::/i.test(line)) {
        if (trimmed.endsWith("]")) {
          inClassifiers = false;
          out.push("]");
        }
        continue;
      }
      if (trimmed.includes("]")) {
        inClassifiers = false;
      }
      out.push(line);
      continue;
    }

    if (section === "project" || section === "tool.poetry" || section === "") {
      if (/^version\s*=/.test(trimmed)) {
        out.push(`version = ${JSON.stringify(version)}`);
        continue;
      }
      if (updateLicense && /^license\s*=/.test(trimmed)) {
        out.push(`license = ${JSON.stringify(targetLicense)}`);
        continue;
      }
      if (updateLicense && /^license-files\s*=/.test(trimmed)) {
        // Keep license-files if pointing to LICENSE, skip stale extras
        out.push(line);
        continue;
      }
      if (updateLicense && /^classifiers\s*=\s*\[/.test(trimmed)) {
        if (!trimmed.includes("]")) {
          inClassifiers = true;
          out.push(line);
        } else {
          // Single-line classifiers array: strip stale License :: classifiers
          const inner = trimmed
            .replace(/^classifiers\s*=\s*\[/, "")
            .replace(/\]$/, "")
            .split(",")
            .map((s) => s.trim())
            .filter((s) => s && !/License\s*::/i.test(s));
          out.push(`classifiers = [${inner.join(", ")}]`);
        }
        continue;
      }
    }

    out.push(line);
  }

  let res = out.join("\n");
  if (!res.endsWith("\n")) res += "\n";
  return res;
}

function readReleaseLedger(ledgerPath) {
  if (!fs.existsSync(ledgerPath)) {
    return {
      schema: "release-ledger/1",
      append_only: true,
      entries: [],
    };
  }
  const parsed = JSON.parse(fs.readFileSync(ledgerPath, "utf8"));
  if (Array.isArray(parsed)) {
    return {
      schema: "release-ledger/1",
      append_only: true,
      entries: [...parsed],
    };
  }
  return {
    schema: parsed.schema || "release-ledger/1",
    append_only: true,
    ...parsed,
    entries: Array.isArray(parsed.entries) ? [...parsed.entries] : [],
  };
}

export function bumpVersionAndLicense(opts = {}) {
  const repoDir = path.resolve(opts.repo || process.cwd());
  const version = String(opts.version || "").trim();
  if (!version) {
    throw new Error("--bump requires --version <X.Y.Z>");
  }
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(version)) {
    throw new Error(`Invalid semantic version '${version}' (expected X.Y.Z)`);
  }

  const nowIso = opts.timestamp || new Date().toISOString();
  const releaseDate = opts.date || nowIso.slice(0, 10);
  const updateLicense = Boolean(opts.license && String(opts.license).trim());
  const requestedLicense = updateLicense ? String(opts.license).trim() : null;

  // Capture pre-bump CVE/1 root before mutating anything
  const manifestPath = path.join(repoDir, MANIFEST_FILENAME);
  let previous_cve1_root = null;
  if (fs.existsSync(manifestPath)) {
    try {
      const m = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (typeof m.content_cve1_root === "string" && m.content_cve1_root.length === 64) {
        previous_cve1_root = m.content_cve1_root;
      }
    } catch {
      previous_cve1_root = null;
    }
  }
  if (!previous_cve1_root) {
    previous_cve1_root = hashCVE1(scanInventory(repoDir));
  }

  // Determine effective license
  let detectedLicense = null;
  const cffPath = path.join(repoDir, "CITATION.cff");
  const zenodoPath = path.join(repoDir, ".zenodo.json");
  const pkgPath = path.join(repoDir, "package.json");
  const pyprojPath = path.join(repoDir, "pyproject.toml");
  const noticePath = path.join(repoDir, "NOTICE");
  const licensePath = path.join(repoDir, "LICENSE");

  if (fs.existsSync(cffPath)) {
    detectedLicense = extractYamlScalar(fs.readFileSync(cffPath, "utf8"), "license");
  }
  if (!detectedLicense && fs.existsSync(zenodoPath)) {
    try {
      detectedLicense = JSON.parse(fs.readFileSync(zenodoPath, "utf8")).license || null;
    } catch {
      // ignore
    }
  }
  if (!detectedLicense && fs.existsSync(noticePath)) {
    const m = fs
      .readFileSync(noticePath, "utf8")
      .match(/SPDX-License-Identifier:\s*([^\s\r\n]+)/);
    if (m) detectedLicense = m[1].trim();
  }
  const effectiveLicense = requestedLicense || detectedLicense || "AGPL-3.0-or-later";
  const updatedFiles = [];

  // 1. CITATION.cff
  if (fs.existsSync(cffPath)) {
    let cff = fs.readFileSync(cffPath, "utf8");
    cff = upsertYamlScalarLine(cff, "version", version, "license");
    cff = upsertYamlScalarLine(cff, "date-released", releaseDate, "version");
    if (updateLicense) {
      cff = upsertYamlScalarLine(cff, "license", effectiveLicense, "url");
      cff = removeYamlKey(cff, "license-url");
    }
    fs.writeFileSync(cffPath, cff, "utf8");
    updatedFiles.push("CITATION.cff");
  }

  // 2. .zenodo.json
  if (fs.existsSync(zenodoPath)) {
    const z = JSON.parse(fs.readFileSync(zenodoPath, "utf8"));
    z.version = version;
    if (updateLicense) {
      z.license = effectiveLicense;
      if ("license_url" in z) delete z.license_url;
      if ("licenses" in z) delete z.licenses;
      if (
        typeof z.description === "string" &&
        detectedLicense &&
        detectedLicense !== effectiveLicense &&
        z.description.includes(detectedLicense)
      ) {
        z.description = z.description.split(detectedLicense).join(effectiveLicense);
      }
    }
    fs.writeFileSync(zenodoPath, JSON.stringify(z, null, 2) + "\n", "utf8");
    updatedFiles.push(".zenodo.json");
  }

  // 3. package.json (if present)
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
    pkg.version = version;
    if (updateLicense) {
      pkg.license = effectiveLicense;
      if ("licenses" in pkg) delete pkg.licenses;
    }
    fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + "\n", "utf8");
    updatedFiles.push("package.json");
  }

  // 4. pyproject.toml (if present)
  if (fs.existsSync(pyprojPath)) {
    const toml = fs.readFileSync(pyprojPath, "utf8");
    const nextToml = updatePyprojectToml(
      toml,
      version,
      effectiveLicense,
      updateLicense
    );
    fs.writeFileSync(pyprojPath, nextToml, "utf8");
    updatedFiles.push("pyproject.toml");
  }

  // 5. Update NOTICE and LICENSE cleanly if switching license
  if (updateLicense && requestedLicense !== detectedLicense) {
    if (fs.existsSync(noticePath)) {
      let notice = fs.readFileSync(noticePath, "utf8");
      if (/SPDX-License-Identifier:\s*[^\r\n]+/.test(notice)) {
        notice = notice.replace(
          /SPDX-License-Identifier:\s*[^\r\n]+/,
          `SPDX-License-Identifier: ${effectiveLicense}`
        );
      } else {
        notice = `SPDX-License-Identifier: ${effectiveLicense}\n` + notice;
      }
      fs.writeFileSync(noticePath, notice, "utf8");
      updatedFiles.push("NOTICE");
    }

    if (isAgplCompatibleSpdx(effectiveLicense)) {
      const agpl = readBundledAgplText();
      if (agpl) {
        fs.writeFileSync(licensePath, agpl, "utf8");
        updatedFiles.push("LICENSE");
      }
    } else {
      let newLicText = opts.licenseText || null;
      if (!newLicText && opts.fetchLicense !== false) {
        newLicText = tryFetchSpdxLicenseTextSync(effectiveLicense);
      }
      if (!newLicText) {
        newLicText = [
          `SPDX-License-Identifier: ${effectiveLicense}`,
          "",
          `This project release (${version}) is licensed under ${effectiveLicense}.`,
          "Refer to the official SPDX specification for the full license text:",
          `https://spdx.org/licenses/${encodeURIComponent(effectiveLicense)}.html`,
          "",
        ].join("\n");
      }
      fs.writeFileSync(licensePath, newLicText, "utf8");
      updatedFiles.push("LICENSE");
    }
  }

  // 6. Append to RELEASE_LEDGER.json (never overwrite or delete history)
  const ledgerPath = path.join(repoDir, "RELEASE_LEDGER.json");
  const ledger = readReleaseLedger(ledgerPath);
  const entry = {
    version,
    license: effectiveLicense,
    date: nowIso,
    previous_cve1_root,
  };
  if (opts.notes) entry.notes = String(opts.notes);
  ledger.entries.push(entry);
  fs.writeFileSync(ledgerPath, JSON.stringify(ledger, null, 2) + "\n", "utf8");
  updatedFiles.push("RELEASE_LEDGER.json");

  // 7. Re-stamp PROVENANCE_MANIFEST.json if present in repo
  let manifestResult = null;
  if (fs.existsSync(manifestPath)) {
    manifestResult = buildManifest(repoDir);
  }

  return {
    repo: repoDir,
    entry,
    ledgerPath,
    entryCount: ledger.entries.length,
    updatedFiles,
    manifest: manifestResult?.manifest || null,
  };
}

function globToRegExp(pattern) {
  let re = "^";
  let i = 0;
  while (i < pattern.length) {
    const ch = pattern[i];
    if (ch === "*") {
      if (pattern[i + 1] === "*") {
        if (pattern[i + 2] === "/") {
          re += "(?:.*/)?";
          i += 3;
          continue;
        }
        re += ".*";
        i += 2;
        continue;
      }
      re += "[^/]*";
      i += 1;
    } else if (ch === "?") {
      re += "[^/]";
      i += 1;
    } else {
      re += ch.replace(/[.+^${}()|[\]\\]/g, "\\$&");
      i += 1;
    }
  }
  re += "$";
  return new RegExp(re);
}

function matchesPattern(relPath, rawPattern) {
  const pat = String(rawPattern || "").trim().replace(/^\.\//, "");
  if (!pat) return false;
  if (pat === "." || pat === "**" || pat === "**/*" || pat === "*") {
    if (pat !== "*") return true;
  }
  if (pat.includes("*") || pat.includes("?")) {
    return globToRegExp(pat).test(relPath);
  }
  const clean = pat.replace(/\/+$/, "");
  if (!clean) return false;
  return relPath === clean || relPath.startsWith(clean + "/");
}

function matchesAny(relPath, patterns) {
  return Array.isArray(patterns) && patterns.some((p) => matchesPattern(relPath, p));
}

export function exportPublicSplit(opts = {}) {
  const repoDir = path.resolve(opts.repo || process.cwd());
  if (!opts.spec) throw new Error("--public-export requires --spec <spec.json>");
  if (!opts.out) throw new Error("--public-export requires --out <targetDir>");

  const targetDir = path.resolve(opts.out);
  if (targetDir === repoDir || targetDir.startsWith(repoDir + path.sep)) {
    throw new Error(
      `--out (${targetDir}) must be outside source --repo (${repoDir}) to prevent recursive contamination`
    );
  }

  const spec =
    typeof opts.spec === "string"
      ? JSON.parse(fs.readFileSync(path.resolve(opts.spec), "utf8"))
      : opts.spec;

  if (!spec || typeof spec !== "object") {
    throw new Error("Invalid split spec JSON object");
  }
  const include = Array.isArray(spec.include) ? spec.include : [];
  const exclude = Array.isArray(spec.exclude) ? spec.exclude : [];
  if (include.length === 0) {
    throw new Error("Split spec must define a non-empty 'include' array");
  }

  // Compute commitment over FULL private repository before filtering
  const privateInventory = scanInventory(repoDir);
  const private_upstream_cve1_commitment = hashCVE1({
    salt_note: "commitment-v1",
    private_files: privateInventory,
  });

  // Walk source repo and copy ONLY files matching include and NOT matching exclude
  const sourceFiles = walkRepoFiles(repoDir);
  const copiedFiles = [];

  fs.mkdirSync(targetDir, { recursive: true });

  for (const { full, rel } of sourceFiles) {
    if (SKIP_SPLIT_COPY_FILES.has(rel)) continue;
    if (!matchesAny(rel, include)) continue;
    if (matchesAny(rel, exclude)) continue;

    const dest = path.join(targetDir, rel);
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(full, dest);
    copiedFiles.push(rel);
  }

  // Verify zero excluded paths exist after copy
  for (const { rel } of walkRepoFiles(targetDir)) {
    if (matchesAny(rel, exclude)) {
      throw new Error(`Excluded path leaked into targetDir after copy: ${rel}`);
    }
  }

  // Scaffold provenance & dual-license stack into targetDir
  const scaffoldRes = scaffoldRepo({
    repo: targetDir,
    title: spec.title || path.basename(targetDir),
    description:
      spec.description ||
      `${spec.title || path.basename(targetDir)} — public concept release.`,
    version: spec.version || "0.1.0",
    author: spec.author || "Alexdere",
    repoUrl: spec.repoUrl,
    date: opts.date || spec.date,
    force: Boolean(opts.force),
  });

  if (spec.license && !isAgplCompatibleSpdx(spec.license)) {
    bumpVersionAndLicense({
      repo: targetDir,
      version: spec.version || "0.1.0",
      license: spec.license,
      fetchLicense: opts.fetchLicense === true,
    });
  }

  // Re-verify zero excluded paths after scaffolding
  const preAttestationFiles = walkRepoFiles(targetDir).filter(
    (f) => f.rel !== MANIFEST_FILENAME && f.rel !== "PUBLIC_SPLIT_ATTESTATION.json"
  );
  for (const { rel } of preAttestationFiles) {
    if (matchesAny(rel, exclude)) {
      throw new Error(
        `Excluded path present in targetDir after scaffold: ${rel}`
      );
    }
  }

  const timestamp = opts.timestamp || new Date().toISOString();
  const attestationPath = path.join(targetDir, "PUBLIC_SPLIT_ATTESTATION.json");
  const attestation = {
    schema: "public-split-attestation/1",
    split_policy: "public-concept-private-pro",
    timestamp,
    title: spec.title || path.basename(targetDir),
    description: spec.description || null,
    version: spec.version || "0.1.0",
    license: spec.license || "AGPL-3.0-or-later",
    author: spec.author || "Alexdere",
    repo_url: spec.repoUrl || null,
    public_file_count: preAttestationFiles.length + 1,
    copied_source_file_count: copiedFiles.length,
    private_upstream_cve1_commitment,
  };
  fs.writeFileSync(
    attestationPath,
    JSON.stringify(attestation, null, 2) + "\n",
    "utf8"
  );

  // Re-stamp PROVENANCE_MANIFEST.json and assert verification passes
  const stamped = buildManifest(targetDir);
  const verify = verifyManifest(targetDir);
  if (!verify.ok) {
    throw new Error(
      `Public split manifest verification failed: ${verify.errors.join("; ")}`
    );
  }

  return {
    repo: repoDir,
    targetDir,
    copiedFiles,
    scaffoldedWritten: scaffoldRes.written.length,
    attestationPath,
    attestation,
    private_upstream_cve1_commitment,
    manifest: stamped.manifest,
    verify,
  };
}

function parseArgs(argv) {
  const opts = {
    mode: null,
    repo: process.cwd(),
    force: false,
    fetchLicense: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--audit-license") opts.mode = "audit-license";
    else if (a === "--bump") opts.mode = "bump";
    else if (a === "--public-export") opts.mode = "public-export";
    else if (a === "--repo") opts.repo = argv[++i];
    else if (a === "--version") opts.version = argv[++i];
    else if (a === "--license") opts.license = argv[++i];
    else if (a === "--date") opts.date = argv[++i];
    else if (a === "--notes") opts.notes = argv[++i];
    else if (a === "--spec" || a === "--split-config") opts.spec = argv[++i];
    else if (a === "--out") opts.out = argv[++i];
    else if (a === "--force") opts.force = true;
    else if (a === "--no-fetch-license") opts.fetchLicense = false;
    else if (a === "--help" || a === "-h") opts.mode = "help";
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function printHelp() {
  console.log(
    [
      "Usage:",
      "  node release_and_split.mjs --audit-license [--repo <dir>]",
      "  node release_and_split.mjs --bump --version <X.Y.Z> [--license <SPDX>] [--repo <dir>] [--date <YYYY-MM-DD>]",
      "  node release_and_split.mjs --public-export --spec <spec.json> --out <targetDir> [--repo <dir>] [--force]",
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

  if (opts.mode === "audit-license") {
    const res = auditDualLicense(opts.repo);
    console.log(`Dual-License Audit: ${res.repo}`);
    for (const c of res.checks) {
      console.log(`  [${c.ok ? "PASS" : "FAIL"}] ${c.id}: ${c.detail}`);
    }
    if (!res.ok) {
      console.error(`\nFAIL: ${res.errors.length} dual-license check(s) failed.`);
      process.exit(1);
    }
    console.log("\nPASS: Dual-license triangle & citation metadata verified.");
    return;
  }

  if (opts.mode === "bump") {
    const res = bumpVersionAndLicense(opts);
    console.log(
      [
        `Bumped ${res.repo} -> v${res.entry.version} (${res.entry.license})`,
        `  date               : ${res.entry.date}`,
        `  previous_cve1_root : ${res.entry.previous_cve1_root}`,
        `  updated_files      : ${res.updatedFiles.join(", ")}`,
        `  ledger_entries     : ${res.entryCount} (${res.ledgerPath})`,
      ].join("\n")
    );
    return;
  }

  if (opts.mode === "public-export") {
    const res = exportPublicSplit(opts);
    console.log(
      [
        `Public Split Export Complete -> ${res.targetDir}`,
        `  copied_source_files : ${res.copiedFiles.length}`,
        `  public_file_count   : ${res.attestation.public_file_count}`,
        `  split_policy        : ${res.attestation.split_policy}`,
        `  private_commitment  : ${res.private_upstream_cve1_commitment}`,
        `  public_cve1_root    : ${res.verify.content_cve1_root}`,
        `  manifest_verified   : ${res.verify.ok}`,
      ].join("\n")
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
