import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { hashCVE1 } from "./cve1_hash.mjs";
import { scanInventory, verifyManifest, scaffoldRepo } from "./stamp_repo.mjs";
import {
  auditDualLicense,
  bumpVersionAndLicense,
  exportPublicSplit,
} from "./release_and_split.mjs";
import { addNote, importNotionExport, stripNotionUuid } from "./note_intake.mjs";
import {
  APPEND_ONLY_POLICY,
  DEFAULT_REPOS,
  inventoryDocs,
  syncDriveVault,
} from "./drive_vault_sync.mjs";

const KIT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(KIT_DIR, "..", "..");
const RELEASE_CLI = path.join(KIT_DIR, "release_and_split.mjs");
const NOTE_CLI = path.join(KIT_DIR, "note_intake.mjs");
const DRIVE_CLI = path.join(KIT_DIR, "drive_vault_sync.mjs");

function runCli(scriptPath, args, expectFail = false) {
  try {
    const out = execFileSync(process.execPath, [scriptPath, ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    if (expectFail) {
      assert.fail(`Expected CLI failure, but succeeded: ${scriptPath} ${args.join(" ")}`);
    }
    return { ok: true, out };
  } catch (err) {
    if (!expectFail) {
      throw new Error(
        `Unexpected CLI failure (${scriptPath} ${args.join(" ")}): ${err.stderr || err.message}`
      );
    }
    return {
      ok: false,
      status: err.status,
      stdout: String(err.stdout || ""),
      stderr: String(err.stderr || ""),
    };
  }
}

const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), "prov-lifecycle-vault-"));

try {
  // 0. Non-mutating verification on real monorepo root
  const rootAudit = runCli(RELEASE_CLI, ["--audit-license", "--repo", REPO_ROOT]);
  assert.ok(rootAudit.out.includes("PASS"), "Real monorepo should pass --audit-license");

  const realInvOut = path.join(tmpRoot, "real_repo_inv");
  const realInvRes = inventoryDocs({ repo: REPO_ROOT, outDir: realInvOut });
  assert.ok(
    realInvRes.scannedCount >= 50,
    `Expected >= 50 docs in real monorepo, got ${realInvRes.scannedCount}`
  );
  assert.ok(
    realInvRes.ledger.records.some((r) =>
      r.path.startsWith("versions/v0_original_google_doc/")
    ),
    "Real monorepo inventory must include versions/v0_original_google_doc/*"
  );
  assert.ok(
    realInvRes.ledger.records.some((r) => r.first_git_date !== null),
    "Batch git log should populate first_git_date in real git repo"
  );
  console.log(
    `PASS 0: Real monorepo audit + read-only inventoryDocs (${realInvRes.scannedCount} docs, outDir in tmp)`
  );

  // 1. Test --audit-license on clean scaffold & failure injections
  const licRepo = path.join(tmpRoot, "lic_repo");
  fs.mkdirSync(licRepo, { recursive: true });
  fs.writeFileSync(path.join(licRepo, "README.md"), "# Test Concept\n", "utf8");
  scaffoldRepo({
    repo: licRepo,
    title: "Test Concept",
    description: "Synthetic test repo.",
    author: "Alexdere",
    version: "0.1.0",
  });

  const cleanAudit = runCli(RELEASE_CLI, ["--audit-license", "--repo", licRepo]);
  assert.ok(cleanAudit.out.includes("PASS"));
  assert.equal(auditDualLicense(licRepo).ok, true);

  // Break CONTRIBUTING.md -> must fail non-zero
  const contribPath = path.join(licRepo, "CONTRIBUTING.md");
  const origContrib = fs.readFileSync(contribPath, "utf8");
  fs.writeFileSync(contribPath, "# Contributing\n\nSend PRs.\n", "utf8");
  const failContrib = runCli(
    RELEASE_CLI,
    ["--audit-license", "--repo", licRepo],
    true
  );
  assert.notEqual(failContrib.status, 0);
  assert.ok(failContrib.stderr.includes("Dual-Licensing Inbound Contribution Grant") || failContrib.stdout.includes("Dual-Licensing Inbound Contribution Grant"));
  fs.writeFileSync(contribPath, origContrib, "utf8");

  // Add conflicting MIT package.json -> must fail non-zero
  const pkgPath = path.join(licRepo, "package.json");
  fs.writeFileSync(
    pkgPath,
    JSON.stringify({ name: "test-concept", version: "0.1.0", license: "MIT" }, null, 2) + "\n",
    "utf8"
  );
  const failPkg = runCli(RELEASE_CLI, ["--audit-license", "--repo", licRepo], true);
  assert.notEqual(failPkg.status, 0);
  assert.ok(
    (failPkg.stdout + failPkg.stderr).includes("MIT"),
    "Expected MIT conflict reported"
  );

  // Fix package.json to AGPL-3.0-or-later and test pyproject.toml conflict
  fs.writeFileSync(
    pkgPath,
    JSON.stringify(
      {
        name: "test-concept",
        version: "0.1.0",
        license: "AGPL-3.0-or-later",
        licenses: [{ type: "AGPL-3.0-or-later" }],
      },
      null,
      2
    ) + "\n",
    "utf8"
  );
  const pyprojPath = path.join(licRepo, "pyproject.toml");
  fs.writeFileSync(
    pyprojPath,
    '[project]\nname = "test-concept"\nversion = "0.1.0"\nlicense = "MIT"\n',
    "utf8"
  );
  const failPyproj = runCli(RELEASE_CLI, ["--audit-license", "--repo", licRepo], true);
  assert.notEqual(failPyproj.status, 0);

  fs.writeFileSync(
    pyprojPath,
    '[project]\nname = "test-concept"\nversion = "0.1.0"\nlicense = "AGPL-3.0-or-later"\n',
    "utf8"
  );
  runCli(RELEASE_CLI, ["--audit-license", "--repo", licRepo]);

  // Mismatch between CITATION.cff and .zenodo.json must fail non-zero
  const zenPath = path.join(licRepo, ".zenodo.json");
  const origZen = fs.readFileSync(zenPath, "utf8");
  const badZen = JSON.parse(origZen);
  badZen.license = "MIT";
  fs.writeFileSync(zenPath, JSON.stringify(badZen, null, 2) + "\n", "utf8");
  const failZen = runCli(RELEASE_CLI, ["--audit-license", "--repo", licRepo], true);
  assert.notEqual(failZen.status, 0);
  fs.writeFileSync(zenPath, origZen, "utf8");

  console.log("PASS 1: --audit-license (clean scaffold pass + CONTRIBUTING/MIT/pyproject/CFF-Zenodo failures)");

  // 2. Test --bump (version + optional license switch + append-only RELEASE_LEDGER.json)
  // Re-stamp before bump so manifest matches current files
  scaffoldRepo({
    repo: licRepo,
    title: "Test Concept",
    description: "Synthetic test repo.",
    author: "Alexdere",
    version: "0.1.0",
  });

  runCli(RELEASE_CLI, ["--bump", "--version", "0.2.0", "--repo", licRepo]);
  let ledger = JSON.parse(
    fs.readFileSync(path.join(licRepo, "RELEASE_LEDGER.json"), "utf8")
  );
  assert.equal(ledger.entries.length, 1);
  assert.equal(ledger.entries[0].version, "0.2.0");
  assert.equal(ledger.entries[0].license, "AGPL-3.0-or-later");
  assert.match(ledger.entries[0].previous_cve1_root, /^[0-9a-f]{64}$/);
  assert.ok(fs.readFileSync(path.join(licRepo, "CITATION.cff"), "utf8").includes('version: "0.2.0"'));
  assert.equal(
    JSON.parse(fs.readFileSync(path.join(licRepo, ".zenodo.json"), "utf8")).version,
    "0.2.0"
  );
  assert.equal(
    JSON.parse(fs.readFileSync(pkgPath, "utf8")).version,
    "0.2.0"
  );
  assert.ok(fs.readFileSync(pyprojPath, "utf8").includes('version = "0.2.0"'));

  // Second bump switching license cleanly (offline --no-fetch-license)
  runCli(RELEASE_CLI, [
    "--bump",
    "--version",
    "0.3.0",
    "--license",
    "Apache-2.0",
    "--no-fetch-license",
    "--repo",
    licRepo,
  ]);
  ledger = JSON.parse(
    fs.readFileSync(path.join(licRepo, "RELEASE_LEDGER.json"), "utf8")
  );
  assert.equal(ledger.entries.length, 2, "RELEASE_LEDGER.json must remain append-only");
  assert.equal(ledger.entries[0].version, "0.2.0", "First ledger entry must stay intact");
  assert.equal(ledger.entries[0].license, "AGPL-3.0-or-later");
  assert.equal(ledger.entries[1].version, "0.3.0");
  assert.equal(ledger.entries[1].license, "Apache-2.0");
  assert.notEqual(
    ledger.entries[1].previous_cve1_root,
    ledger.entries[0].previous_cve1_root
  );

  const pkgAfter = JSON.parse(fs.readFileSync(pkgPath, "utf8"));
  assert.equal(pkgAfter.license, "Apache-2.0");
  assert.equal("licenses" in pkgAfter, false, "Stale legacy 'licenses' field must be removed");
  const cffAfter = fs.readFileSync(path.join(licRepo, "CITATION.cff"), "utf8");
  assert.ok(cffAfter.includes('license: "Apache-2.0"'));
  assert.ok(!cffAfter.includes("AGPL-3.0-or-later"));
  assert.equal(verifyManifest(licRepo).ok, true, "Manifest must verify after bump");
  console.log("PASS 2: --bump (version + clean license switch + append-only RELEASE_LEDGER.json)");

  // 3. Test --public-export (Public Concept + Private Internal Pro safe split)
  const privRepo = path.join(tmpRoot, "private_pro_repo");
  const pubOut = path.join(tmpRoot, "public_concept_repo");
  fs.mkdirSync(path.join(privRepo, "docs"), { recursive: true });
  fs.mkdirSync(path.join(privRepo, "private_pro"), { recursive: true });
  fs.writeFileSync(path.join(privRepo, "README.md"), "# Public Concept\n", "utf8");
  fs.writeFileSync(path.join(privRepo, "docs", "paper.md"), "# Paper Overview\n", "utf8");
  fs.writeFileSync(
    path.join(privRepo, "private_pro", "secret_weights.bin"),
    "TOP_SECRET_WEIGHTS_DO_NOT_LEAK\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(privRepo, "docs", "secret_notes.md"),
    "INTERNAL ONLY\n",
    "utf8"
  );
  fs.writeFileSync(path.join(privRepo, ".env.prod"), "API_KEY=supersecret\n", "utf8");

  const expectedPrivateCommitment = hashCVE1({
    salt_note: "commitment-v1",
    private_files: scanInventory(privRepo),
  });

  const specPath = path.join(tmpRoot, "split_spec.json");
  fs.writeFileSync(
    specPath,
    JSON.stringify(
      {
        title: "Public Concept Repo",
        description: "Open concept without private weights.",
        version: "1.0.0",
        license: "AGPL-3.0-or-later",
        author: "Alexdere",
        repoUrl: "https://github.com/Alexdere/public-concept-repo",
        include: ["README.md", "docs/"],
        exclude: ["private_pro/", "docs/secret_notes.md", ".env*"],
      },
      null,
      2
    ),
    "utf8"
  );

  runCli(RELEASE_CLI, [
    "--public-export",
    "--spec",
    specPath,
    "--out",
    pubOut,
    "--repo",
    privRepo,
  ]);

  assert.ok(fs.existsSync(path.join(pubOut, "README.md")));
  assert.ok(fs.existsSync(path.join(pubOut, "docs", "paper.md")));
  assert.equal(
    fs.existsSync(path.join(pubOut, "private_pro", "secret_weights.bin")),
    false,
    "Secret file must be absent in public export"
  );
  assert.equal(
    fs.existsSync(path.join(pubOut, "docs", "secret_notes.md")),
    false,
    "Excluded doc must be absent in public export"
  );
  assert.equal(
    fs.existsSync(path.join(pubOut, ".env.prod")),
    false,
    "Excluded .env must be absent in public export"
  );

  const attestation = JSON.parse(
    fs.readFileSync(path.join(pubOut, "PUBLIC_SPLIT_ATTESTATION.json"), "utf8")
  );
  assert.equal(attestation.split_policy, "public-concept-private-pro");
  assert.match(attestation.private_upstream_cve1_commitment, /^[0-9a-f]{64}$/);
  assert.equal(attestation.private_upstream_cve1_commitment, expectedPrivateCommitment);
  assert.ok(attestation.public_file_count >= 10);
  assert.ok(attestation.timestamp);

  // Ensure no private path string leaked into attestation or manifest
  const manifestRaw = fs.readFileSync(path.join(pubOut, "PROVENANCE_MANIFEST.json"), "utf8");
  assert.ok(!manifestRaw.includes("secret_weights.bin"));
  assert.ok(!manifestRaw.includes("secret_notes.md"));
  assert.equal(verifyManifest(pubOut).ok, true, "Public export manifest must verify");
  assert.equal(auditDualLicense(pubOut).ok, true, "Public export must pass license audit");
  console.log("PASS 3: --public-export (zero secret leakage + 64-hex CVE/1 commitment + verified manifest)");

  // 4. Test note_intake.mjs (--add, simulated Notion export with 32-hex UUIDs, deduplication)
  const notesRepo = path.join(tmpRoot, "notes_repo");
  fs.mkdirSync(notesRepo, { recursive: true });

  runCli(NOTE_CLI, [
    "--add",
    "--title",
    "Voice Conjecture",
    "--text",
    "Spectral stiffening happens under pinching.",
    "--tags",
    "math,voice",
    "--source",
    "voice",
    "--repo",
    notesRepo,
  ]);

  // Duplicate add must be deduplicated
  const dupAdd = runCli(NOTE_CLI, [
    "--add",
    "--title",
    "Voice Conjecture",
    "--text",
    "Spectral stiffening happens under pinching.",
    "--tags",
    "math,voice",
    "--source",
    "voice",
    "--repo",
    notesRepo,
  ]);
  assert.ok(dupAdd.out.includes("DUPLICATE"));

  // Build simulated Notion export with 32-hex UUIDs
  const notionDir = path.join(tmpRoot, "notion_export");
  const subDir = path.join(notionDir, "Research Dump aabbccddeeff00112233445566778899");
  fs.mkdirSync(subDir, { recursive: true });
  fs.writeFileSync(
    path.join(notionDir, "My Idea 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d.md"),
    "# My Idea: Preserved Heading\n\nBody paragraph about zero-search fields.\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(subDir, "Scratch Pad 0123456789abcdef0123456789abcdef.txt"),
    "Plain text idea without H1.\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(subDir, "Benchmarks fedcba9876543210fedcba9876543210.csv"),
    "model,elo\nv1,221.4\n",
    "utf8"
  );

  assert.equal(stripNotionUuid("My Idea 1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d.md"), "My Idea");

  runCli(NOTE_CLI, [
    "--import-notion",
    "--path",
    notionDir,
    "--tags",
    "imported",
    "--repo",
    notesRepo,
  ]);
  // Re-import same Notion export -> all 3 must deduplicate!
  const notionRun2 = importNotionExport({ repo: notesRepo, path: notionDir });
  assert.equal(notionRun2.addedCount, 0);
  assert.equal(notionRun2.duplicateCount, 3);

  const notesLedger = JSON.parse(
    fs.readFileSync(path.join(notesRepo, "notes_vault", "NOTES_LEDGER.json"), "utf8")
  );
  assert.equal(notesLedger.entries.length, 4);

  const notionMdEntry = notesLedger.entries.find((e) =>
    e.title.includes("Preserved Heading")
  );
  assert.ok(notionMdEntry, "Original H1 heading must be preserved");
  assert.ok(
    !/[0-9a-f]{32}/.test(notionMdEntry.entry_path),
    "Entry filename must not contain Notion 32-hex UUID"
  );

  const txtEntry = notesLedger.entries.find((e) => e.title === "Scratch Pad");
  assert.ok(txtEntry, "UUID-stripped filename must become title when no H1 exists");
  assert.ok(txtEntry.tags.includes("Research Dump"), "Folder tag must strip UUID too");

  const entryContent = fs.readFileSync(
    path.join(notesRepo, "notes_vault", notionMdEntry.entry_path),
    "utf8"
  );
  for (const key of ["id:", "title:", "created_at:", "source:", "tags:", "content_cve1_hash:"]) {
    assert.ok(entryContent.includes(key), `Frontmatter missing ${key}`);
  }
  const indexMd = fs.readFileSync(path.join(notesRepo, "notes_vault", "INDEX.md"), "utf8");
  assert.ok(indexMd.includes("Voice Conjecture"));
  assert.ok(indexMd.includes("My Idea: Preserved Heading"));

  // Also test --add --file and single-file --import-notion
  const rawMemoPath = path.join(tmpRoot, "memo.txt");
  fs.writeFileSync(rawMemoPath, "File-based voice transcript.\n", "utf8");
  runCli(NOTE_CLI, [
    "--add",
    "--title",
    "File Memo",
    "--file",
    rawMemoPath,
    "--source",
    "manual",
    "--repo",
    notesRepo,
  ]);
  const singleNotionPath = path.join(
    tmpRoot,
    "Single Page 99998888777766665555444433332222.md"
  );
  fs.writeFileSync(singleNotionPath, "Single file body content.\n", "utf8");
  const singleRes = importNotionExport({ repo: notesRepo, path: singleNotionPath });
  assert.equal(singleRes.addedCount, 1);
  assert.equal(singleRes.added[0].title, "Single Page");
  console.log("PASS 4: note_intake (--add --text/--file + Notion recursive & single-file 32-hex UUID strip + CVE/1 dedup)");

  // 5. Test drive_vault_sync.mjs: inventoryDocs append-only + missing file + syncDriveVault mock
  assert.equal(APPEND_ONLY_POLICY, true);

  const invRepo = path.join(tmpRoot, "inv_repo");
  fs.mkdirSync(path.join(invRepo, "versions", "v0_original_google_doc"), {
    recursive: true,
  });
  fs.mkdirSync(path.join(invRepo, "branches", "04_hodge"), { recursive: true });
  fs.mkdirSync(path.join(invRepo, "notree_core"), { recursive: true });
  fs.writeFileSync(path.join(invRepo, "README.md"), "# Atlas Root\n\nHello world.\n", "utf8");
  fs.writeFileSync(
    path.join(invRepo, "versions", "v0_original_google_doc", "legacy.md"),
    "# Legacy v0 Doc\n\nOld draft.\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(invRepo, "branches", "04_hodge", "README.md"),
    "# Hodge Hybrid\n\n> **Regime:** `[HYBRID · NON-0-TREE]`\n",
    "utf8"
  );
  fs.writeFileSync(
    path.join(invRepo, "notree_core", "README.md"),
    "# NoTree Core\n\n> **Regime:** `[CORE · 0-TREE]`\n",
    "utf8"
  );

  const invOutDir = path.join(invRepo, "docs", "inventory");
  runCli(DRIVE_CLI, ["--inventory-docs", "--repo", invRepo, "--out-dir", invOutDir]);

  let invLedger = JSON.parse(
    fs.readFileSync(path.join(invOutDir, "DOCUMENTS_INVENTORY_LEDGER.json"), "utf8")
  );
  assert.equal(invLedger.records.length, 4);
  const oldBranchRow = invLedger.records.find(
    (r) => r.path === "branches/04_hodge/README.md"
  );
  assert.ok(oldBranchRow);
  assert.equal(oldBranchRow.revision, 1);
  assert.equal(oldBranchRow.supersedes_sha256, null);
  assert.equal(oldBranchRow.first_git_date, null);
  assert.ok(oldBranchRow.regime_stamp.includes("HYBRID"));
  assert.match(oldBranchRow.cve1_hash, /^[0-9a-f]{64}$/);

  // Modify a doc -> old (path, sha256) preserved AND new revision row has supersedes_sha256
  fs.writeFileSync(
    path.join(invRepo, "branches", "04_hodge", "README.md"),
    "# Hodge Hybrid\n\n> **Regime:** `[HYBRID · NON-0-TREE]`\n\nUpdated paragraph.\n",
    "utf8"
  );
  const invRes2 = inventoryDocs({ repo: invRepo, outDir: invOutDir });
  assert.equal(invRes2.supersededCount, 1);

  invLedger = JSON.parse(
    fs.readFileSync(path.join(invOutDir, "DOCUMENTS_INVENTORY_LEDGER.json"), "utf8")
  );
  const branchRevs = invLedger.records.filter(
    (r) => r.path === "branches/04_hodge/README.md"
  );
  assert.equal(branchRevs.length, 2, "Both old and new revisions must exist in append-only ledger");
  assert.deepEqual(
    branchRevs[0],
    oldBranchRow,
    "Prior (path, sha256) row must remain completely untouched"
  );
  assert.equal(branchRevs[1].revision, 2);
  assert.equal(branchRevs[1].supersedes_sha256, oldBranchRow.sha256);

  // Remove a doc from disk -> row NOT deleted, append-only status_note recorded
  fs.unlinkSync(path.join(invRepo, "versions", "v0_original_google_doc", "legacy.md"));
  inventoryDocs({ repo: invRepo, outDir: invOutDir });
  invLedger = JSON.parse(
    fs.readFileSync(path.join(invOutDir, "DOCUMENTS_INVENTORY_LEDGER.json"), "utf8")
  );
  assert.ok(
    invLedger.records.some(
      (r) => r.path === "versions/v0_original_google_doc/legacy.md"
    ),
    "Missing file row must NEVER be deleted from ledger"
  );
  assert.ok(
    invLedger.status_notes.some(
      (n) =>
        n.type === "missing_from_disk" &&
        n.path === "versions/v0_original_google_doc/legacy.md"
    ),
    "Missing file must be recorded via append-only status note"
  );
  const invMd = fs.readFileSync(path.join(invOutDir, "DOCUMENTS_INVENTORY.md"), "utf8");
  assert.ok(invMd.includes("## Root & Atlas"));
  assert.ok(invMd.includes("## notree_core & Bench"));
  assert.ok(invMd.includes("## versions/"));
  assert.ok(invMd.includes("## branches/"));

  // Mocked Drive Vault sync verifying: idempotent search/mkdir, backoff, Google Doc fallback, NO_DELETE
  const mockFolders = new Map();
  const mockFiles = [];
  const calls = [];
  const sleepLog = [];
  let nextId = 1;
  let injected429 = false;
  let forceConvertFail = true;

  const mockRunner = (args) => {
    calls.push(args);
    assert.ok(!args.includes("trash"), "Must never invoke trash");
    assert.ok(!args.includes("empty-trash"), "Must never invoke empty-trash");
    assert.ok(!args.includes("remove-permission"), "Must never invoke remove-permission");

    const [ns, op] = args;
    if (ns === "readonly" && op === "search") {
      if (!injected429) {
        injected429 = true;
        const e = new Error("429 rateLimitExceeded: Quota exceeded");
        e.stderr = "rateLimitExceeded";
        throw e;
      }
      const nameIdx = args.indexOf("--name-exact");
      const parentIdx = args.indexOf("--parent-id");
      const typeIdx = args.indexOf("--type");
      const name = nameIdx !== -1 ? args[nameIdx + 1] : "";
      const parentId = parentIdx !== -1 ? args[parentIdx + 1] : "root";
      const type = typeIdx !== -1 ? args[typeIdx + 1] : null;
      const matches = [];
      if (type === "folder") {
        for (const f of mockFolders.values()) {
          if (f.name === name && f.parentId === parentId) {
            matches.push({
              id: f.id,
              name: f.name,
              mimeType: "application/vnd.google-apps.folder",
              webViewLink: `https://drive.google.com/drive/folders/${f.id}`,
            });
          }
        }
      } else {
        for (const f of mockFiles) {
          if (f.name === name && f.parentId === parentId) {
            matches.push(f);
          }
        }
      }
      return JSON.stringify(matches);
    }

    if (ns === "mutate" && op === "mkdir") {
      const name = args[2];
      const pIdx = args.indexOf("--parent");
      const parentId = pIdx !== -1 ? args[pIdx + 1] : "root";
      const id = `fld_${nextId++}`;
      const rec = { id, name, parentId };
      mockFolders.set(id, rec);
      return JSON.stringify({
        id,
        name,
        mimeType: "application/vnd.google-apps.folder",
        webViewLink: `https://drive.google.com/drive/folders/${id}`,
      });
    }

    if (ns === "mutate" && op === "upload") {
      const localPath = args[2];
      const pIdx = args.indexOf("--parent");
      const mIdx = args.indexOf("--mime-type");
      const parentId = pIdx !== -1 ? args[pIdx + 1] : "root";
      const mimeType = mIdx !== -1 ? args[mIdx + 1] : "application/octet-stream";

      if (
        forceConvertFail &&
        mimeType === "application/vnd.google-apps.document" &&
        path.basename(localPath).startsWith("DOCUMENTS_INVENTORY_")
      ) {
        forceConvertFail = false;
        throw new Error("Conversion error: unsupported markdown feature");
      }

      const id = `fil_${nextId++}`;
      const rec = {
        id,
        name: path.basename(localPath),
        parentId,
        mimeType,
        webViewLink: `https://drive.google.com/file/d/${id}/view`,
      };
      mockFiles.push(rec);
      return JSON.stringify(rec);
    }
    throw new Error(`Unexpected mock gdrive call: ${args.join(" ")}`);
  };

  const stateFile = path.join(tmpRoot, "drive_state.json");
  const syncRes1 = syncDriveVault({
    repo: invRepo,
    vaultName: "Alexdere_Master_Research_Vault",
    stateFile,
    date: "2027-01-01",
    runner: mockRunner,
    sleep: (ms) => sleepLog.push(ms),
    paceMs: 650,
    backoffMs: [6000, 15000, 30000, 45000],
  });

  // Check backoff 6000ms was triggered on 429
  assert.ok(sleepLog.includes(6000), "Expected 6000ms backoff sleep on 429");
  // Check 2 utility folders + all 12 default repos + inv_repo folder created
  assert.ok(syncRes1.folders["_Master_Inventory"]);
  assert.ok(syncRes1.folders["_Inbox_Notes_and_Ideas"]);
  for (const rName of DEFAULT_REPOS) {
    assert.ok(syncRes1.folders[rName], `Missing folder for repo ${rName}`);
    assert.equal(
      syncRes1.folders[rName].url,
      `https://drive.google.com/drive/folders/${syncRes1.folders[rName].id}`
    );
  }
  const invSnap = syncRes1.uploadedFiles.find((u) =>
    u.requested_name.startsWith("DOCUMENTS_INVENTORY_")
  );
  assert.ok(invSnap);
  assert.equal(invSnap.fallback_raw_md, true, "Expected raw .md fallback when doc conversion fails");

  // Second sync run must reuse existing folders & skip duplicate same-day snapshots idempotently
  const folderCountAfter1 = mockFolders.size;
  const fileCountAfter1 = mockFiles.length;
  const syncRes2 = syncDriveVault({
    repo: invRepo,
    vaultName: "Alexdere_Master_Research_Vault",
    stateFile,
    date: "2027-01-01",
    runner: mockRunner,
    sleep: () => {},
    paceMs: 0,
  });
  assert.equal(mockFolders.size, folderCountAfter1, "Folders must be reused idempotently");
  assert.equal(mockFiles.length, fileCountAfter1, "Same-day snapshot must not duplicate");
  assert.ok(syncRes2.uploadedFiles.every((f) => f.status === "already_present"));

  const savedState = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  assert.equal(savedState.append_only_policy, true);
  assert.equal(savedState.no_delete, true);
  assert.ok(savedState.vault.url.startsWith("https://drive.google.com/drive/folders/"));
  assert.equal(savedState.sync_history.length, 2);

  // Test custom reposJson list
  const customReposPath = path.join(tmpRoot, "custom_repos.json");
  fs.writeFileSync(
    customReposPath,
    JSON.stringify(["custom-repo-a", "custom-repo-b"]),
    "utf8"
  );
  const customStatePath = path.join(tmpRoot, "custom_state.json");
  const syncRes3 = syncDriveVault({
    repo: invRepo,
    vaultName: "Custom_Vault",
    reposJson: customReposPath,
    stateFile: customStatePath,
    date: "2027-01-02",
    runner: mockRunner,
    sleep: () => {},
    paceMs: 0,
  });
  assert.ok(syncRes3.folders["custom-repo-a"]);
  assert.ok(syncRes3.folders["custom-repo-b"]);
  console.log("PASS 5: inventoryDocs (append-only revisions + missing status) & syncDriveVault (backoff + fallback + reposJson + idempotency)");

  console.log("\nPASS: tools/provenance_kit/test_lifecycle_and_vault.mjs ALL CHECKS PASSED");
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true });
}
