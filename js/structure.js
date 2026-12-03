/* Zeichnet Aminosäuren im Lehrbuchstil als SVG:
 *
 *            H
 *            |      O
 *    H3N+ —  C  — C//
 *            |      \O−
 *       [Seitenkette]   ← hervorgehoben
 *
 * Das Rückgrat ist für alle gleich, die Seitenkette kommt aus dem Feld
 * "structure" der JSON-Daten (Format siehe README). */
(function () {
  "use strict";

  const U = 38;          // Pixel pro Bindungslänge
  const FONT = 15;       // Schriftgröße der Atomsymbole
  const SMALL = 10.5;    // Schriftgröße für Indizes und Ladungen
  const CHAR_W = 9.5;    // grobe Breite eines Großbuchstabens
  const CUT = 10;        // so weit endet eine Bindung vor einem beschrifteten Atom

  const BACKBONE = {
    atoms: {
      0: [0, 0, "C"],
      N: [-1.75, 0, "H3|N|+"],
      H: [0, -1.25, "H"],
      C: [1.4, 0, "C"],
      O1: [2.15, -0.8, "O"],
      O2: [2.15, 0.8, "O|−"]
    },
    bonds: [["N", 0], [0, "H"], [0, "C"], ["C", "O1", 2], ["C", "O2"]]
  };

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }

  // Beschriftung "Vorsilbe|Atom|Nachsilbe", z. B. "H3|N|+" oder "H3|C|".
  // Kurzformen: "C|H2" = Atom|Nachsilbe, "S" = nur Atom.
  // Bindungen enden immer am Hauptatom.
  function splitLabel(label) {
    const parts = label.split("|");
    if (parts.length === 1) return ["", parts[0], ""];
    if (parts.length === 2) return ["", parts[0], parts[1]];
    return parts;
  }

  // Ziffern tiefgestellt, + und − hochgestellt, als <tspan>s
  function richText(str) {
    let out = "";
    let shift = 0;
    for (const ch of str) {
      let target = 0, size = FONT;
      if (/[0-9]/.test(ch)) { target = 4; size = SMALL; }
      else if (ch === "+" || ch === "−") { target = -7; size = SMALL; }
      const dy = target - shift;
      shift = target;
      out += `<tspan dy="${dy}" font-size="${size}">${esc(ch)}</tspan>`;
    }
    return out;
  }

  function textWidth(str) {
    let w = 0;
    for (const ch of str) w += /[0-9+−]/.test(ch) ? 6 : CHAR_W;
    return w;
  }

  function render(spec, scale = 1) {
    const sc = spec || { atoms: [], bonds: [] };
    const pos = {};   // id → {x, y, label}
    const add = (id, [x, y, label]) => { pos[id] = { x: x * U, y: y * U, label: label || "" }; };

    for (const [id, a] of Object.entries(BACKBONE.atoms)) add(id, a);
    if (sc.nLabel) pos.N.label = sc.nLabel;
    sc.atoms.forEach((a, i) => add(i + 1, a));

    // Rahmen um die Seitenkette
    let sideBox = null;
    sc.atoms.forEach((_, i) => {
      const p = pos[i + 1];
      const [pre, main, suf] = splitLabel(p.label);
      const x1 = p.x - (main ? 7 : 2) - textWidth(pre);
      const x2 = p.x + (main ? 7 : 2) + textWidth(suf);
      const y1 = p.y - 10, y2 = p.y + 10;
      sideBox = sideBox
        ? [Math.min(sideBox[0], x1), Math.min(sideBox[1], y1), Math.max(sideBox[2], x2), Math.max(sideBox[3], y2)]
        : [x1, y1, x2, y2];
    });

    let svg = "";
    if (sideBox) {
      const pad = 7;
      svg += `<rect class="side" x="${sideBox[0] - pad}" y="${sideBox[1] - pad + 2}" width="${sideBox[2] - sideBox[0] + 2 * pad}" height="${sideBox[3] - sideBox[1] + 2 * pad - 2}" rx="6"/>`;
    }

    const allBonds = BACKBONE.bonds.concat(sc.bonds);
    for (const b of allBonds) {
      const p = pos[b[0]], q = pos[b[1]];
      if (!p || !q) continue;
      let dx = q.x - p.x, dy = q.y - p.y;
      const len = Math.hypot(dx, dy);
      dx /= len; dy /= len;
      const cutP = splitLabel(p.label)[1] ? CUT : 0;
      const cutQ = splitLabel(q.label)[1] ? CUT : 0;
      const x1 = p.x + dx * cutP, y1 = p.y + dy * cutP;
      const x2 = q.x - dx * cutQ, y2 = q.y - dy * cutQ;
      const line = (a, b, c, d) => `<line x1="${a.toFixed(1)}" y1="${b.toFixed(1)}" x2="${c.toFixed(1)}" y2="${d.toFixed(1)}"/>`;
      const nx = -dy, ny = dx; // Normale
      if (b[2] === 2) {
        const o = 2.4;
        svg += line(x1 + nx * o, y1 + ny * o, x2 + nx * o, y2 + ny * o);
        svg += line(x1 - nx * o, y1 - ny * o, x2 - nx * o, y2 - ny * o);
      } else if (b[2] === "i") {
        svg += line(x1, y1, x2, y2);
        const cx = b[3] * U, cy = b[4] * U;
        const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
        const side = (cx - mx) * nx + (cy - my) * ny > 0 ? 1 : -1;
        const o = 5 * side, t = 0.16 * len;
        svg += line(x1 + nx * o + dx * t, y1 + ny * o + dy * t, x2 + nx * o - dx * t, y2 + ny * o - dy * t);
      } else {
        svg += line(x1, y1, x2, y2);
      }
    }

    // Beschriftungen
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const p of Object.values(pos)) {
      const [pre, main, suf] = splitLabel(p.label);
      minX = Math.min(minX, p.x - 8 - textWidth(pre));
      maxX = Math.max(maxX, p.x + 8 + textWidth(suf));
      minY = Math.min(minY, p.y - 12);
      maxY = Math.max(maxY, p.y + 12);
      if (!main) continue;
      const y = p.y + FONT * 0.36;
      svg += `<text x="${p.x}" y="${y}" text-anchor="middle">${esc(main)}</text>`;
      if (pre) svg += `<text x="${p.x - CHAR_W * 0.55}" y="${y}" text-anchor="end">${richText(pre)}</text>`;
      if (suf) svg += `<text x="${p.x + CHAR_W * 0.55}" y="${y}" text-anchor="start">${richText(suf)}</text>`;
    }
    if (sideBox) {
      minX = Math.min(minX, sideBox[0] - 8); maxX = Math.max(maxX, sideBox[2] + 8);
      maxY = Math.max(maxY, sideBox[3] + 8);
    }
    const m = 6;
    const vb = [minX - m, minY - m, maxX - minX + 2 * m, maxY - minY + 2 * m].map((v) => v.toFixed(1));
    return `<svg class="aa" xmlns="http://www.w3.org/2000/svg" viewBox="${vb.join(" ")}" width="${(vb[2] * scale).toFixed(0)}" height="${(vb[3] * scale).toFixed(0)}" role="img">${svg}</svg>`;
  }

  window.AminoStructure = { render };
  window.Visuals = window.Visuals || {};
  window.Visuals.amino = { render };
})();
