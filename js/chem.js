/* Chemie-Hilfen, gemeinsam für Aufgaben (tasks.js) und Animationen (animations.js):
 *  - Summenformeln lesen ("Cu(NO3)2", "MnO4^-", "Fe^3+") und hübsch darstellen
 *  - MO-Schemata zweiatomiger Moleküle (Besetzung, Bindungsordnung, SVG) */
(function () {
  "use strict";

  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---------- Formeln ----------
  const SUB = "₀₁₂₃₄₅₆₇₈₉", SUP = { "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴", "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "+": "⁺", "-": "⁻" };

  // "Cr2O7^2-" → "Cr₂O₇²⁻", "CuSO4*5H2O" → "CuSO₄ · 5 H₂O"
  function pretty(f) {
    const [body, charge] = String(f).split("^");
    let out = body.split("*").map((part, k) => {
      const m = part.match(/^(\d+)(.*)$/);
      const coef = k > 0 && m ? `${m[1]} ` : "";
      const rest = k > 0 && m ? m[2] : part;
      return coef + rest.replace(/([A-Za-z\)\]])(\d+)/g, (_, a, d) => a + d.split("").map((x) => SUB[x]).join(""));
    }).join(" · ");
    if (charge) out += charge.split("").map((c) => SUP[c] || c).join("");
    return out;
  }

  // Atome zählen: "Cu(NO3)2" → { Cu: 1, N: 2, O: 6 }, Ladung extra
  function parse(f) {
    const [body, chargeStr] = String(f).split("^");
    let charge = 0;
    if (chargeStr) {
      const m = chargeStr.match(/^(\d*)([+-])$/);
      charge = (m[1] ? Number(m[1]) : 1) * (m[2] === "-" ? -1 : 1);
    }
    const atoms = {};
    body.split("*").forEach((part) => {
      const m = part.match(/^(\d+)(.*)$/);
      const mult = m ? Number(m[1]) : 1;
      const counts = parseGroup(m ? m[2] : part);
      for (const [el, n] of Object.entries(counts)) atoms[el] = (atoms[el] || 0) + n * mult;
    });
    return { atoms, charge };
  }

  function parseGroup(s) {
    const stack = [{}];
    const re = /([A-Z][a-z]?|\(|\[|\)|\])(\d*)/g;
    let m;
    while ((m = re.exec(s))) {
      const [, tok, num] = m;
      const n = num ? Number(num) : 1;
      if (tok === "(" || tok === "[") stack.push({});
      else if (tok === ")" || tok === "]") {
        const g = stack.pop();
        const top = stack[stack.length - 1];
        for (const [el, c] of Object.entries(g)) top[el] = (top[el] || 0) + c * n;
      } else {
        const top = stack[stack.length - 1];
        top[tok] = (top[tok] || 0) + n;
      }
    }
    return stack[0];
  }

  // Molare Massen (g/mol, gerundet wie in Lehrbüchern)
  const MASS = { H: 1.008, He: 4.003, Li: 6.94, C: 12.011, N: 14.007, O: 15.999, F: 18.998, Na: 22.99, Mg: 24.305, Al: 26.982, Si: 28.086, P: 30.974, S: 32.06, Cl: 35.45, K: 39.098, Ca: 40.078, Cr: 51.996, Mn: 54.938, Fe: 55.845, Cu: 63.546, Zn: 65.38, Br: 79.904, Ag: 107.87, I: 126.9, Ba: 137.33, Au: 196.97, Hg: 200.59, Pb: 207.2 };
  function molarMass(f) {
    const { atoms } = parse(f);
    return Object.entries(atoms).reduce((s, [el, n]) => s + MASS[el] * n, 0);
  }

  // ---------- MO-Theorie ----------
  // Orbitale von unten nach oben. b: +1 bindend, −1 antibindend. deg: Entartung.
  const MO_SETS = {
    "1s": [
      { key: "σ1s", b: 1, deg: 1, y: 250 },
      { key: "σ*1s", b: -1, deg: 1, y: 150 }
    ],
    // Li₂ bis N₂: s-p-Mischung hebt σ2p über π2p
    mix: [
      { key: "σ2s", b: 1, deg: 1, y: 350 },
      { key: "σ*2s", b: -1, deg: 1, y: 280 },
      { key: "π2p", b: 1, deg: 2, y: 232 },
      { key: "σ2p", b: 1, deg: 1, y: 192 },
      { key: "π*2p", b: -1, deg: 2, y: 125 },
      { key: "σ*2p", b: -1, deg: 1, y: 75 }
    ],
    // O₂ bis Ne₂: keine nennenswerte s-p-Mischung
    nomix: [
      { key: "σ2s", b: 1, deg: 1, y: 350 },
      { key: "σ*2s", b: -1, deg: 1, y: 280 },
      { key: "σ2p", b: 1, deg: 1, y: 238 },
      { key: "π2p", b: 1, deg: 2, y: 198 },
      { key: "π*2p", b: -1, deg: 2, y: 125 },
      { key: "σ*2p", b: -1, deg: 1, y: 75 }
    ]
  };

  // e: Elektronen in den gezeigten MOs; atom: Element; neutral: Atomorbitale mit Elektronen zeigen
  const SPECIES = {
    "H2+": { label: "H₂⁺", atom: "H", e: 1, set: "1s" },
    H2: { label: "H₂", atom: "H", e: 2, set: "1s", neutral: true },
    "He2+": { label: "He₂⁺", atom: "He", e: 3, set: "1s" },
    He2: { label: "He₂", atom: "He", e: 4, set: "1s", neutral: true },
    Li2: { label: "Li₂", atom: "Li", e: 2, set: "mix", neutral: true },
    Be2: { label: "Be₂", atom: "Be", e: 4, set: "mix", neutral: true },
    B2: { label: "B₂", atom: "B", e: 6, set: "mix", neutral: true },
    C2: { label: "C₂", atom: "C", e: 8, set: "mix", neutral: true },
    "N2+": { label: "N₂⁺", atom: "N", e: 9, set: "mix" },
    N2: { label: "N₂", atom: "N", e: 10, set: "mix", neutral: true },
    "O2+": { label: "O₂⁺", atom: "O", e: 11, set: "nomix", name: "Dioxygenyl-Kation" },
    O2: { label: "O₂", atom: "O", e: 12, set: "nomix", neutral: true },
    "O2-": { label: "O₂⁻", atom: "O", e: 13, set: "nomix", name: "Hyperoxid-Anion (Superoxid)" },
    "O2 2-": { label: "O₂²⁻", atom: "O", e: 14, set: "nomix", name: "Peroxid-Anion" },
    F2: { label: "F₂", atom: "F", e: 14, set: "nomix", neutral: true },
    Ne2: { label: "Ne₂", atom: "Ne", e: 16, set: "nomix", neutral: true }
  };

  // Einzelne Kästchen (π-Orbitale = 2 Kästchen) in Füllreihenfolge
  function boxes(setName) {
    const out = [];
    MO_SETS[setName].forEach((o, level) => {
      for (let k = 0; k < o.deg; k++) out.push({ level, sub: k, key: o.key, b: o.b, y: o.y, deg: o.deg });
    });
    return out;
  }

  // Aufbauprinzip + Hundsche Regel: Liste der Kästchen-Indizes in Füllreihenfolge (je Elektron)
  function fillOrder(setName) {
    const bx = boxes(setName), order = [];
    const levels = MO_SETS[setName];
    let idx = 0;
    levels.forEach((o) => {
      const ids = bx.map((b, i) => i).filter((i) => bx[i].key === o.key);
      ids.forEach((i) => order.push(i)); // zuerst einfach besetzen (Hund)
      ids.forEach((i) => order.push(i)); // dann paaren
      idx += o.deg;
    });
    return order;
  }

  function occupancy(id) {
    const sp = SPECIES[id];
    const occ = boxes(sp.set).map(() => 0);
    fillOrder(sp.set).slice(0, sp.e).forEach((i) => { occ[i] += 1; });
    return occ;
  }

  function analyse(setName, occ) {
    const bx = boxes(setName);
    let bond = 0, anti = 0, unpaired = 0;
    occ.forEach((n, i) => { if (bx[i].b > 0) bond += n; else anti += n; if (n === 1) unpaired += 1; });
    return { bond, anti, order: (bond - anti) / 2, unpaired, magnetic: unpaired ? "paramagnetisch" : "diamagnetisch" };
  }

  // Valenzelektronen der Atome in den Atomorbitalen (für die Seiten des Schemas)
  const VALENCE = { H: 1, He: 2, Li: 1, Be: 2, B: 3, C: 4, N: 5, O: 6, F: 7, Ne: 8 };
  function atomOcc(atom) {
    const n = VALENCE[atom];
    if (atom === "H" || atom === "He") return { s: n, p: [] };
    const s = Math.min(2, n), rest = n - s;
    const p = [0, 0, 0];
    for (let k = 0; k < rest; k++) p[k % 3] += 1;
    return { s, p };
  }

  // Elektron als Halbpfeil (wie im Lehrbuch): n = 1 → ↿, n = 2 → ↿⇂
  function spin(x, y, up, color, extra = "") {
    const h = 9;
    return up
      ? `<path d="M${x} ${y + h} V${y - h} l-4.5 6" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`
      : `<path d="M${x} ${y - h} V${y + h} l4.5 -6" fill="none" stroke="${color}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
  }
  function arrows(x, y, w, n, color = "#1b2540", extra = "") {
    let s = "";
    if (n >= 1) s += spin(x + (n === 2 ? w * 0.36 : w / 2), y, true, color, extra);
    if (n === 2) s += spin(x + w * 0.64, y, false, color, extra);
    return s;
  }

  // Geometrie eines MO-Kästchens (für Animationen, z. B. fallende Elektronen)
  const MO_BW = 44, MO_BH = 28, MO_W = 600;
  function moBox(id, i) {
    const b = boxes(SPECIES[id].set)[i];
    return { x: MO_W / 2 - (b.deg * MO_BW) / 2 + b.sub * MO_BW, y: b.y, w: MO_BW, h: MO_BH };
  }

  let moUid = 0;
  // SVG eines MO-Schemas. occ: Elektronen pro Kästchen.
  // opts.clickable: data-box-Attribute, opts.highlight: Kästchen hervorheben,
  // opts.showAtoms: Atomorbitale besetzt zeigen, opts.drop: { box, t, n } fallendes Elektron
  function moSvg(id, occ, opts = {}) {
    const sp = SPECIES[id];
    const bx = boxes(sp.set);
    const u = `mo${++moUid}`;
    const W = MO_W, H = sp.set === "1s" ? 300 : 400;
    const BW = MO_BW, BH = MO_BH;
    const cx = W / 2;
    let s = `<svg viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg" class="mo-svg">
      <defs>
        <linearGradient id="${u}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f3f6ff"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
        <linearGradient id="${u}-ax" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#c5cbe0"/><stop offset="1" stop-color="#5c6ac4"/></linearGradient>
        <linearGradient id="${u}-b" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f1fcf3"/><stop offset="1" stop-color="#c9f0d3"/></linearGradient>
        <linearGradient id="${u}-a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff5f5"/><stop offset="1" stop-color="#ffd8d8"/></linearGradient>
        <linearGradient id="${u}-ao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#eceff6"/></linearGradient>
        <linearGradient id="${u}-hl" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff9db"/><stop offset="1" stop-color="#ffe066"/></linearGradient>
        <filter id="${u}-sh" x="-20%" y="-30%" width="140%" height="170%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-color="#1b2540" flood-opacity="0.18"/></filter>
        <filter id="${u}-gl" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="4"/></filter>
        <marker id="${u}-arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#5c6ac4"/></marker>
      </defs>
      <rect width="${W}" height="${H}" rx="12" fill="url(#${u}-bg)"/>`;
    s += `<line x1="24" y1="${H - 22}" x2="24" y2="26" stroke="url(#${u}-ax)" stroke-width="2.5" stroke-linecap="round" marker-end="url(#${u}-arr)"/>`;
    s += `<text x="16" y="${H / 2}" font-size="12" fill="#6b74a8" font-weight="600" transform="rotate(-90 16 ${H / 2})" text-anchor="middle" letter-spacing="1">ENERGIE</text>`;
    const head = (x, t, main) => `<text x="${x}" y="22" font-size="${main ? 16 : 14}" text-anchor="middle" fill="${main ? "#1b2540" : "#6b74a8"}" font-weight="800">${esc(t)}</text>`;
    s += head(105, `Atom ${sp.atom}`) + head(W - 105, `Atom ${sp.atom}`) + head(cx, `Molekül ${sp.label}`, true);

    // Atomorbitale links/rechts
    const ao = sp.set === "1s" ? [{ name: "1s", y: 200, n: 1 }] : [{ name: "2s", y: 315, n: 1 }, { name: "2p", y: 155, n: 3 }];
    const aoOcc = opts.showAtoms !== false && sp.neutral ? atomOcc(sp.atom) : null;
    const aoBoxes = (side) => ao.map((a) => {
      const total = a.n * BW;
      const x0 = side === "L" ? 105 - total / 2 : W - 105 - total / 2;
      return { a, x0, total };
    });

    // Verbindungslinien AO → MO (zuerst, damit sie hinter den Kästchen liegen)
    const levels = MO_SETS[sp.set];
    levels.forEach((o) => {
      const fromAO = sp.set === "1s" ? ao[0] : o.key.includes("2s") ? ao[0] : ao[1];
      const span = (o.deg * BW) / 2;
      const aoL = aoBoxes("L").find((b) => b.a === fromAO), aoR = aoBoxes("R").find((b) => b.a === fromAO);
      const col = o.b > 0 ? "#8ce99a" : "#ffa8a8";
      s += `<path d="M${aoL.x0 + aoL.total + 2} ${fromAO.y} C${aoL.x0 + aoL.total + 40} ${fromAO.y}, ${cx - span - 40} ${o.y}, ${cx - span - 2} ${o.y}" fill="none" stroke="${col}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
      s += `<path d="M${aoR.x0 - 2} ${fromAO.y} C${aoR.x0 - 40} ${fromAO.y}, ${cx + span + 40} ${o.y}, ${cx + span + 2} ${o.y}" fill="none" stroke="${col}" stroke-width="1.6" stroke-dasharray="5 4"/>`;
    });

    ["L", "R"].forEach((side) => {
      aoBoxes(side).forEach(({ a, x0 }) => {
        for (let k = 0; k < a.n; k++) {
          const x = x0 + k * BW;
          s += `<rect x="${x + 1}" y="${a.y - BH / 2}" width="${BW - 2}" height="${BH}" rx="6" fill="url(#${u}-ao)" stroke="#aab1c8" stroke-width="1.3" filter="url(#${u}-sh)"/>`;
          if (aoOcc) s += arrows(x, a.y, BW, a.name.endsWith("s") ? aoOcc.s : aoOcc.p[k], "#7a83a6");
        }
        s += `<text x="${side === "L" ? x0 - 8 : x0 + a.n * BW + 8}" y="${a.y + 5}" font-size="13" font-weight="700" fill="#7a83a6" text-anchor="${side === "L" ? "end" : "start"}">${a.name}</text>`;
      });
    });

    // MO-Kästchen
    bx.forEach((b, i) => {
      const x = cx - (b.deg * BW) / 2 + b.sub * BW;
      const anti = b.b < 0;
      const hl = opts.highlight === i;
      if (hl) s += `<rect x="${x - 2}" y="${b.y - BH / 2 - 2}" width="${BW + 4}" height="${BH + 4}" rx="8" fill="#ffd43b" opacity="0.55" filter="url(#${u}-gl)"/>`;
      s += `<g class="mo-box${opts.clickable ? " click" : ""}" ${opts.clickable ? `data-box="${i}" tabindex="0" role="button" aria-label="${esc(b.key)} ${b.deg > 1 ? b.sub + 1 : ""}"` : ""}>`;
      s += `<rect x="${x + 1}" y="${b.y - BH / 2}" width="${BW - 2}" height="${BH}" rx="6" fill="url(#${u}-${hl ? "hl" : anti ? "a" : "b"})" stroke="${anti ? "#e03131" : "#2f9e44"}" stroke-width="${hl ? 2.6 : 1.6}" filter="url(#${u}-sh)"/>`;
      s += arrows(x, b.y, BW, occ[i] || 0);
      s += `</g>`;
      if (b.sub === b.deg - 1) {
        const lx = x + BW + 10;
        const label = b.key;
        const pw = 14 + label.length * 8;
        s += `<rect x="${lx}" y="${b.y - 11}" width="${pw}" height="22" rx="11" fill="${anti ? "#fff0f0" : "#ebfbee"}"/>`;
        s += `<text x="${lx + pw / 2}" y="${b.y + 5}" font-size="13" font-weight="700" text-anchor="middle" fill="${anti ? "#c92a2a" : "#2b8a3e"}">${esc(label)}</text>`;
      }
    });

    // fallendes Elektron
    if (opts.drop) {
      const bxp = moBox(id, opts.drop.box);
      const t = Math.min(1, opts.drop.t);
      const e = 1 - Math.pow(1 - t, 3);
      const n = opts.drop.n; // 1 = erstes (↑), 2 = zweites (↓)
      const tx = bxp.x + (n === 2 ? bxp.w * 0.64 : bxp.w / 2);
      const y = 34 + (bxp.y - 34) * e;
      if (t < 1) {
        s += `<line x1="${tx}" y1="${Math.max(34, y - 60)}" x2="${tx}" y2="${y - 10}" stroke="#ffd43b" stroke-width="5" stroke-linecap="round" opacity="0.35"/>`;
        s += `<circle cx="${tx}" cy="${y}" r="13" fill="#ffd43b" opacity="0.55" filter="url(#${u}-gl)"/>`;
        s += spin(tx, y, n !== 2, "#e67700");
      }
      if (t >= 1) s += `<circle cx="${tx}" cy="${bxp.y}" r="${(10 + 18 * (opts.drop.after || 0)).toFixed(1)}" fill="none" stroke="#fab005" stroke-width="2" opacity="${(1 - (opts.drop.after || 0)).toFixed(2)}"/>`;
    }
    if (sp.set !== "1s") s += `<text x="${cx}" y="${H - 8}" font-size="11" text-anchor="middle" fill="#9aa1bd">1s-Elektronen (Rumpf) nicht gezeigt</text>`;
    return s + "</svg>";
  }

  window.Chem = { esc, pretty, parse, molarMass, MASS, MO_SETS, SPECIES, boxes, fillOrder, occupancy, analyse, atomOcc, moSvg, moBox };
})();
