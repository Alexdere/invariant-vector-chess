#!/usr/bin/env node
/**
 * batch_github_provenance.mjs
 * Zero-dependency Node.js 22 ESM CLI for auditing and rolling out the
 * AGPL-3.0-or-later dual-license + CITATION.cff + .zenodo.json + CVE/1
 * PROVENANCE_MANIFEST.json + GitHub Actions release timestamp stack across
 * an entire GitHub account via `gh` and `git`.
 *
 * Usage:
 *   node batch_github_provenance.mjs --audit [--owner Alexdere]
 *   node batch_github_provenance.mjs --apply [--owner Alexdere] \
 *     (--repos r1,r2,... | --all-unlicensed) \
 *     [--author Alexdere] [--version 0.1.0] [--push] [--force]
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { scaffoldRepo, verifyManifest } from "./stamp_repo.mjs";

const STACK_FILES = [
  "LICENSE",
  "COMMERCIAL_LICENSE.md",
  "NOTICE",
  "CITATION.cff",
  ".zenodo.json",
  "PROVENANCE_MANIFEST.json",
];
const WORKFLOW_PATH = ".github/workflows/provenance-release.yml";

function run(cmd, args, opts = {}) {
  return execFileSync(cmd, args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    ...opts,
  }).trim();
}

function tryRun(cmd, args, opts = {}) {
  try {
    return { ok: true, out: run(cmd, args, opts) };
  } catch (err) {
    return { ok: false, err };
  }
}

function listRepos(owner) {
  const raw = run("gh", [
    "repo",
    "list",
    owner,
    "--limit",
    "100",
    "--json",
    "name,url,description,licenseInfo,defaultBranchRef,visibility,isArchived",
  ]);
  return JSON.parse(raw);
}

function checkRepoFiles(owner, repoName, hasBranch) {
  const result = {};
  for (const f of STACK_FILES) result[f] = false;
  result.workflow = false;
  if (!hasBranch) return result;

  const rootRes = tryRun("gh", [
    "api",
    `/repos/${owner}/${repoName}/contents`,
    "--jq",
    ".[].name",
  ]);
  if (rootRes.ok && rootRes.out) {
    const names = new Set(rootRes.out.split("\n").map((s) => s.trim()).filter(Boolean));
    for (const f of STACK_FILES) result[f] = names.has(f);
  }

  const wfRes = tryRun("gh", [
    "api",
    `/repos/${owner}/${repoName}/contents/${WORKFLOW_PATH}`,
    "--jq",
    ".name",
  ]);
  if (wfRes.ok && wfRes.out.trim() === "provenance-release.yml") {
    result.workflow = true;
  }
  return result;
}

function mark(v) {
  return v ? "yes" : " - ";
}

function pad(s, n) {
  const str = String(s ?? "");
  return str.length >= n ? str.slice(0, n) : str + " ".repeat(n - str.length);
}

function auditOwner(owner) {
  const repos = listRepos(owner);
  console.log(`\nProvenance Audit for GitHub account: ${owner} (${repos.length} repositories)\n`);

  const header = [
    pad("REPO", 34),
    pad("BRANCH", 8),
    pad("LIC", 10),
    pad("LICENSE", 7),
    pad("COMM", 5),
    pad("NOTC", 5),
    pad("CFF", 4),
    pad("ZEN", 4),
    pad("MANIF", 5),
    pad("WF", 3),
  ].join("  ");
  console.log(header);
  console.log("-".repeat(header.length));

  let complete = 0;
  let empty = 0;
  let archived = 0;
  let unlicensed = 0;

  for (const r of repos) {
    const branch = r.defaultBranchRef?.name || "";
    const licKey = r.licenseInfo?.key || (branch ? "none" : "empty");
    const isEmpty = !branch;
    if (isEmpty) empty++;
    if (r.isArchived) archived++;
    if (!isEmpty && !r.isArchived && (!r.licenseInfo || r.licenseInfo.key === "other")) {
      unlicensed++;
    }

    const flags = checkRepoFiles(owner, r.name, !isEmpty);
    const allPresent =
      STACK_FILES.every((f) => flags[f]) && flags.workflow;
    if (allPresent) complete++;

    const tag = r.isArchived ? `${r.name} [arch]` : isEmpty ? `${r.name} [empty]` : r.name;
    console.log(
      [
        pad(tag, 34),
        pad(branch || "-", 8),
        pad(licKey, 10),
        pad(mark(flags["LICENSE"]), 7),
        pad(mark(flags["COMMERCIAL_LICENSE.md"]), 5),
        pad(mark(flags["NOTICE"]), 5),
        pad(mark(flags["CITATION.cff"]), 4),
        pad(mark(flags[".zenodo.json"]), 4),
        pad(mark(flags["PROVENANCE_MANIFEST.json"]), 5),
        pad(mark(flags.workflow), 3),
      ].join("  ")
    );
  }

  console.log(
    `\nSummary: ${repos.length} total | ${complete} full-stack | ${unlicensed} unlicensed/other (non-empty, active) | ${empty} empty | ${archived} archived`
  );
  console.log(
    `\nTip: Apply to specific repos (dry run by default; add --push to push):\n` +
      `  node tools/provenance_kit/batch_github_provenance.mjs --apply --owner ${owner} --repos repo1,repo2\n` +
      `  node tools/provenance_kit/batch_github_provenance.mjs --apply --owner ${owner} --all-unlicensed --push\n`
  );
}

function applyRepos(opts) {
  const owner = opts.owner;
  const all = listRepos(owner);
  const byName = new Map(all.map((r) => [r.name, r]));

  let targets = [];
  if (opts.allUnlicensed) {
    targets = all.filter(
      (r) =>
        !r.isArchived &&
        Boolean(r.defaultBranchRef?.name) &&
        (!r.licenseInfo || r.licenseInfo.key === "other")
    );
  } else if (opts.repos && opts.repos.length > 0) {
    for (const name of opts.repos) {
      const r = byName.get(name);
      if (!r) {
        console.error(`SKIP ${name}: repository not found under ${owner}`);
        continue;
      }
      if (r.isArchived) {
        console.error(`SKIP ${name}: repository is archived`);
        continue;
      }
      if (!r.defaultBranchRef?.name) {
        console.error(`SKIP ${name}: repository is empty (no default branch)`);
        continue;
      }
      targets.push(r);
    }
  } else {
    throw new Error("Specify either --repos r1,r2,... or --all-unlicensed with --apply");
  }

  if (targets.length === 0) {
    console.log("No eligible repositories selected.");
    return;
  }

  console.log(
    `Applying provenance stack to ${targets.length} repos (mode: ${opts.push ? "COMMIT + PUSH" : "DRY-RUN (no push)"})...`
  );

  for (const r of targets) {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), `prov-batch-${r.name}-`));
    try {
      const cloneUrl = `${r.url}.git`;
      console.log(`\n=== ${owner}/${r.name} (${r.defaultBranchRef.name}) ===`);
      run("git", ["clone", "--depth", "1", "--branch", r.defaultBranchRef.name, cloneUrl, tmpDir]);

      const scaffold = scaffoldRepo({
        repo: tmpDir,
        title: r.name,
        description:
          r.description ||
          `${r.name} — open-source research and software by ${opts.author}.`,
        author: opts.author,
        authorUrl: `https://github.com/${owner}`,
        repoUrl: r.url,
        version: opts.version,
        force: opts.force,
      });

      const verify = verifyManifest(tmpDir);
      if (!verify.ok) {
        throw new Error(`Manifest verification failed for ${r.name}: ${verify.errors.join("; ")}`);
      }

      const status = run("git", ["status", "--short"], { cwd: tmpDir });
      console.log(
        `  written=${scaffold.written.length} skipped=${scaffold.skipped.length} files=${verify.file_count}`
      );
      console.log(`  content_cve1_root : ${verify.content_cve1_root}`);
      console.log(`  manifest_sha256   : ${verify.manifest_sha256}`);

      if (!status) {
        console.log("  No changes to commit.");
        continue;
      }

      if (!opts.push) {
        console.log("  [DRY-RUN] Would commit & push:\n" + status.split("\n").map((l) => "    " + l).join("\n"));
        continue;
      }

      run("git", ["add", "-A"], { cwd: tmpDir });
      run(
        "git",
        [
          "commit",
          "-m",
          "feat(provenance): add AGPLv3 dual-license, CITATION.cff, Zenodo metadata, CVE/1 manifest, and release workflow",
        ],
        { cwd: tmpDir }
      );
      run("git", ["push", "origin", r.defaultBranchRef.name], { cwd: tmpDir });
      console.log(`  PUSHED ${owner}/${r.name} -> ${r.defaultBranchRef.name}`);

      if (opts.tag) {
        run(
          "git",
          [
            "tag",
            "-a",
            opts.tag,
            "-m",
            `${opts.tag}: AGPL-3.0-or-later dual-license, CITATION.cff, Zenodo metadata, CVE/1 provenance manifest, and automated release timestamping`,
          ],
          { cwd: tmpDir }
        );
        run("git", ["push", "origin", opts.tag], { cwd: tmpDir });
        console.log(`  TAGGED & PUSHED ${owner}/${r.name} -> ${opts.tag}`);
      }
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  }
}

function parseArgs(argv) {
  const opts = {
    mode: "audit",
    owner: "Alexdere",
    author: "Alexdere",
    version: "0.1.0",
    tag: null,
    repos: [],
    allUnlicensed: false,
    push: false,
    force: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--audit") opts.mode = "audit";
    else if (a === "--apply") opts.mode = "apply";
    else if (a === "--all-unlicensed") opts.allUnlicensed = true;
    else if (a === "--push") opts.push = true;
    else if (a === "--force") opts.force = true;
    else if (a === "--owner") opts.owner = argv[++i];
    else if (a === "--author") opts.author = argv[++i];
    else if (a === "--version") opts.version = argv[++i];
    else if (a === "--tag") opts.tag = argv[++i];
    else if (a === "--repos") {
      opts.repos = String(argv[++i] || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
    } else if (a === "--help" || a === "-h") opts.mode = "help";
    else throw new Error(`Unknown argument: ${a}`);
  }
  return opts;
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  if (opts.mode === "help") {
    console.log(
      [
        "Usage:",
        "  node batch_github_provenance.mjs --audit [--owner Alexdere]",
        "  node batch_github_provenance.mjs --apply [--owner Alexdere] (--repos r1,r2,... | --all-unlicensed) [--author Alexdere] [--version 0.1.0] [--push] [--tag v0.1.0] [--force]",
        "",
        "Modes:",
        "  --audit            Inspect all repositories under --owner and report license/citation/manifest/workflow status (default).",
        "  --apply            Clone selected repos into temp dirs, run scaffoldRepo() + verifyManifest(), and commit+push ONLY if --push is set.",
        "  --all-unlicensed   With --apply, select all non-empty, non-archived repos with missing or 'other' licenseInfo.",
        "  --repos r1,r2      With --apply, comma-separated repository names.",
        "  --push             With --apply, commit and push changes to origin (omitting performs a dry run).",
        "  --tag <name>       With --apply --push, also create and push an annotated release tag (triggers Actions + Zenodo).",
        "  --force            Overwrite existing license/citation files when scaffolding.",
      ].join("\n")
    );
    return;
  }

  if (opts.mode === "apply") {
    applyRepos(opts);
  } else {
    auditOwner(opts.owner);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
