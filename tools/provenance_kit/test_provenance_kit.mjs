import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { encodeCVE1, hashCVE1 } from "./cve1_hash.mjs";
import {
  encodeCVE1 as branchEncodeCVE1,
  hashCVE1 as branchHashCVE1,
} from "../../branches/10_eidola_bridge_and_bazaar_chips/cve1_canon.mjs";

const KIT_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(KIT_DIR, "..", "..");
const STAMP_CLI = path.join(KIT_DIR, "stamp_repo.mjs");

// 1. Verify standalone cve1_hash.mjs matches branch 10 cve1_canon.mjs byte-for-byte
const edgeCases = [
  null,
  false,
  true,
  0,
  -0,
  3.141592653589793,
  Number.NaN,
  Number.POSITIVE_INFINITY,
  "hello world",
  "café \u{1F680}",
  new Uint8Array([0, 1, 127, 128, 255]),
  [null, true, -0, Number.NaN, { z: 1, a: 2 }],
  {
    "é": "accent",
    "z": 1,
    "a": [1, 2, { b: true, "-0": -0, nan: Number.NaN }],
    "\u{1F300}": "emoji-key",
    "Z": "ascii-upper",
  },
];

for (let i = 0; i < edgeCases.length; i++) {
  const val = edgeCases[i];
  const aEnc = encodeCVE1(val);
  const bEnc = branchEncodeCVE1(val);
  assert.ok(Buffer.compare(aEnc, bEnc) === 0, `encodeCVE1 mismatch at case ${i}`);
  assert.equal(hashCVE1(val), branchHashCVE1(val), `hashCVE1 mismatch at case ${i}`);
}
// Explicit canonical normalization checks
assert.equal(hashCVE1(-0), hashCVE1(0), "-0.0 must normalize to +0.0");
assert.equal(hashCVE1(Number.NaN), hashCVE1(0 / 0), "NaNs must canonicalize identically");
console.log(`PASS CVE/1 parity: ${edgeCases.length}/${edgeCases.length} edge cases byte-identical`);

// 2. Verify PROVENANCE_MANIFEST.json on the real monorepo root
execFileSync(process.execPath, [STAMP_CLI, "--verify", "--repo", REPO_ROOT], {
  stdio: "inherit",
});

// 3. Test --init scaffold, --verify pass, 1-byte tamper fail, and extra-file fail in os.tmpdir()
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "prov-kit-test-"));
try {
  fs.writeFileSync(path.join(tmpDir, "README.md"), "# Sample Repo\n", "utf8");
  fs.writeFileSync(path.join(tmpDir, "main.py"), "print('hello notree')\n", "utf8");

  execFileSync(
    process.execPath,
    [
      STAMP_CLI,
      "--init",
      "--repo",
      tmpDir,
      "--title",
      "Sample Research Repo",
      "--description",
      "Synthetic test repository for provenance_kit.",
      "--author",
      "Alexdere",
      "--version",
      "0.1.0",
    ],
    { stdio: "inherit" }
  );

  for (const rel of [
    "LICENSE",
    "COMMERCIAL_LICENSE.md",
    "NOTICE",
    "CONTRIBUTING.md",
    "CITATION.cff",
    ".zenodo.json",
    ".github/workflows/provenance-release.yml",
    "tools/provenance_kit/cve1_hash.mjs",
    "tools/provenance_kit/stamp_repo.mjs",
    "PROVENANCE_MANIFEST.json",
  ]) {
    assert.ok(fs.existsSync(path.join(tmpDir, rel)), `Scaffold missing ${rel}`);
  }
  const lic = fs.readFileSync(path.join(tmpDir, "LICENSE"), "utf8");
  assert.ok(lic.includes("GNU AFFERO GENERAL PUBLIC LICENSE"), "Scaffold LICENSE missing AGPL header");
  const contrib = fs.readFileSync(path.join(tmpDir, "CONTRIBUTING.md"), "utf8");
  assert.ok(contrib.includes("Dual-Licensing Inbound Contribution Grant"), "Scaffold CONTRIBUTING.md missing dual-license grant");
  JSON.parse(fs.readFileSync(path.join(tmpDir, ".zenodo.json"), "utf8"));
  JSON.parse(fs.readFileSync(path.join(tmpDir, "PROVENANCE_MANIFEST.json"), "utf8"));

  // Verify passes cleanly
  execFileSync(process.execPath, [STAMP_CLI, "--verify", "--repo", tmpDir], {
    stdio: "pipe",
  });
  console.log("PASS scaffold + verify on temp repo");

  // 1-byte modification must fail --verify
  fs.writeFileSync(path.join(tmpDir, "main.py"), "print('hello notree!')\n", "utf8");
  let failedOnModify = false;
  try {
    execFileSync(process.execPath, [STAMP_CLI, "--verify", "--repo", tmpDir], {
      stdio: "pipe",
    });
  } catch {
    failedOnModify = true;
  }
  assert.ok(failedOnModify, "Expected --verify to fail on 1-byte modification");
  console.log("PASS tamper detection: 1-byte edit rejected");

  // Restore original and test unstamped extra file
  fs.writeFileSync(path.join(tmpDir, "main.py"), "print('hello notree')\n", "utf8");
  fs.writeFileSync(path.join(tmpDir, "untracked.txt"), "surprise\n", "utf8");
  let failedOnExtra = false;
  try {
    execFileSync(process.execPath, [STAMP_CLI, "--verify", "--repo", tmpDir], {
      stdio: "pipe",
    });
  } catch {
    failedOnExtra = true;
  }
  assert.ok(failedOnExtra, "Expected --verify to fail on unstamped extra file");
  console.log("PASS tamper detection: extra unstamped file rejected");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

// 4. Verify batch_github_provenance.mjs --help exits 0 and prints usage
const batchHelp = execFileSync(
  process.execPath,
  [path.join(KIT_DIR, "batch_github_provenance.mjs"), "--help"],
  { encoding: "utf8" }
);
assert.ok(batchHelp.includes("--audit") && batchHelp.includes("--apply") && batchHelp.includes("--all-unlicensed") && batchHelp.includes("--tag"), "batch_github_provenance.mjs --help missing expected flags");
console.log("PASS batch_github_provenance.mjs --help");

console.log("PASS: tools/provenance_kit/test_provenance_kit.mjs ALL CHECKS PASSED");
