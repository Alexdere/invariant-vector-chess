/**
 * board_svg_renderer.mjs
 * Hand-crafted geometric Staunton SVG piece set + rich vector board renderer
 * Supports:
 *   - crisp sandstone/walnut board with zero OS-font ambiguity
 *   - overlays: flow vectors, trauma heatmap, Hodge curl vortices, wall/tear
 *   - center 2x2 seam hairline (d4,e4,d5,e5) from (6+2)^2 decomposition
 *   - primary amber/emerald 0-Tree arrows vs steel-blue Stockfish/Tree PV arrows
 *   - Superpose / Overlap dual-engine rendering
 *   - standalone self-contained .svg export + high-res 1600x1760 .png canvas export
 */

const BOARD_FILES = "abcdefgh";

// Crisp custom geometric Staunton vector silhouettes (viewBox 0 0 45 45)
const PIECE_PATHS = {
  // Pawn
  1: `<path d="M22.5 9c-2.2 0-4 1.8-4 4 0 .9.3 1.7.8 2.4-2 1.1-3.3 3.2-3.3 5.6 0 2 .9 3.8 2.4 5-3 1.1-7.4 5.5-7.4 13.5h23c0-8-4.4-12.4-7.4-13.5 1.5-1.2 2.4-3 2.4-5 0-2.4-1.3-4.5-3.3-5.6.5-.7.8-1.5.8-2.4 0-2.2-1.8-4-4-4z"/>`,
  // Knight
  2: `<path d="M22 10c10.5 1 16.5 8 16 29H15c0-9 10-6.5 8-21"/><path d="M24 18c.38 2.91-5.55 7.37-8 9-3 2-2.82 4.34-5 4-1.04-.94 1.41-3.04 0-3-1 0 .19 1.23-1 2-1 0-4 1-4-4 0-2 6-12 6-12s1.89-1.9 2-3.5c-.73-1-.5-2-.5-3 1-1 3 2.5 3 2.5h2s.78-1.99 2.5-3c1 0 1 3 1 3"/>`,
  // Bishop
  3: `<g><path d="M9 36c3.39-.97 10.11.43 13.5-2 3.39 2.43 10.11 1.03 13.5 2 0 0 1.65.54 3 2-.68.97-1.65.99-3 .5-3.39-.97-10.11.46-13.5-1-3.39 1.46-10.11.03-13.5 1-1.35.49-2.32.47-3-.5 1.35-1.94 3-2 3-2z"/><path d="M15 32c2.5 2.5 12.5 2.5 15 0 .5-1.5 0-2 0-2 0-2.5-2.5-4-2.5-4 5.5-1.5 6-11.5-5-15.5-11 4-10.5 14-5 15.5 0 0-2.5 1.5-2.5 4 0 0-.5.5 0 2z"/><path d="M25 8a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0z"/></g>`,
  // Rook
  4: `<g><path d="M9 39h27v-3H9v3zM12 36v-4h21v4H12zM11 14V9h4v2h5V9h5v2h5V9h4v5"/><path d="M34 14l-3 3H14l-3-3"/><path d="M31 17v12.5H14V17"/><path d="M31 29.5l1.5 2.5h-20l1.5-2.5"/></g>`,
  // Queen
  5: `<g><path d="M8 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0zM24.5 7.5a2 2 0 1 1 4 0 2 2 0 1 1-4 0zM33 12a2 2 0 1 1 4 0 2 2 0 1 1-4 0zM16.5 7.5a2 2 0 1 1 4 0 2 2 0 1 1-4 0zM4 17a2 2 0 1 1 4 0 2 2 0 1 1-4 0z"/><path d="M9 26c8.5-1.5 21-1.5 27 0l2-12-7 11V11l-5.5 13.5-3-15-3 15-5.5-14V25L7 14l2 12z"/><path d="M9 26c0 2 1.5 2 2.5 4 1 1.5 1 1 .5 3.5-1.5 1-1.5 2.5-1.5 2.5-1.5 1.5.5 2.5.5 2.5 6.5 1 16.5 1 23 0 0 0 1.5-1 0-2.5 0 0 .5-1.5-1-2.5-.5-2.5-.5-2 .5-3.5 1-2 2.5-2 2.5-4-8.5-1.5-18.5-1.5-27 0z"/></g>`,
  // King
  6: `<g><path d="M22.5 11.63V6M20 8h5" fill="none"/><path d="M22.5 25s4.5-7.5 3-10.5c0 0-1-2.5-3-2.5s-3 2.5-3 2.5c-1.5 3 3 10.5 3 10.5"/><path d="M11.5 37c5.5 3.5 15.5 3.5 21 0v-7s9-4.5 6-10.5c-4-6.5-13.5-3.5-16 4V27v-3.5c-3.5-7.5-13-10.5-16-4-3 6 5 10 5 10V37z"/></g>`,
};

function renderPieceSvg(piece, x, y, size) {
  const ap = Math.abs(piece);
  const isW = piece > 0;
  const fill = isW ? "#f8f3e9" : "#221e1b";
  const stroke = isW ? "#241f1b" : "#ded6ca";
  const sw = isW ? 1.55 : 1.3;
  const sc = size / 45;
  let accent = "";
  if (ap === 2) {
    accent = `<circle cx="15.2" cy="14.2" r="1.15" fill="${isW ? "#241f1b" : "#ded6ca"}" stroke="none"/>`;
  } else if (ap === 3) {
    accent = `<path d="M17.5 30h10M15 32h15M22.5 15.5v5M20 18h5" fill="none" stroke="${stroke}" stroke-width="1.3"/>`;
  } else if (ap === 4) {
    accent = `<path d="M11 14h23M14 17h17M14 29.5h17" fill="none" stroke="${stroke}" stroke-width="1.2"/>`;
  } else if (ap === 5) {
    accent = `<path d="M11.5 30c3.5-1 18.5-1 22 0M12 33.5c6-1 15-1 21 0" fill="none" stroke="${stroke}" stroke-width="1.25"/>`;
  } else if (ap === 6) {
    accent = `<path d="M11.5 30c5.5-3 15.5-3 21 0M11.5 33.5c5.5-3 15.5-3 21 0M11.5 37c5.5-3 15.5-3 21 0" fill="none" stroke="${stroke}" stroke-width="1.25"/>`;
  }
  return `<g transform="translate(${x.toFixed(1)},${y.toFixed(1)}) scale(${sc.toFixed(4)})" fill="${fill}" stroke="${stroke}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${PIECE_PATHS[ap]}${accent}</g>`;
}

function sqToXY(sq, flipped, sqSize) {
  const r = sq >> 3, c = sq & 7;
  const vr = flipped ? 7 - r : r;
  const vc = flipped ? 7 - c : c;
  return [vc * sqSize, vr * sqSize];
}

function sqCenter(sq, flipped, sqSize) {
  const [x, y] = sqToXY(sq, flipped, sqSize);
  return [x + sqSize / 2, y + sqSize / 2];
}

function parseUciSqs(uci) {
  if (!uci || uci.length < 4) return null;
  const fc = uci.charCodeAt(0) - 97;
  const fr = 8 - (uci.charCodeAt(1) - 48);
  const tc = uci.charCodeAt(2) - 97;
  const tr = 8 - (uci.charCodeAt(3) - 48);
  if (fc < 0 || fc > 7 || tc < 0 || tc > 7 || fr < 0 || fr > 7 || tr < 0 || tr > 7) return null;
  return [fr * 8 + fc, tr * 8 + tc];
}

function heatFill(val, maxVal, isTrauma) {
  if (maxVal <= 1e-6) return "transparent";
  const t = Math.max(-1, Math.min(1, val / maxVal));
  if (isTrauma) {
    if (t >= 0) return `rgba(251, 113, 133, ${(0.08 + 0.52 * t).toFixed(3)})`;
    return `rgba(52, 211, 153, ${(0.08 + 0.44 * Math.abs(t)).toFixed(3)})`;
  }
  return `rgba(251, 191, 36, ${(0.05 + 0.54 * Math.abs(t)).toFixed(3)})`;
}

function arrowSvg(fromSq, toSq, flipped, sqSize, color, width, dashed, opacity, markerId) {
  const [x1, y1] = sqCenter(fromSq, flipped, sqSize);
  const [x2, y2] = sqCenter(toSq, flipped, sqSize);
  const dx = x2 - x1, dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const shrink = sqSize * 0.24;
  const ex = x2 - (dx / len) * shrink;
  const ey = y2 - (dy / len) * shrink;
  const sx = x1 + (dx / len) * (sqSize * 0.14);
  const sy = y1 + (dy / len) * (sqSize * 0.14);
  const dashAttr = dashed ? `stroke-dasharray="9,6"` : "";
  return `<line x1="${sx.toFixed(1)}" y1="${sy.toFixed(1)}" x2="${ex.toFixed(1)}" y2="${ey.toFixed(1)}" stroke="${color}" stroke-width="${width}" stroke-linecap="round" opacity="${opacity}" ${dashAttr} marker-end="url(#${markerId})"/>`;
}

/**
 * Render an interactive 8x8 SVG chess board with vector overlays.
 * @param {object} opts
 */
export function renderBoardSvg(opts) {
  const {
    board,
    flipped = false,
    size = 440,
    uid = "b0",
    selectedSq = -1,
    legalTargets = [],
    lastMove = null,
    overlay = "vectors", // "none" | "vectors" | "trauma" | "curl" | "wall"
    showSeam = true,
    fieldFrame = null,   // { fx[64], fy[64], sqHeat[64], curl[64], wall[64], tear[64] }
    primaryArrows = [],  // [{ uci, color, width, dashed, opacity }]
    secondaryArrows = [],
    interactive = true,
  } = opts;

  const sqSize = size / 8;
  const legalSet = new Set(legalTargets);
  const lastPair = lastMove ? parseUciSqs(lastMove) : null;

  let defs = `<defs>
    <marker id="${uid}-amb" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.6" markerHeight="4.6" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#f59e0b"/></marker>
    <marker id="${uid}-em" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.6" markerHeight="4.6" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#34d399"/></marker>
    <marker id="${uid}-st" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="4.6" markerHeight="4.6" orient="auto-start-reverse"><path d="M0 1 L10 5 L0 9 z" fill="#60a5fa"/></marker>
    <marker id="${uid}-vec" viewBox="0 0 10 10" refX="8" refY="5" markerWidth="3.2" markerHeight="3.2" orient="auto"><path d="M0 1 L10 5 L0 9 z" fill="#1c1917"/></marker>
  </defs>`;

  let squares = "";
  let heat = "";
  let coords = "";
  let hits = "";

  // Compute max normalization for heatmap
  let maxH = 0.01;
  if (fieldFrame) {
    const arr = overlay === "curl" ? fieldFrame.curl : (overlay === "wall" ? fieldFrame.wall : fieldFrame.sqHeat);
    if (arr) {
      for (let i = 0; i < 64; i++) {
        const av = Math.abs(arr[i] || 0);
        if (av > maxH) maxH = av;
      }
    }
  }

  for (let sq = 0; sq < 64; sq++) {
    const r = sq >> 3, c = sq & 7;
    const [x, y] = sqToXY(sq, flipped, sqSize);
    const isLight = (r + c) % 2 === 0;
    const baseCol = isLight ? "#dfd5c5" : "#847365";
    squares += `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" fill="${baseCol}"/>`;

    if (lastPair && (sq === lastPair[0] || sq === lastPair[1])) {
      squares += `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" fill="rgba(251, 191, 36, 0.30)"/>`;
    }
    if (sq === selectedSq) {
      squares += `<rect x="${x + 1.5}" y="${y + 1.5}" width="${sqSize - 3}" height="${sqSize - 3}" fill="rgba(52, 211, 153, 0.30)" stroke="#34d399" stroke-width="2.5"/>`;
    }

    if (fieldFrame && overlay !== "none") {
      if (overlay === "trauma" && fieldFrame.sqHeat) {
        heat += `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" fill="${heatFill(fieldFrame.sqHeat[sq], maxH, true)}"/>`;
      } else if (overlay === "curl" && fieldFrame.curl) {
        const v = fieldFrame.curl[sq] || 0;
        const mag = Math.min(1, Math.abs(v) / maxH);
        if (mag > 0.1) {
          const cx = x + sqSize / 2, cy = y + sqSize / 2;
          const rad = sqSize * (0.18 + 0.24 * mag);
          heat += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${rad.toFixed(1)}" fill="rgba(251,191,36,${(mag * 0.24).toFixed(3)})" stroke="rgba(245,158,11,${(0.35 + mag * 0.55).toFixed(3)})" stroke-width="${(1 + mag * 1.4).toFixed(1)}" stroke-dasharray="4,2.5"/>`;
        }
      } else if (overlay === "wall" && fieldFrame.wall) {
        const wv = Math.min(1, Math.abs(fieldFrame.wall[sq] || 0) / maxH);
        const tv = fieldFrame.tear ? Math.min(1, Math.abs(fieldFrame.tear[sq] || 0) / (maxH * 0.9 + 0.05)) : 0;
        if (wv > 0.06) {
          heat += `<rect x="${x + 1}" y="${y + 1}" width="${sqSize - 2}" height="${sqSize - 2}" fill="rgba(251,146,60,${(wv * 0.45).toFixed(3)})"/>`;
        }
        if (tv > 0.12) {
          heat += `<rect x="${x + 3}" y="${y + 3}" width="${sqSize - 6}" height="${sqSize - 6}" fill="none" stroke="rgba(96,165,250,${(tv * 0.85).toFixed(3)})" stroke-width="2"/>`;
        }
      } else if (overlay === "vectors" && fieldFrame.sqHeat) {
        heat += `<rect x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" fill="${heatFill(fieldFrame.sqHeat[sq], maxH, true)}" opacity="0.58"/>`;
      }
    }

    // Coordinates on outer rim
    const vr = flipped ? 7 - r : r;
    const vc = flipped ? 7 - c : c;
    const coordCol = isLight ? "#6b5d50" : "#e7ded0";
    if (vc === 0) {
      coords += `<text x="${x + 3}" y="${y + 11}" font-family="ui-monospace,monospace" font-size="9.5" font-weight="600" fill="${coordCol}" opacity="0.88">${8 - r}</text>`;
    }
    if (vr === 7) {
      coords += `<text x="${x + sqSize - 8}" y="${y + sqSize - 3}" font-family="ui-monospace,monospace" font-size="9.5" font-weight="600" fill="${coordCol}" opacity="0.88">${BOARD_FILES[c]}</text>`;
    }

    if (interactive) {
      hits += `<rect class="sq-hit" data-sq="${sq}" x="${x}" y="${y}" width="${sqSize}" height="${sqSize}" fill="transparent"/>`;
    }
  }

  // (6+2)^2 central 2x2 seam hairline (d4, e4, d5, e5)
  let seamSvg = "";
  if (showSeam) {
    const sx = sqSize * 3, sy = sqSize * 3;
    seamSvg = `<rect x="${sx}" y="${sy}" width="${sqSize * 2}" height="${sqSize * 2}" fill="none" stroke="rgba(251,191,36,0.58)" stroke-width="1.4" stroke-dasharray="4,3" pointer-events="none"/>`;
  }

  // Field flow vectors (fx, fy)
  let vectors = "";
  if (fieldFrame && overlay === "vectors" && fieldFrame.fx && fieldFrame.fy) {
    let maxF = 0.05;
    for (let i = 0; i < 64; i++) {
      const m = Math.hypot(fieldFrame.fx[i], fieldFrame.fy[i]);
      if (m > maxF) maxF = m;
    }
    for (let sq = 0; sq < 64; sq++) {
      const fx = fieldFrame.fx[sq], fy = fieldFrame.fy[sq];
      const mag = Math.hypot(fx, fy);
      if (mag < maxF * 0.14) continue;
      const [cx, cy] = sqCenter(sq, flipped, sqSize);
      const scale = (sqSize * 0.36) * Math.min(1, mag / maxF);
      const ux = (flipped ? -fx : fx) / mag;
      const uy = (flipped ? -fy : fy) / mag;
      const x2 = cx + ux * scale;
      const y2 = cy + uy * scale;
      vectors += `<line x1="${cx.toFixed(1)}" y1="${cy.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="rgba(28,25,23,0.55)" stroke-width="1.6" stroke-linecap="round" marker-end="url(#${uid}-vec)" pointer-events="none"/>`;
    }
  }

  // Legal move dots / rings
  let legalSvg = "";
  for (const tsq of legalSet) {
    const [cx, cy] = sqCenter(tsq, flipped, sqSize);
    if (board[tsq] !== 0) {
      legalSvg += `<circle cx="${cx}" cy="${cy}" r="${sqSize * 0.41}" fill="none" stroke="rgba(28,25,23,0.45)" stroke-width="3.2" pointer-events="none"/>`;
    } else {
      legalSvg += `<circle cx="${cx}" cy="${cy}" r="${sqSize * 0.15}" fill="rgba(28,25,23,0.34)" pointer-events="none"/>`;
    }
  }

  // Pieces
  let pieces = "";
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (!p) continue;
    const [x, y] = sqToXY(sq, flipped, sqSize);
    pieces += renderPieceSvg(p, x + sqSize * 0.04, y + sqSize * 0.04, sqSize * 0.92);
  }

  // Move / PV arrows
  let arrows = "";
  for (const a of secondaryArrows) {
    const pair = parseUciSqs(a.uci);
    if (!pair) continue;
    const mk = a.color === "#60a5fa" ? `${uid}-st` : (a.color === "#34d399" ? `${uid}-em` : `${uid}-amb`);
    arrows += arrowSvg(pair[0], pair[1], flipped, sqSize, a.color || "#60a5fa", a.width || 4.8, !!a.dashed, a.opacity ?? 0.85, mk);
  }
  for (const a of primaryArrows) {
    const pair = parseUciSqs(a.uci);
    if (!pair) continue;
    const mk = a.color === "#60a5fa" ? `${uid}-st` : (a.color === "#34d399" ? `${uid}-em` : `${uid}-amb`);
    arrows += arrowSvg(pair[0], pair[1], flipped, sqSize, a.color || "#f59e0b", a.width || 5.4, !!a.dashed, a.opacity ?? 0.9, mk);
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">${defs}<g>${squares}${heat}${seamSvg}${vectors}${legalSvg}</g><g pointer-events="none">${pieces}${arrows}</g><g pointer-events="none">${coords}</g><g>${hits}</g></svg>`;
}

/**
 * Produce a publication-grade standalone SVG snapshot with title, regime stamp,
 * FEN, #q= token, CVE/1 graphHash, and engine telemetry footer.
 */
export function buildExportSnapshotSvg({
  boardSvg,
  title,
  regime,
  fen,
  qToken,
  graphHash,
  tickLabel,
  summaryLine,
  boardSize = 640,
}) {
  const pad = 28;
  const hdH = 62;
  const ftH = 74;
  const W = boardSize + pad * 2;
  const H = hdH + boardSize + ftH + pad;
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const inner = boardSvg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">
  <rect width="${W}" height="${H}" fill="#1b1816"/>
  <rect x="1" y="1" width="${W - 2}" height="${H - 2}" rx="12" fill="none" stroke="rgba(160,150,140,0.28)" stroke-width="2"/>
  <text x="${pad}" y="30" fill="#fbbf24" font-family="ui-monospace,Menlo,monospace" font-size="13" font-weight="700" letter-spacing="1.2">◇ EIDOLA · INVARIANT VECTOR CHESS</text>
  <text x="${pad}" y="50" fill="#efedeb" font-family="ui-sans-serif,system-ui,sans-serif" font-size="16" font-weight="600">${esc(title)}</text>
  <text x="${W - pad}" y="30" text-anchor="end" fill="#34d399" font-family="ui-monospace,Menlo,monospace" font-size="11.5" font-weight="600">${esc(regime)}</text>
  <text x="${W - pad}" y="50" text-anchor="end" fill="#9b938b" font-family="ui-monospace,Menlo,monospace" font-size="11.5">${esc(tickLabel)}</text>
  <g transform="translate(${pad},${hdH})">
    <svg viewBox="0 0 ${boardSize} ${boardSize}" width="${boardSize}" height="${boardSize}">${inner}</svg>
  </g>
  <text x="${pad}" y="${hdH + boardSize + 24}" fill="#efedeb" font-family="ui-monospace,Menlo,monospace" font-size="11.5">${esc(summaryLine)}</text>
  <text x="${pad}" y="${hdH + boardSize + 44}" fill="#b9b3ad" font-family="ui-monospace,Menlo,monospace" font-size="10.2">FEN: ${esc(fen)}</text>
  <text x="${pad}" y="${hdH + boardSize + 62}" fill="#766f68" font-family="ui-monospace,Menlo,monospace" font-size="10.2">#q=${esc(qToken)}  ·  CVE/1 graphHash: ${esc((graphHash || "").slice(0, 16))}</text>
</svg>`;
}

/**
 * Trigger browser download of standalone SVG or high-res PNG (1600x1760).
 */
export function downloadBlobFile(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { document.body.removeChild(a); URL.revokeObjectURL(url); }, 400);
}

export async function exportBoardAsPng(svgString, filename) {
  const targetW = 1400;
  const vbMatch = svgString.match(/viewBox="0 0 (\d+(?:\.\d+)?) (\d+(?:\.\d+)?)"/);
  const aspect = vbMatch ? (parseFloat(vbMatch[2]) / parseFloat(vbMatch[1])) : 1.15;
  const targetH = Math.round(targetW * aspect);
  const img = new Image();
  const uri = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(svgString);
  await new Promise((resolve, reject) => {
    img.onload = resolve;
    img.onerror = reject;
    img.src = uri;
  });
  const canvas = document.createElement("canvas");
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext("2d");
  ctx.drawImage(img, 0, 0, targetW, targetH);
  await new Promise((resolve) => canvas.toBlob((blob) => {
    if (blob) downloadBlobFile(blob, filename);
    resolve();
  }, "image/png"));
}
