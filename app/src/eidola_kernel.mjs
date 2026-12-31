/**
 * eidola_kernel.mjs
 * Pure-JS, zero-dependency Eidola CVE/1 + CORE/1 + WORKSPACE/1 kernel
 * Identical on file://, http://localhost, and Node 22 (zero crypto.subtle / Buffer required!).
 *
 * Implements:
 *   - Pure-JS SHA-256 (FIPS 180-4)
 *   - Exact Eidola CVE/1 canonical encoder (UTF-8 byte-sorted maps, -0.0 -> +0.0, quiet NaN)
 *   - Domain-separated hash H(v) = sha256("graphmap/cve1\0" || enc(v))
 *   - Law 8 (Gauge Invariance): Presentation/layout/notepad/overlay changes never alter graphHash
 *   - Undo / Redo over content graph revisions
 *   - eidola-chip/1 and workspace/1 exporters
 */

// ---------------------------------------------------------------------------
// 1. Pure-JS FIPS 180-4 SHA-256 (works on file:// and Node 22 identically)
// ---------------------------------------------------------------------------
const SHA256_K = new Uint32Array([
  0x428a2f98,0x71374491,0xb5c0fbcf,0xe9b5dba5,0x3956c25b,0x59f111f1,0x923f82a4,0xab1c5ed5,
  0xd807aa98,0x12835b01,0x243185be,0x550c7dc3,0x72be5d74,0x80deb1fe,0x9bdc06a7,0xc19bf174,
  0xe49b69c1,0xefbe4786,0x0fc19dc6,0x240ca1cc,0x2de92c6f,0x4a7484aa,0x5cb0a9dc,0x76f988da,
  0x983e5152,0xa831c66d,0xb00327c8,0xbf597fc7,0xc6e00bf3,0xd5a79147,0x06ca6351,0x14292967,
  0x27b70a85,0x2e1b2138,0x4d2c6dfc,0x53380d13,0x650a7354,0x766a0abb,0x81c2c92e,0x92722c85,
  0xa2bfe8a1,0xa81a664b,0xc24b8b70,0xc76c51a3,0xd192e819,0xd6990624,0xf40e3585,0x106aa070,
  0x19a4c116,0x1e376c08,0x2748774c,0x34b0bcb5,0x391c0cb3,0x4ed8aa4a,0x5b9cca4f,0x682e6ff3,
  0x748f82ee,0x78a5636f,0x84c87814,0x8cc70208,0x90befffa,0xa4506ceb,0xbef9a3f7,0xc67178f2,
]);

export function sha256Hex(bytes) {
  const len = bytes.length;
  const bitLenHi = Math.floor((len * 8) / 0x100000000);
  const bitLenLo = (len * 8) >>> 0;
  const padLen = ((len + 9 + 63) & ~63);
  const buf = new Uint8Array(padLen);
  buf.set(bytes);
  buf[len] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(padLen - 8, bitLenHi, false);
  dv.setUint32(padLen - 4, bitLenLo, false);

  let h0 = 0x6a09e667, h1 = 0xbb67ae85, h2 = 0x3c6ef372, h3 = 0xa54ff53a;
  let h4 = 0x510e527f, h5 = 0x9b05688c, h6 = 0x1f83d9ab, h7 = 0x5be0cd19;
  const w = new Uint32Array(64);

  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = dv.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i++) {
      const a = w[i - 15], b = w[i - 2];
      const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
      const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let a = h0, b = h1, c = h2, d = h3, e = h4, f = h5, g = h6, h = h7;
    for (let i = 0; i < 64; i++) {
      const S1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const ch = (e & f) ^ (~e & g);
      const t1 = (h + S1 + ch + SHA256_K[i] + w[i]) >>> 0;
      const S0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const t2 = (S0 + maj) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0;
      d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    h0 = (h0 + a) >>> 0; h1 = (h1 + b) >>> 0; h2 = (h2 + c) >>> 0; h3 = (h3 + d) >>> 0;
    h4 = (h4 + e) >>> 0; h5 = (h5 + f) >>> 0; h6 = (h6 + g) >>> 0; h7 = (h7 + h) >>> 0;
  }

  return [h0, h1, h2, h3, h4, h5, h6, h7]
    .map((x) => x.toString(16).padStart(8, "0"))
    .join("");
}

// ---------------------------------------------------------------------------
// 2. UTF-8 & CVE/1 Canonical Encoding
// ---------------------------------------------------------------------------
const textEncoder = new TextEncoder();

function utf8Bytes(str) {
  return textEncoder.encode(String(str));
}

function compareBytes(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    if (a[i] !== b[i]) return a[i] - b[i];
  }
  return a.length - b.length;
}

function pushAscii(chunks, str) {
  const b = new Uint8Array(str.length);
  for (let i = 0; i < str.length; i++) b[i] = str.charCodeAt(i);
  chunks.push(b);
}

function concatUint8(chunks) {
  let total = 0;
  for (let i = 0; i < chunks.length; i++) total += chunks[i].length;
  const out = new Uint8Array(total);
  let pos = 0;
  for (let i = 0; i < chunks.length; i++) {
    out.set(chunks[i], pos);
    pos += chunks[i].length;
  }
  return out;
}

function encVal(v, chunks) {
  if (v === null || v === undefined) {
    pushAscii(chunks, "z");
    return;
  }
  const t = typeof v;
  if (t === "boolean") {
    pushAscii(chunks, v ? "t" : "f");
    return;
  }
  if (t === "number") {
    const out = new Uint8Array(9);
    out[0] = 0x64; // 'd'
    const dv = new DataView(out.buffer);
    if (Number.isNaN(v)) {
      dv.setUint32(1, 0x7ff80000, false);
      dv.setUint32(5, 0x00000000, false);
    } else {
      dv.setFloat64(1, Object.is(v, -0) ? 0 : v, false);
    }
    chunks.push(out);
    return;
  }
  if (t === "string") {
    const sb = utf8Bytes(v);
    pushAscii(chunks, `s${sb.length}:`);
    chunks.push(sb);
    return;
  }
  if (v instanceof Uint8Array) {
    pushAscii(chunks, `x${v.length}:`);
    chunks.push(v);
    return;
  }
  if (Array.isArray(v)) {
    pushAscii(chunks, `l${v.length};`);
    for (let i = 0; i < v.length; i++) encVal(v[i], chunks);
    return;
  }
  if (t === "object") {
    const keys = Object.keys(v).map((k) => ({ k, kb: utf8Bytes(k) }));
    keys.sort((a, b) => compareBytes(a.kb, b.kb));
    pushAscii(chunks, `m${keys.length};`);
    for (let i = 0; i < keys.length; i++) {
      const { k, kb } = keys[i];
      pushAscii(chunks, `k${kb.length}:`);
      chunks.push(kb);
      encVal(v[k], chunks);
    }
    return;
  }
  throw new Error(`Unsupported CVE/1 value type: ${t}`);
}

export function encodeCVE1(val) {
  const chunks = [];
  encVal(val, chunks);
  return concatUint8(chunks);
}

const DOMAIN_BYTES = utf8Bytes("graphmap/cve1\0");

export function hashCVE1(val) {
  const body = encodeCVE1(val);
  const full = new Uint8Array(DOMAIN_BYTES.length + body.length);
  full.set(DOMAIN_BYTES, 0);
  full.set(body, DOMAIN_BYTES.length);
  return sha256Hex(full);
}

export function bytesToHex(bytes) {
  let s = "";
  for (let i = 0; i < bytes.length; i++) s += bytes[i].toString(16).padStart(2, "0");
  return s;
}

export function fromVSpec(s) {
  if ("n" in s) return null;
  if ("b" in s) return s.b;
  if ("d" in s) {
    const buf = new ArrayBuffer(8);
    const u8 = new Uint8Array(buf);
    for (let i = 0; i < 8; i++) u8[i] = parseInt(s.d.slice(i * 2, i * 2 + 2), 16);
    return new DataView(buf).getFloat64(0, false);
  }
  if ("s" in s) return s.s;
  if ("x" in s) {
    const out = new Uint8Array(s.x.length / 2);
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.x.slice(i * 2, i * 2 + 2), 16);
    return out;
  }
  if ("l" in s) return s.l.map(fromVSpec);
  if ("m" in s) {
    const o = {};
    for (const k of Object.keys(s.m)) o[k] = fromVSpec(s.m[k]);
    return o;
  }
  throw new Error("Bad VSpec");
}

export function computeCoreUnitId(unit) {
  return "unit:" + hashCVE1(unit);
}

// ---------------------------------------------------------------------------
// 3. Workstation Content Graph vs Gauge Record (Law 8 Enforced)
// ---------------------------------------------------------------------------
export function buildWorkstationWorkspace(contentState) {
  const units = {};
  const boardUnit = {
    "@": "unit/1",
    cls: "source",
    ports: [
      { "@": "port/1", name: "fen", dir: "out", shape: "str", frame: "chess.fen" },
      { "@": "port/1", name: "history", dir: "out", shape: "list", frame: null },
    ],
    powers: ["emit:board"],
    body: { "@": "prim/1", op: "core.source" },
    graph: null,
  };
  const boardId = computeCoreUnitId(boardUnit);
  units[boardId] = {
    leaf: {
      cls: "source",
      ports: [["fen", "out", "str", "chess.fen"], ["history", "out", "list", null]],
      powers: ["emit:board"],
      lang: "eidola-state/1",
      src: "return () => ({ fen: null, history: [] });",
    },
  };

  const panes = {
    board_source: {
      unit: boardId,
      config: { fen: contentState.fen, history: contentState.history || [] },
      mem: "board",
      pinned: true,
    },
  };
  const wires = [];

  for (const w of contentState.windows) {
    const isAux = w.variantId === "stockfish_16" || w.variantId === "v1_2ply" || w.variantId === "hodge_hybrid_2_4";
    const powers = w.variantId === "stockfish_16" ? ["emit:bridge", "emit:net"] : (w.variantId === "hermione_introns" ? ["mem:r", "mem:w"] : []);
    const cls = powers.includes("emit:bridge") ? "effect" : (powers.includes("mem:r") ? "delay" : "pure");
    const u = {
      "@": "unit/1",
      cls,
      ports: [
        { "@": "port/1", name: "fen", dir: "in", shape: "str", frame: "chess.fen" },
        { "@": "port/1", name: "bestMove", dir: "out", shape: "str", frame: "chess.uci" },
        { "@": "port/1", name: "score", dir: "out", shape: "num", frame: null },
        { "@": "port/1", name: "regime", dir: "out", shape: "str", frame: null },
      ],
      powers: [...powers].sort(),
      body: { "@": "host/1", lang: "invariant-variant/1", src: w.variantId },
      graph: null,
    };
    const uid = computeCoreUnitId(u);
    units[uid] = {
      leaf: {
        cls,
        ports: [["fen", "in", "str", "chess.fen"], ["bestMove", "out", "str", "chess.uci"], ["score", "out", "num", null], ["regime", "out", "str", null]],
        powers: [...powers].sort(),
        lang: "invariant-variant/1",
        src: w.variantId,
      },
    };
    const occ = `win_${w.id}`;
    panes[occ] = {
      unit: uid,
      config: {
        variant: w.variantId,
        pinnedFen: w.pinnedFen || null,
        regime: isAux ? "aux_or_hybrid" : "core_0tree",
        scarsCount: (contentState.scars || []).length,
      },
      mem: powers.includes("mem:r") ? "hermione_scars" : null,
      pinned: true,
    };
    if (!w.pinnedFen) {
      wires.push([["board_source", "fen"], [occ, "fen"]]);
    }
  }

  // Sort wires canonically (Law 8)
  wires.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));

  return {
    "@": "workspace/1",
    units,
    root: { panes, wires },
  };
}

export function computeGraphHash(contentState) {
  const ws = buildWorkstationWorkspace(contentState);
  return hashCVE1(ws);
}

export function computeSigmaHash(contentState, windowOutputs) {
  const obs = {};
  for (const w of contentState.windows) {
    const out = windowOutputs[w.id];
    obs[`win_${w.id}`] = {
      variant: w.variantId,
      bestMove: out?.bestMove || null,
      score: typeof out?.score === "number" && Number.isFinite(out.score) ? +out.score.toFixed(4) : null,
    };
  }
  return hashCVE1({ fen: contentState.fen, obs });
}

export function createEidolaSession(initialContent) {
  const undoStack = [];
  const redoStack = [];
  const listeners = new Set();

  let content = structuredClone(initialContent);
  let lastGraphHash = computeGraphHash(content);
  let gaugeStatus = "still"; // "still" | "changed"

  function notify() {
    for (const fn of listeners) {
      try { fn({ graphHash: lastGraphHash, gaugeStatus, content }); } catch { /* ignore */ }
    }
  }

  return {
    getContent: () => content,
    graphHash: () => lastGraphHash,
    gaugeStatus: () => gaugeStatus,
    canUndo: () => undoStack.length > 0,
    canRedo: () => redoStack.length > 0,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },

    /** Edit CONTENT (board move, lesion, window variant/add/remove/pin, taught scar). */
    edit(mutator) {
      const prev = structuredClone(content);
      const prevHash = lastGraphHash;
      mutator(content);
      const nextHash = computeGraphHash(content);
      if (nextHash !== prevHash) {
        undoStack.push(prev);
        if (undoStack.length > 120) undoStack.shift();
        redoStack.length = 0;
        lastGraphHash = nextHash;
        gaugeStatus = "changed";
        notify();
        return true;
      }
      gaugeStatus = "still";
      return false;
    },

    /** Gauge-only update: explicitly proves graphHash did NOT change! */
    markGaugeOnly() {
      const checkHash = computeGraphHash(content);
      gaugeStatus = checkHash === lastGraphHash ? "still" : "changed";
      lastGraphHash = checkHash;
      notify();
      return gaugeStatus === "still";
    },

    undo() {
      if (!undoStack.length) return false;
      redoStack.push(structuredClone(content));
      content = undoStack.pop();
      lastGraphHash = computeGraphHash(content);
      gaugeStatus = "changed";
      notify();
      return true;
    },

    redo() {
      if (!redoStack.length) return false;
      undoStack.push(structuredClone(content));
      content = redoStack.pop();
      lastGraphHash = computeGraphHash(content);
      gaugeStatus = "changed";
      notify();
      return true;
    },

    exportWorkspace() {
      return buildWorkstationWorkspace(content);
    },

    exportWindowChip(winId) {
      const w = content.windows.find((x) => x.id === winId);
      if (!w) return null;
      const ws = buildWorkstationWorkspace({
        fen: w.pinnedFen || content.fen,
        history: content.history || [],
        scars: content.scars || [],
        windows: [w],
      });
      const occ = `win_${w.id}`;
      const unitId = ws.root.panes[occ].unit;
      return {
        "@": "eidola-chip/1",
        label: `Invariant Chess · ${w.variantId}`,
        kind: "chess-engine-pane",
        unitId,
        seam: {
          cls: ws.units[unitId].leaf.cls,
          powers: ws.units[unitId].leaf.powers,
          pure: ws.units[unitId].leaf.powers.length === 0,
        },
        workspace: ws,
        presetValues: { fen: w.pinnedFen || content.fen },
      };
    },
  };
}
