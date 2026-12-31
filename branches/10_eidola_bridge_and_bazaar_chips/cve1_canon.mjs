/**
 * cve1_canon.mjs
 * Regime: [HOST / BRIDGE · EIDOLA INTEROP]
 *
 * Zero-dependency Node.js 22 ESM implementation of Eidola's CVE/1 canonical
 * value encoding and SHA-256 content-addressing hash (spec/CANON.md).
 *
 * Rules:
 *   null       -> 'z'
 *   false      -> 'f'
 *   true       -> 't'
 *   number     -> 'd' + 8-byte IEEE-754 binary64 big-endian
 *                 (-0.0 -> +0.0, every NaN -> 0x7ff8000000000000n)
 *   string     -> 's' + utf8_len + ':' + utf8_bytes
 *   Uint8Array -> 'x' + len + ':' + raw_bytes
 *   Array      -> 'l' + len + ';' + concat(enc(item))
 *   plain map  -> 'm' + len + ';' + concat('k' + k_utf8_len + ':' + k_utf8 + enc(val))
 *                 keys sorted STRICTLY ascending by raw UTF-8 byte sequence (Buffer.compare)
 *
 *   hashCVE1(v) = sha256("graphmap/cve1\0" || encodeCVE1(v)).hex
 */

import { createHash } from "node:crypto";

const DOMAIN = Buffer.from("graphmap/cve1\0", "utf8");
const CANON_NAN_BITS = 0x7ff8000000000000n;
const MAX_DEPTH = 512;

export class CanonError extends Error {
  constructor(msg) {
    super(msg);
    this.name = "CanonError";
  }
}

export function isPlainMap(v) {
  return (
    typeof v === "object" &&
    v !== null &&
    !Array.isArray(v) &&
    !(v instanceof Uint8Array)
  );
}

/**
 * Decode an Eidola VSPEC JSON-safe descriptor into a native JS value.
 * Matches core/src/vspec.ts: {n}, {b}, {d}, {s}, {x}, {l}, {m}.
 */
export function fromVSpec(s) {
  if (s === null || typeof s !== "object") {
    throw new CanonError("bad vspec: " + JSON.stringify(s));
  }
  if (Object.prototype.hasOwnProperty.call(s, "n")) return null;
  if (Object.prototype.hasOwnProperty.call(s, "b")) {
    if (typeof s.b !== "boolean") throw new CanonError("bad vspec bool");
    return s.b;
  }
  if (Object.prototype.hasOwnProperty.call(s, "d")) {
    if (typeof s.d !== "string" || !/^[0-9a-fA-F]{16}$/.test(s.d)) {
      throw new CanonError("bad vspec double hex: " + s.d);
    }
    const buf = Buffer.from(s.d, "hex");
    return buf.readDoubleBE(0);
  }
  if (Object.prototype.hasOwnProperty.call(s, "s")) {
    if (typeof s.s !== "string") throw new CanonError("bad vspec string");
    return s.s;
  }
  if (Object.prototype.hasOwnProperty.call(s, "x")) {
    if (typeof s.x !== "string" || s.x.length % 2 !== 0) {
      throw new CanonError("bad vspec bytes hex");
    }
    return new Uint8Array(Buffer.from(s.x, "hex"));
  }
  if (Object.prototype.hasOwnProperty.call(s, "l")) {
    if (!Array.isArray(s.l)) throw new CanonError("bad vspec list");
    return s.l.map(fromVSpec);
  }
  if (Object.prototype.hasOwnProperty.call(s, "m")) {
    if (!isPlainMap(s.m)) throw new CanonError("bad vspec map");
    const out = {};
    for (const k of Object.keys(s.m)) out[k] = fromVSpec(s.m[k]);
    return out;
  }
  throw new CanonError("bad vspec: " + JSON.stringify(s));
}

function writeCVE1(chunks, v, depth) {
  if (depth > MAX_DEPTH) throw new CanonError("value nested too deeply (cycle?)");
  if (v === null) {
    chunks.push(Buffer.from("z", "ascii"));
    return;
  }
  if (v === undefined) {
    throw new CanonError("undefined is not a CVE/1 value");
  }
  const t = typeof v;
  if (t === "boolean") {
    chunks.push(Buffer.from(v ? "t" : "f", "ascii"));
    return;
  }
  if (t === "number") {
    const buf = Buffer.allocUnsafe(9);
    buf[0] = 0x64; // 'd'
    if (Number.isNaN(v)) {
      buf.writeBigUInt64BE(CANON_NAN_BITS, 1);
    } else {
      buf.writeDoubleBE(Object.is(v, -0) ? 0 : v, 1);
    }
    chunks.push(buf);
    return;
  }
  if (t === "string") {
    const u = Buffer.from(v, "utf8");
    chunks.push(Buffer.from(`s${u.length}:`, "ascii"));
    chunks.push(u);
    return;
  }
  if (v instanceof Uint8Array) {
    chunks.push(Buffer.from(`x${v.length}:`, "ascii"));
    chunks.push(Buffer.from(v.buffer, v.byteOffset, v.byteLength));
    return;
  }
  if (Array.isArray(v)) {
    chunks.push(Buffer.from(`l${v.length};`, "ascii"));
    for (let i = 0; i < v.length; i++) {
      writeCVE1(chunks, v[i], depth + 1);
    }
    return;
  }
  if (isPlainMap(v)) {
    const entries = Object.keys(v).map((k) => ({
      k,
      u: Buffer.from(k, "utf8"),
    }));
    // STRICT raw UTF-8 byte-sequence order (NOT UTF-16 JS sort)
    entries.sort((a, b) => Buffer.compare(a.u, b.u));
    for (let i = 1; i < entries.length; i++) {
      if (Buffer.compare(entries[i - 1].u, entries[i].u) === 0) {
        throw new CanonError(`duplicate map key: ${entries[i].k}`);
      }
    }
    chunks.push(Buffer.from(`m${entries.length};`, "ascii"));
    for (let i = 0; i < entries.length; i++) {
      const { k, u } = entries[i];
      const child = v[k];
      if (child === undefined) {
        throw new CanonError(`key ${k} maps to undefined`);
      }
      chunks.push(Buffer.from(`k${u.length}:`, "ascii"));
      chunks.push(u);
      writeCVE1(chunks, child, depth + 1);
    }
    return;
  }
  throw new CanonError(`unsupported CVE/1 value type: ${t}`);
}

/**
 * Encode any valid CVE/1 value into canonical bytes (Buffer / Uint8Array).
 */
export function encodeCVE1(val) {
  const chunks = [];
  writeCVE1(chunks, val, 0);
  return Buffer.concat(chunks);
}

/**
 * Compute domain-separated CVE/1 SHA-256 hex digest:
 *   sha256("graphmap/cve1\0" || encodeCVE1(val)).toString("hex")
 */
export function hashCVE1(val) {
  const enc = encodeCVE1(val);
  return createHash("sha256").update(DOMAIN).update(enc).digest("hex");
}

/**
 * Compute the bridge-contract leaf unit ID (matches the invariant-vector-chess
 * bridge spec for compact leaf identity without the `graph: null` field).
 */
export function computeLeafUnitId({ cls, ports, powers = [], lang, src }) {
  return (
    "unit:" +
    hashCVE1({
      "@": "unit/1",
      body: { "@": "host/1", lang, src },
      cls,
      ports: ports.map(([name, dir, shape, frame]) => ({
        "@": "port/1",
        dir,
        frame: frame ?? null,
        name,
        shape,
      })),
      powers: [...powers].sort(),
    })
  );
}

/**
 * Compute the full `@eidola/core` canonical leaf unit ID matching
 * `core/src/model.ts:canonicalUnit` (includes `graph: null`).
 * Note: Eidola's `loadWorkspace()` recomputes this ID on import.
 */
export function computeCoreLeafUnitId({ cls, ports, powers = [], lang, src }) {
  return (
    "unit:" +
    hashCVE1({
      "@": "unit/1",
      body: { "@": "host/1", lang, src },
      cls,
      graph: null,
      ports: ports.map(([name, dir, shape, frame]) => ({
        "@": "port/1",
        dir,
        frame: frame ?? null,
        name,
        shape,
      })),
      powers: [...powers].sort(),
    })
  );
}
