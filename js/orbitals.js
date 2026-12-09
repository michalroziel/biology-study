/* Atomorbitale und Hybridisierung:
 * - window.Orb: Elektronenkonfiguration (auch Ionen) und Kästchenschema (aoSvg) für die Aufgabe "aofill"
 * - Animationen orbitals (Orbitale in 3D), hybridization (Schritt für Schritt), sigmaPi (Ethan/Ethen/Ethin)
 * Alles selbst gezeichnet (SVG), keine externen Ressourcen. */
(function () {
  "use strict";
  const A = (window.Animations = window.Animations || {});
  const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  const SUP = (n) => String(n).split("").map((d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).join("");
  let uidN = 0;
  const uidOf = (p) => `${p}${++uidN}`;

  function loop(tick) {
    let running = false, last = 0, raf = 0;
    const frame = (now) => {
      if (!running) return;
      const dt = Math.min(100, now - last);
      last = now;
      tick(dt);
      raf = requestAnimationFrame(frame);
    };
    return {
      play() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
      pause() { running = false; cancelAnimationFrame(raf); },
      get running() { return running; }
    };
  }

  // ---------------- Elektronenkonfiguration ----------------
  const ORDER = ["1s", "2s", "2p", "3s", "3p", "4s", "3d", "4p", "5s", "4d", "5p"];
  const CAP = { s: 2, p: 6, d: 10 };
  const NAMES = ["", "Wasserstoff", "Helium", "Lithium", "Beryllium", "Bor", "Kohlenstoff", "Stickstoff", "Sauerstoff", "Fluor", "Neon", "Natrium", "Magnesium", "Aluminium", "Silicium", "Phosphor", "Schwefel", "Chlor", "Argon", "Kalium", "Calcium", "Scandium", "Titan", "Vanadium", "Chrom", "Mangan", "Eisen", "Cobalt", "Nickel", "Kupfer", "Zink", "Gallium", "Germanium", "Arsen", "Selen", "Brom", "Krypton"];
  const SYM = ["", "H", "He", "Li", "Be", "B", "C", "N", "O", "F", "Ne", "Na", "Mg", "Al", "Si", "P", "S", "Cl", "Ar", "K", "Ca", "Sc", "Ti", "V", "Cr", "Mn", "Fe", "Co", "Ni", "Cu", "Zn", "Ga", "Ge", "As", "Se", "Br", "Kr"];
  const NOBLE = [[2, "He"], [10, "Ne"], [18, "Ar"], [36, "Kr"]];

  function fill(z) {
    const occ = {};
    let left = z;
    for (const s of ORDER) { const n = Math.min(left, CAP[s[1]]); occ[s] = n; left -= n; }
    if (z === 24) { occ["4s"] = 1; occ["3d"] = 5; }
    if (z === 29) { occ["4s"] = 1; occ["3d"] = 10; }
    return occ;
  }
  // Teilchen wie "Fe", "Fe2+", "Cl-", "O2-"
  function parseSpecies(id) {
    const m = /^([A-Z][a-z]?)(\d*)([+-]?)$/.exec(id);
    if (!m) throw new Error(`Unbekanntes Teilchen ${id}`);
    const z = SYM.indexOf(m[1]);
    const q = m[3] ? (m[3] === "+" ? 1 : -1) * Number(m[2] || 1) : 0;
    return { z, q, sym: m[1], label: `${m[1]}${q ? SUP(Math.abs(q) === 1 ? "" : Math.abs(q)).replace(/^$/, "") + (q > 0 ? "⁺" : "⁻") : ""}`, name: NAMES[z] };
  }
  function occupancy(id) {
    const sp = parseSpecies(id);
    const occ = fill(sp.z);
    if (sp.q < 0) {
      let add = -sp.q;
      for (const s of ORDER) { const free = CAP[s[1]] - occ[s]; const n = Math.min(free, add); occ[s] += n; add -= n; }
    } else if (sp.q > 0) {
      // Kationen: zuerst aus der höchsten Schale (4p, dann 4s, dann 3d)
      const lv = { s: 0, p: 1, d: 2 };
      const rm = ORDER.filter((s) => occ[s] > 0).sort((a, b) => (b[0] - a[0]) || (lv[b[1]] - lv[a[1]]));
      let take = sp.q;
      for (const s of rm) { const n = Math.min(occ[s], take); occ[s] -= n; take -= n; }
    }
    return occ;
  }
  // Edelgasrumpf des neutralen Atoms und die Valenz-Unterschalen, die im Kästchenschema erscheinen
  function layout(id) {
    const sp = parseSpecies(id);
    let core = null;
    for (const [nz, s] of NOBLE) if (nz < sp.z) core = [nz, s];
    const coreOcc = core ? fill(core[0]) : {};
    const period = sp.z <= 2 ? 1 : sp.z <= 10 ? 2 : sp.z <= 18 ? 3 : 4;
    const subs = { 1: ["1s"], 2: ["2s", "2p"], 3: ["3s", "3p"], 4: ["4s", "3d", "4p"] }[period];
    return { sp, core: core ? core[1] : null, coreOcc, subs };
  }
  // Pro Kästchen: Elektronen nach Hund (erst einfach, dann doppelt)
  function boxesFor(sub, n) {
    const k = CAP[sub[1]] / 2;
    return Array.from({ length: k }, (_, i) => (n >= k + i + 1 ? 2 : n > i ? 1 : 0));
  }
  function correctBoxes(id) {
    const L = layout(id), occ = occupancy(id);
    return L.subs.flatMap((s) => boxesFor(s, occ[s]));
  }
  function configText(id, withCore = true) {
    const L = layout(id), occ = occupancy(id);
    const lv = { s: 0, p: 1, d: 2 };
    const parts = L.subs.slice().sort((a, b) => (a[0] - b[0]) || (lv[a[1]] - lv[b[1]])).filter((s) => occ[s] > 0).map((s) => `${s}${SUP(occ[s])}`);
    return `${withCore && L.core ? `[${L.core}] ` : ""}${parts.join(" ")}`.trim() || `[${L.core}]`;
  }
  function unpaired(id) { return correctBoxes(id).filter((x) => x === 1).length; }

  function spin(x, y, up, col) {
    return up
      ? `<path d="M${x} ${y + 9} V${y - 9} L${x + 5} ${y - 3}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`
      : `<path d="M${x} ${y - 9} V${y + 9} L${x - 5} ${y + 3}" fill="none" stroke="${col}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>`;
  }
  function inBox(x, y, n, col = "#1b2540", col2) {
    if (n === 1) return spin(x, y, true, col);
    if (n === 2) return spin(x - 5, y, true, col) + spin(x + 5, y, false, col2 || col);
    return "";
  }

  // Kästchenschema: Unterschalen als Treppe in Aufbau-Reihenfolge (4s liegt unter 3d)
  const SUBCOL = { s: ["#e7f5ff", "#74c0fc"], p: ["#ebfbee", "#69db7c"], d: ["#f3f0ff", "#b197fc"] };
  function aoSvg(id, occ, opts = {}) {
    const L = layout(id);
    const BW = 30, BH = 28, GAP = 3, GG = 22;
    let x = L.core ? 78 : 24, s = "";
    const n = L.subs.length;
    const yOf = (i) => 46 + (n - 1 - i) * 40;
    const H = 46 + (n - 1) * 40 + 50;
    let k = 0;
    const u = uidOf("ao");
    s += `<defs><linearGradient id="${u}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f8f9ff"/><stop offset="1" stop-color="#eef1fb"/></linearGradient></defs>`;
    let body = "";
    L.subs.forEach((sub, i) => {
      const cnt = CAP[sub[1]] / 2, y = yOf(i), c = SUBCOL[sub[1]];
      body += `<text x="${x + (cnt * (BW + GAP) - GAP) / 2}" y="${y + BH + 18}" font-size="13" font-weight="700" fill="#5c6390" text-anchor="middle">${sub}</text>`;
      for (let j = 0; j < cnt; j++, k++) {
        const bx = x + j * (BW + GAP);
        const hl = opts.wrong && opts.wrong.has(sub);
        body += `<g class="mo-box${opts.clickable ? " click" : ""}" ${opts.clickable ? `data-box="${k}" tabindex="0" role="button" aria-label="${sub} Kästchen ${j + 1}"` : ""}>
          <rect x="${bx}" y="${y}" width="${BW}" height="${BH}" rx="6" fill="${c[0]}" stroke="${hl ? "#e03131" : c[1]}" stroke-width="${hl ? 2.4 : 1.6}"/>
          ${inBox(bx + BW / 2, y + BH / 2, occ[k] || 0)}</g>`;
      }
      x += cnt * (BW + GAP) - GAP + GG;
    });
    const W = Math.max(x + 10, 260);
    s += `<rect width="${W}" height="${H}" rx="12" fill="url(#${u}-bg)"/>`;
    s += `<path d="M14 ${H - 18} V18" stroke="#9aa1c4" stroke-width="1.6"/><path d="M9 26 L14 14 L19 26 Z" fill="#9aa1c4"/><text x="0" y="0" transform="translate(30 ${H - 20}) rotate(-90)" font-size="10" letter-spacing="1" fill="#9aa1c4" font-weight="700">ENERGIE</text>`;
    if (L.core) s += `<rect x="38" y="${yOf(n - 1) + BH + 30 - 24}" width="0" height="0"/><text x="58" y="${yOf(0) + BH / 2 + 5}" font-size="14" font-weight="800" fill="#868eab" text-anchor="middle">[${L.core}]</text>`;
    return `<svg viewBox="0 0 ${W} ${H}" style="max-width:${Math.round(W * 1.25)}px">${s}${body}</svg>`;
  }

  window.Orb = { parseSpecies, occupancy, layout, correctBoxes, configText, unpaired, aoSvg, boxesFor, SYM, NAMES, CAP };

  // ---------------- 3D-Grundlagen ----------------
  // Chemie-Achsen: x nach rechts, y in den Bildschirm, z nach oben
  const W3 = (c) => [c[0], c[2], -c[1]];
  function rot(p, ay, ax) {
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    const x1 = p[0] * cy + p[2] * sy, z1 = -p[0] * sy + p[2] * cy;
    return [x1, p[1] * cx - z1 * sx, p[1] * sx + z1 * cx];
  }
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
  function orbitDrag(svg, st, redraw) {
    let d = null;
    svg.style.touchAction = "none"; svg.style.cursor = "grab";
    svg.addEventListener("pointerdown", (e) => { d = { x: e.clientX, y: e.clientY, ay: st.ay, ax: st.ax }; svg.setPointerCapture(e.pointerId); st.auto = false; svg.style.cursor = "grabbing"; });
    svg.addEventListener("pointermove", (e) => {
      if (!d) return;
      st.ay = d.ay + (e.clientX - d.x) * 0.01;
      st.ax = Math.max(-1.4, Math.min(1.4, d.ax + (e.clientY - d.y) * 0.01));
      redraw();
    });
    const end = () => { d = null; svg.style.cursor = "grab"; };
    svg.addEventListener("pointerup", end); svg.addEventListener("pointercancel", end);
  }

  // Farbpaletten [hell, mittel, dunkel]
  const PAL = {
    plus: ["#bac8ff", "#4c6ef5", "#2f3fa8"], minus: ["#ffd8a8", "#f76707", "#b8400a"],
    s: ["#d0ebff", "#4dabf7", "#1864ab"], lp: ["#fff3bf", "#fcc419", "#c48a00"],
    pv: ["#e5dbff", "#9775fa", "#5f3dc4"], pv2: ["#f3d9fa", "#da77f2", "#9c36b5"],
    px: ["#ffc9c9", "#fa5252", "#c92a2a"], py: ["#d3f9d8", "#40c057", "#2b8a3e"], pz: ["#bac8ff", "#4c6ef5", "#2f3fa8"],
    hyb: ["#c3fae8", "#12b886", "#087f5b"], hybm: ["#ffd8a8", "#ff922b", "#d9480f"],
    H: ["#ffffff", "#e9ecef", "#adb5bd"], C: ["#868e96", "#495057", "#212529"], F: ["#d8f5a2", "#94d82d", "#5c940d"], Cl: ["#b2f2bb", "#40c057", "#2b8a3e"],
    N: ["#a5d8ff", "#339af0", "#1864ab"], O: ["#ffa8a8", "#fa5252", "#c92a2a"], B: ["#ffd8a8", "#fd7e14", "#d9480f"], Be: ["#e9ecef", "#adb5bd", "#495057"], P: ["#ffd8a8", "#ff922b", "#d9480f"], S: ["#fff3bf", "#fcc419", "#e67700"]
  };
  function defs(u) {
    return Object.entries(PAL).map(([k, c]) => `<radialGradient id="${u}-g-${k}" cx="0.38" cy="0.32" r="0.78"><stop offset="0" stop-color="${c[0]}"/><stop offset="0.55" stop-color="${c[1]}"/><stop offset="1" stop-color="${c[2]}"/></radialGradient>`).join("")
      + `<radialGradient id="${u}-floor" cx="0.5" cy="0.5" r="0.5"><stop offset="0" stop-color="#1b2540" stop-opacity="0.22"/><stop offset="1" stop-color="#1b2540" stop-opacity="0"/></radialGradient>
         <linearGradient id="${u}-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#f7f9ff"/><stop offset="1" stop-color="#e9eefb"/></linearGradient>
         <filter id="${u}-soft" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="2.5"/></filter>`;
  }

  // Szene: Liste von Objekten mit Tiefe z, wird von hinten nach vorne gezeichnet
  function scene(view) {
    const items = [];
    const P = (w) => { const r = rot(w, view.ay, view.ax); return { x: view.cx + r[0] * view.S, y: view.cy - r[1] * view.S, z: r[2], r }; };
    return {
      P,
      // Rotationsellipsoid: Mittelpunkt c (Chemie), Achse dir (Chemie), Halbachse a entlang dir, b quer dazu
      lobe(c, dir, a, b, pal, op = 0.9, extra = "") {
        const pc = P(W3(c));
        const ud = rot(W3(norm(dir)), view.ay, view.ax);
        const f = Math.min(1, Math.hypot(ud[0], ud[1]));
        const ra = Math.sqrt((a * f) ** 2 + b * b * (1 - f * f)) * view.S, rb = b * view.S;
        const ang = (Math.atan2(-ud[1], ud[0]) * 180) / Math.PI;
        items.push({ z: pc.z, s: `<ellipse cx="${pc.x.toFixed(1)}" cy="${pc.y.toFixed(1)}" rx="${ra.toFixed(1)}" ry="${rb.toFixed(1)}" transform="rotate(${ang.toFixed(1)} ${pc.x.toFixed(1)} ${pc.y.toFixed(1)})" fill="url(#${view.u}-g-${pal})" opacity="${op}" ${extra}/>` });
      },
      sphere(c, r, pal, op = 1, label = "", lc = "#1b2540", dz = 0) {
        const p = P(W3(c));
        const rr = r * view.S * (1 + p.z * 0.06);
        items.push({ z: p.z + dz, s: `<circle cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="${rr.toFixed(1)}" fill="url(#${view.u}-g-${pal})" opacity="${op}"/>` });
        if (label) items.push({ z: p.z + dz + 0.9, s: `<text x="${p.x.toFixed(1)}" y="${(p.y + 4.5).toFixed(1)}" font-size="${Math.max(10, Math.min(15, rr * 0.8)).toFixed(0)}" font-weight="800" fill="${lc}" text-anchor="middle">${label}</text>` });
      },
      line(a, b, col, w, op = 1, dash = "") {
        const pa = P(W3(a)), pb = P(W3(b));
        items.push({ z: (pa.z + pb.z) / 2, s: `<line x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op}" ${dash ? `stroke-dasharray="${dash}"` : ""}/>` });
      },
      bond(a, b, w = 7) {
        const pa = P(W3(a)), pb = P(W3(b));
        const l = `x1="${pa.x.toFixed(1)}" y1="${pa.y.toFixed(1)}" x2="${pb.x.toFixed(1)}" y2="${pb.y.toFixed(1)}"`;
        items.push({ z: Math.min(pa.z, pb.z) - 0.02, s: `<line ${l} stroke="#5c6370" stroke-width="${w}" stroke-linecap="round"/><line ${l} stroke="#ced4da" stroke-width="${(w * 0.35).toFixed(1)}" stroke-linecap="round" opacity="0.8"/>` });
      },
      poly(pts, fill, op, stroke = "none") {
        const pp = pts.map((p) => P(W3(p)));
        const z = pp.reduce((s, p) => s + p.z, 0) / pp.length;
        items.push({ z, s: `<polygon points="${pp.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ")}" fill="${fill}" opacity="${op}" stroke="${stroke}" stroke-width="1"/>` });
      },
      raw(z, s) { items.push({ z, s }); },
      text(c, t, opts = "") {
        const p = P(W3(c));
        items.push({ z: 99, s: `<text x="${p.x.toFixed(1)}" y="${p.y.toFixed(1)}" ${opts}>${t}</text>` });
      },
      render() { return items.sort((a, b) => a.z - b.z).map((i) => i.s).join(""); }
    };
  }
  function pill(x, y, t, bg = "#1b2540", fg = "#fff", fs = 12) {
    const w = t.replace(/<[^>]+>/g, "").length * fs * 0.6 + 18;
    return `<rect x="${(x - w / 2).toFixed(1)}" y="${y - fs - 2}" width="${w.toFixed(1)}" height="${fs + 11}" rx="${(fs + 11) / 2}" fill="${bg}"/><text x="${x}" y="${y + 1}" font-size="${fs}" font-weight="700" fill="${fg}" text-anchor="middle">${t}</text>`;
  }

  // ---------------- Animation: Atomorbitale in 3D ----------------
  const S2 = Math.SQRT1_2;
  const ORBS = {
    "1s": { n: 1, l: 0, name: "1s", info: "Kugelsymmetrisch, keine Knotenfläche. Die Aufenthaltswahrscheinlichkeit ist in allen Richtungen gleich.", s: [[0.55, "s"]] },
    "2s": { n: 2, l: 0, name: "2s", info: "Ebenfalls kugelförmig, aber größer als 1s und mit einer kugelförmigen (radialen) Knotenfläche im Inneren. Innen und außen hat die Wellenfunktion verschiedenes Vorzeichen.", s: [[0.92, "plus", 0.45], [0.38, "minus", 0.95]] },
    "2px": { n: 2, l: 1, name: "2pₓ", info: "Hantelform entlang der x-Achse. Die yz-Ebene ist Knotenebene: dort ist die Aufenthaltswahrscheinlichkeit null. Die beiden Hälften haben verschiedenes Vorzeichen (Farbe).", lobes: [[[1, 0, 0], "plus"], [[-1, 0, 0], "minus"]], planes: ["x"] },
    "2py": { n: 2, l: 1, name: "2p_y", info: "Hantelform entlang der y-Achse, Knotenebene ist die xz-Ebene.", lobes: [[[0, 1, 0], "plus"], [[0, -1, 0], "minus"]], planes: ["y"] },
    "2pz": { n: 2, l: 1, name: "2p_z", info: "Hantelform entlang der z-Achse, Knotenebene ist die xy-Ebene. Die drei p-Orbitale stehen senkrecht aufeinander und haben die gleiche Energie (entartet).", lobes: [[[0, 0, 1], "plus"], [[0, 0, -1], "minus"]], planes: ["z"] },
    "2p": { n: 2, l: 1, name: "2p (alle drei)", info: "pₓ, p_y und p_z zusammen: drei Hanteln entlang der drei Achsen, energetisch gleichwertig. Zusammen besetzt (p⁶) ergibt sich wieder eine kugelsymmetrische Elektronendichte.", lobes: [[[1, 0, 0], "px"], [[-1, 0, 0], "px"], [[0, 1, 0], "py"], [[0, -1, 0], "py"], [[0, 0, 1], "pz"], [[0, 0, -1], "pz"]] },
    "3dxy": { n: 3, l: 2, name: "3d_xy", info: "Vier Keulen in der xy-Ebene, zwischen den Achsen. Knotenebenen: xz- und yz-Ebene.", lobes: [[[S2, S2, 0], "plus"], [[-S2, -S2, 0], "plus"], [[S2, -S2, 0], "minus"], [[-S2, S2, 0], "minus"]], planes: ["x", "y"], d: true },
    "3dxz": { n: 3, l: 2, name: "3d_xz", info: "Vier Keulen in der xz-Ebene, zwischen den Achsen. Knotenebenen: xy- und yz-Ebene.", lobes: [[[S2, 0, S2], "plus"], [[-S2, 0, -S2], "plus"], [[S2, 0, -S2], "minus"], [[-S2, 0, S2], "minus"]], planes: ["x", "z"], d: true },
    "3dyz": { n: 3, l: 2, name: "3d_yz", info: "Vier Keulen in der yz-Ebene, zwischen den Achsen. Knotenebenen: xy- und xz-Ebene.", lobes: [[[0, S2, S2], "plus"], [[0, -S2, -S2], "plus"], [[0, S2, -S2], "minus"], [[0, -S2, S2], "minus"]], planes: ["y", "z"], d: true },
    "3dx2y2": { n: 3, l: 2, name: "3d_x²−y²", info: "Vier Keulen auf der x- und y-Achse. Die Knotenebenen liegen diagonal (x = y und x = −y). Im oktaedrischen Komplex zeigt es direkt auf die Liganden (e_g-Satz).", lobes: [[[1, 0, 0], "plus"], [[-1, 0, 0], "plus"], [[0, 1, 0], "minus"], [[0, -1, 0], "minus"]], planes: ["d1", "d2"], d: true },
    "3dz2": { n: 3, l: 2, name: "3d_z²", info: "Zwei Keulen entlang z und ein Ring (Torus) in der xy-Ebene mit umgekehrtem Vorzeichen. Statt Knotenebenen hat es zwei kegelförmige Knotenflächen. Auch dieses Orbital gehört im Oktaeder zum e_g-Satz.", lobes: [[[0, 0, 1], "plus"], [[0, 0, -1], "plus"]], torus: true, d: true }
  };
  const PLANES = {
    x: [[0, -1.25, -1.25], [0, 1.25, -1.25], [0, 1.25, 1.25], [0, -1.25, 1.25]],
    y: [[-1.25, 0, -1.25], [1.25, 0, -1.25], [1.25, 0, 1.25], [-1.25, 0, 1.25]],
    z: [[-1.25, -1.25, 0], [1.25, -1.25, 0], [1.25, 1.25, 0], [-1.25, 1.25, 0]],
    d1: [[-0.9, -0.9, -1.2], [0.9, 0.9, -1.2], [0.9, 0.9, 1.2], [-0.9, -0.9, 1.2]],
    d2: [[-0.9, 0.9, -1.2], [0.9, -0.9, -1.2], [0.9, -0.9, 1.2], [-0.9, 0.9, 1.2]]
  };
  const sub = (t) => t.replace(/_([a-z²−]+)/g, '<tspan font-size="75%" dy="4">$1</tspan>');
  const subH = (t) => t.replace(/_([a-z²−]+)/g, "<sub>$1</sub>");

  A.orbitals = function (box) {
    const st = { ay: 0.55, ax: 0.32, auto: !prefersReduced, id: "2pz", grow: 1, planes: true, axes: true };
    const u = uidOf("orb");
    const keys = Object.keys(ORBS);
    box.innerHTML = `
      <div class="toggle orb-pick" style="flex-wrap:wrap">${keys.map((k) => `<button type="button" data-o="${k}" class="${k === st.id ? "on" : ""}">${subH(ORBS[k].name.replace(" (alle drei)", " alle"))}</button>`).join("")}</div>
      <div class="anim-stage chem-stage"><svg viewBox="0 0 600 380" id="${u}-svg"><defs>${defs(u)}</defs><g id="${u}-g"></g></svg></div>
      <div class="anim-controls" style="margin-top:10px">
        <label class="check-inline"><input type="checkbox" id="${u}-pl" checked> Knotenebenen</label>
        <label class="check-inline"><input type="checkbox" id="${u}-ax" checked> Achsen</label>
        <button class="btn secondary" id="${u}-spin">⟳ Drehen an/aus</button>
      </div>
      <p class="muted small">Ziehen zum Drehen. Blau und Orange stehen für das Vorzeichen der Wellenfunktion, nicht für Ladung.</p>
      <div class="stat-row">
        <div class="stat"><span>Hauptquantenzahl n</span><b id="${u}-n"></b></div>
        <div class="stat"><span>Nebenquantenzahl l</span><b id="${u}-l"></b></div>
        <div class="stat"><span>Knotenebenen (l)</span><b id="${u}-ang"></b></div>
        <div class="stat"><span>radiale Knoten (n − l − 1)</span><b id="${u}-rad"></b></div>
      </div>
      <div class="anim-info"><div class="muted" id="${u}-info"></div></div>`;
    const $ = (s) => box.querySelector(`#${u}-${s}`);
    const svg = $("svg"), g = $("g");
    function draw() {
      const o = ORBS[st.id], k = ease(st.grow);
      const view = { cx: 300, cy: 196, S: 128, ay: st.ay, ax: st.ax, u };
      const sc = scene(view);
      let s = `<rect width="600" height="380" rx="12" fill="url(#${u}-bg)"/><ellipse cx="300" cy="352" rx="190" ry="16" fill="url(#${u}-floor)"/>`;
      if (st.axes) {
        [["x", [1, 0, 0]], ["y", [0, 1, 0]], ["z", [0, 0, 1]]].forEach(([n, v]) => {
          sc.line([-v[0] * 1.45, -v[1] * 1.45, -v[2] * 1.45], [0, 0, 0], "#9aa1c4", 1.4, 0.7, "4 4");
          sc.line([0, 0, 0], [v[0] * 1.45, v[1] * 1.45, v[2] * 1.45], "#6b74a8", 1.6, 0.9);
          sc.text([v[0] * 1.58, v[1] * 1.58, v[2] * 1.58], n, `font-size="15" font-weight="800" fill="#5c6390" text-anchor="middle" dy="5" font-style="italic"`);
        });
      }
      if (st.planes && o.planes) o.planes.forEach((p) => sc.poly(PLANES[p], "#748ffc", 0.13 * k, "#748ffc"));
      if (o.s) o.s.forEach(([r, pal, op]) => sc.sphere([0, 0, 0], r * k, pal, op == null ? 0.92 : op, "", "", pal === "minus" ? 0.5 : 0));
      if (o.s && o.n === 2 && st.planes) sc.raw(0.6, `<circle cx="300" cy="196" r="${(0.38 * 128 * k).toFixed(1)}" fill="none" stroke="#5c6390" stroke-width="1.4" stroke-dasharray="4 3"/>`);
      const big = o.d ? [0.48, 0.24] : [0.55, 0.3];
      (o.lobes || []).forEach(([v, pal]) => sc.lobe(v.map((x) => x * big[0] * k), v, big[0] * k, big[1] * k, pal, 0.9));
      if (o.torus) {
        const R = 0.4 * k, N = 36;
        for (let i = 0; i < N; i++) {
          const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
          const p0 = sc.P(W3([R * Math.cos(a0), R * Math.sin(a0), 0])), p1 = sc.P(W3([R * Math.cos(a1), R * Math.sin(a1), 0]));
          const sh = 0.55 + 0.45 * Math.cos(a0 - 2.2);
          sc.raw((p0.z + p1.z) / 2, `<line x1="${p0.x.toFixed(1)}" y1="${p0.y.toFixed(1)}" x2="${p1.x.toFixed(1)}" y2="${p1.y.toFixed(1)}" stroke="${sh > 0.75 ? "#ffa94d" : sh > 0.45 ? "#f76707" : "#d9480f"}" stroke-width="${(0.17 * 128 * k).toFixed(1)}" stroke-linecap="round" opacity="0.95"/>`);
        }
      }
      sc.sphere([0, 0, 0], 0.05, "C", 1, "", "", 0.2);
      s += sc.render();
      s += pill(76, 34, sub(o.name), "#1b2540", "#fff", 15);
      g.innerHTML = s;
    }
    function info() {
      const o = ORBS[st.id];
      $("n").textContent = o.n; $("l").textContent = `${o.l} (${"spd"[o.l]})`;
      $("ang").textContent = st.id === "3dz2" ? "2 (Kegel)" : o.l; $("rad").textContent = o.n - o.l - 1;
      $("info").innerHTML = subH(esc(o.info));
    }
    const spinLoop = loop((dt) => {
      if (st.grow < 1) st.grow = Math.min(1, st.grow + dt / 450);
      if (st.auto) st.ay += dt * 0.00045;
      draw();
    });
    box.querySelectorAll("[data-o]").forEach((b) => b.addEventListener("click", () => {
      st.id = b.dataset.o; st.grow = prefersReduced ? 1 : 0;
      box.querySelectorAll("[data-o]").forEach((x) => x.classList.toggle("on", x === b));
      info(); draw(); spinLoop.play();
    }));
    $("pl").addEventListener("change", (e) => { st.planes = e.target.checked; draw(); });
    $("ax").addEventListener("change", (e) => { st.axes = e.target.checked; draw(); });
    $("spin").addEventListener("click", () => { st.auto = !st.auto; spinLoop.play(); });
    orbitDrag(svg, st, draw);
    info(); draw();
    if (!prefersReduced) spinLoop.play();
    return () => spinLoop.pause();
  };

  // ---------------- Animation: Hybridisierung Schritt für Schritt ----------------
  const T4 = [[0, 0, 1], [0.943, 0, -0.333], [-0.471, 0.816, -0.333], [-0.471, -0.816, -0.333]];
  const TR = [[1, 0, 0], [-0.5, 0.866, 0], [-0.5, -0.866, 0]];
  const LIN = [[1, 0, 0], [-1, 0, 0]];
  const TBP = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-0.5, 0.866, 0], [-0.5, -0.866, 0]];
  const OCT = [[0, 0, 1], [0, 0, -1], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0]];
  // ground/promo: Elektronen in [s, p1, p2, p3, d1..d5]; k = Zahl der Hybridorbitale
  const HYB = {
    CH4: { label: "CH₄", center: "C", n: 2, type: "sp³", k: 4, ground: [2, 1, 1, 0], promo: [1, 1, 1, 1], dirs: T4, lig: ["H", "H", "H", "H"], angle: "109,5°", geo: "tetraedrisch",
      txt: ["Kohlenstoff im Grundzustand: 2s² 2p². Nur zwei ungepaarte Elektronen, C bildet aber vier gleichwertige Bindungen.", "Ein 2s-Elektron wird in das leere 2p-Orbital angehoben (Promotion). Das kostet Energie, die durch zwei zusätzliche Bindungen mehr als zurückgewonnen wird.", "Das 2s- und die drei 2p-Orbitale mischen zu vier gleichwertigen sp³-Hybridorbitalen (25 % s, 75 % p). Sie zeigen in die Ecken eines Tetraeders.", "Jedes sp³-Orbital überlappt mit dem 1s-Orbital eines H-Atoms: vier σ-Bindungen, Winkel 109,5°."] },
    NH3: { label: "NH₃", center: "N", n: 2, type: "sp³", k: 4, ground: [2, 1, 1, 1], promo: null, dirs: T4, lig: [null, "H", "H", "H"], angle: "≈ 107°", geo: "trigonal-pyramidal",
      txt: ["Stickstoff: 2s² 2p³, schon drei ungepaarte Elektronen.", "Eine Promotion ist nicht nötig, es gibt kein leeres Orbital, in das ein Elektron wechseln könnte.", "2s und 2p mischen zu vier sp³-Orbitalen. Eines ist mit dem freien Elektronenpaar doppelt besetzt.", "Drei σ-Bindungen zu H. Das freie Paar braucht mehr Platz und drückt den H–N–H-Winkel auf etwa 107°. Es macht NH₃ zur Base (Lewis und Brønsted)."] },
    H2O: { label: "H₂O", center: "O", n: 2, type: "sp³", k: 4, ground: [2, 2, 1, 1], promo: null, dirs: T4, lig: [null, null, "H", "H"], angle: "104,5°", geo: "gewinkelt",
      txt: ["Sauerstoff: 2s² 2p⁴, zwei ungepaarte Elektronen.", "Keine Promotion nötig.", "Vier sp³-Orbitale, zwei davon mit freien Elektronenpaaren besetzt.", "Zwei σ-Bindungen zu H. Zwei freie Paare drücken den Winkel auf 104,5°. Das Hybridmodell ist bei H₂O eine Vereinfachung, beschreibt die Geometrie aber gut."] },
    BF3: { label: "BF₃", center: "B", n: 2, type: "sp²", k: 3, ground: [2, 1, 0, 0], promo: [1, 1, 1, 0], dirs: TR, lig: ["F", "F", "F"], angle: "120°", geo: "trigonal-planar", rest: [[0, 0, 1]],
      txt: ["Bor: 2s² 2p¹, nur ein ungepaartes Elektron.", "Ein 2s-Elektron wird in ein 2p-Orbital angehoben: jetzt drei ungepaarte Elektronen.", "2s und zwei 2p-Orbitale bilden drei sp²-Orbitale in einer Ebene (120°). Ein p-Orbital bleibt übrig und ist leer.", "Drei σ-Bindungen zu F. Das leere p-Orbital senkrecht zur Ebene macht BF₃ zur Lewis-Säure (Elektronenpaar-Akzeptor)."] },
    C2H4: { label: "C in Ethen", center: "C", n: 2, type: "sp²", k: 3, ground: [2, 1, 1, 0], promo: [1, 1, 1, 1], dirs: TR, lig: ["C", "H", "H"], angle: "120°", geo: "trigonal-planar", rest: [[0, 0, 1]],
      txt: ["Kohlenstoff: 2s² 2p².", "Promotion wie beim Methan: 2s¹ 2p³.", "Nur drei Orbitale mischen (2s + 2 × 2p) zu sp²-Orbitalen in einer Ebene. Ein p-Orbital mit einem Elektron bleibt senkrecht dazu übrig.", "Drei σ-Bindungen (zum zweiten C und zu zwei H). Das übrige p-Orbital überlappt seitlich mit dem des Nachbar-C: die π-Bindung. C=C ist also σ + π."] },
    C2H2: { label: "C in Ethin", center: "C", n: 2, type: "sp", k: 2, ground: [2, 1, 1, 0], promo: [1, 1, 1, 1], dirs: LIN, lig: ["C", "H"], angle: "180°", geo: "linear", rest: [[0, 1, 0], [0, 0, 1]],
      txt: ["Kohlenstoff: 2s² 2p².", "Promotion: 2s¹ 2p³.", "2s und ein 2p mischen zu zwei sp-Orbitalen (180°). Zwei p-Orbitale mit je einem Elektron bleiben übrig, senkrecht zueinander.", "Zwei σ-Bindungen (zu C und H) und zwei π-Bindungen aus den übrigen p-Orbitalen: C≡C = 1 σ + 2 π."] },
    BeCl2: { label: "BeCl₂ (Gas)", center: "Be", n: 2, type: "sp", k: 2, ground: [2, 0, 0, 0], promo: [1, 1, 0, 0], dirs: LIN, lig: ["Cl", "Cl"], angle: "180°", geo: "linear", rest: [[0, 1, 0], [0, 0, 1]],
      txt: ["Beryllium: 2s², kein ungepaartes Elektron.", "Ein 2s-Elektron wird in ein 2p-Orbital angehoben.", "2s und ein 2p ergeben zwei sp-Orbitale (180°). Zwei p-Orbitale bleiben leer.", "Zwei σ-Bindungen zu Cl, lineares Molekül. Mit nur vier Valenzelektronen ist Be elektronenarm; im Feststoff bildet BeCl₂ deshalb Ketten mit Cl-Brücken."] },
    PCl5: { label: "PCl₅", center: "P", n: 3, type: "sp³d", k: 5, ground: [2, 1, 1, 1, 0], promo: [1, 1, 1, 1, 1], dirs: TBP, lig: ["Cl", "Cl", "Cl", "Cl", "Cl"], angle: "90° / 120°", geo: "trigonal-bipyramidal",
      txt: ["Phosphor: 3s² 3p³, drei ungepaarte Elektronen (reicht für PCl₃).", "Für fünf Bindungen wird ein 3s-Elektron in ein 3d-Orbital angehoben.", "Klassisches Modell: 3s + 3 × 3p + 3d ergeben fünf sp³d-Orbitale (trigonale Bipyramide).", "Fünf σ-Bindungen zu Cl. Hinweis: Genauere Rechnungen zeigen, dass die 3d-Orbitale kaum beteiligt sind. Das Modell beschreibt aber die Geometrie richtig."] },
    SF6: { label: "SF₆", center: "S", n: 3, type: "sp³d²", k: 6, ground: [2, 2, 1, 1, 0, 0], promo: [1, 1, 1, 1, 1, 1], dirs: OCT, lig: ["F", "F", "F", "F", "F", "F"], angle: "90°", geo: "oktaedrisch",
      txt: ["Schwefel: 3s² 3p⁴, zwei ungepaarte Elektronen (wie in H₂S).", "Für sechs Bindungen werden ein 3s- und ein 3p-Elektron in 3d-Orbitale angehoben.", "Klassisches Modell: 3s + 3 × 3p + 2 × 3d ergeben sechs sp³d²-Orbitale (Oktaeder).", "Sechs σ-Bindungen zu F, alle Winkel 90°. Wie bei PCl₅ gilt: die d-Beteiligung ist ein Modell, die Oktaedergeometrie stimmt."] }
  };
  const STEP_TITLES = ["Grundzustand", "Anregung (Promotion)", "Hybridisierung", "Bindungen"];

  A.hybridization = function (box) {
    const st = { id: "CH4", step: 0, t: 1, from: 0, ay: 0.5, ax: 0.3, auto: !prefersReduced, clock: 0 };
    const u = uidOf("hy");
    box.innerHTML = `
      <div class="anim-controls" style="margin-bottom:10px">
        <label>Molekül <select id="${u}-sel">${Object.entries(HYB).map(([k, h]) => `<option value="${k}">${h.label} · ${h.type}</option>`).join("")}</select></label>
      </div>
      <div class="anim-stage chem-stage"><svg viewBox="0 0 760 380" id="${u}-svg"><defs>${defs(u)}</defs><g id="${u}-g"></g></svg></div>
      <div class="anim-controls" style="margin-top:10px">
        <button class="btn secondary" id="${u}-prev">← Zurück</button>
        <button class="btn" id="${u}-next">Weiter →</button>
        <button class="btn secondary" id="${u}-spin">⟳ Drehen an/aus</button>
      </div>
      <div class="anim-info"><div class="step-dots">${STEP_TITLES.map((_, k) => `<span data-k="${k}"></span>`).join("")}</div><div class="step" id="${u}-title"></div><div class="muted" id="${u}-txt"></div></div>
      <div class="stat-row">
        <div class="stat"><span>Hybridisierung</span><b id="${u}-type"></b></div>
        <div class="stat"><span>Geometrie</span><b id="${u}-geo"></b></div>
        <div class="stat"><span>Winkel</span><b id="${u}-ang"></b></div>
        <div class="stat"><span>s-Anteil</span><b id="${u}-sx"></b></div>
      </div>`;
    const $ = (s) => box.querySelector(`#${u}-${s}`);
    const svg = $("svg"), g = $("g");

    // Kästchen-Layout pro Schritt
    const BW = 28, BH = 26, BG = 3;
    function layoutFor(h, step) {
      const n = h.n, nb = 1 + 3 + (h.n === 3 ? 5 : 0);
      const yS = n === 2 ? 318 : 324, yP = n === 2 ? 198 : 236, yD = 138;
      const xs = 66, xp = [128, 159, 190], xd = [226, 257, 288, 319, 350];
      const ground = h.ground.concat(Array(nb).fill(0)).slice(0, nb);
      const promo = (h.promo || h.ground).concat(Array(nb).fill(0)).slice(0, nb);
      const e = step === 0 ? ground : promo;
      const yH = (yS + Math.min(3, h.k - 1) * yP + Math.max(0, h.k - 4) * yD) / h.k;
      const boxes = [];
      for (let i = 0; i < nb; i++) {
        const kind = i === 0 ? "s" : i < 4 ? "p" : "d";
        let x = i === 0 ? xs : i < 4 ? xp[i - 1] : xd[i - 4], y = kind === "s" ? yS : kind === "p" ? yP : yD, col = kind, hyb = false;
        if (step >= 2 && i < h.k) { hyb = true; x = 52 + i * (BW + BG) + (h.k <= 2 ? 10 : 0); y = yH; col = "h"; }
        boxes.push({ x, y, e: e[i], col, hyb, lig: step >= 3 && i < h.k && h.lig[i] ? 1 : 0, lp: step >= 3 && i < h.k && !h.lig[i] });
      }
      return { boxes, yS, yP, yD, yH, n };
    }
    const BOXCOL = { s: ["#e7f5ff", "#74c0fc"], p: ["#ebfbee", "#69db7c"], d: ["#f3f0ff", "#b197fc"], h: ["#e6fcf5", "#20c997"] };

    function drawDiagram(h) {
      const t = ease(st.t);
      const A0 = layoutFor(h, st.from), A1 = layoutFor(h, st.step);
      let s = `<rect x="10" y="10" width="380" height="360" rx="12" fill="#ffffff" opacity="0.6"/>`;
      s += `<path d="M24 352 V40" stroke="#9aa1c4" stroke-width="1.6"/><path d="M19 48 L24 36 L29 48 Z" fill="#9aa1c4"/><text transform="translate(38 350) rotate(-90)" font-size="10" letter-spacing="1" font-weight="700" fill="#9aa1c4">ENERGIE</text>`;
      s += `<text x="200" y="34" font-size="14" font-weight="800" fill="#1b2540" text-anchor="middle">Valenzorbitale von ${h.center}</text>`;
      // Beschriftungen
      const lab = (x, y, txt, op) => `<text x="${x}" y="${y}" font-size="12" font-weight="700" fill="#5c6390" opacity="${op.toFixed(2)}">${txt}</text>`;
      const opOrigS = (L) => (L.boxes[0].hyb ? 0 : 1);
      const n = h.n;
      const oS = lerp(opOrigS(A0), opOrigS(A1), t);
      s += lab(28 + 22, A1.yS + 18, `${n}s`, oS);
      const pLeft = (L) => (L.boxes.slice(1, 4).some((b) => !b.hyb) ? 1 : 0);
      s += lab(212 + 8, A1.yP + 18, `${n}p`, lerp(pLeft(A0), pLeft(A1), t));
      if (h.n === 3) s += lab(383, A1.yD + 18, "3d", 1);
      const hybOp = lerp(st.from >= 2 ? 1 : 0, st.step >= 2 ? 1 : 0, t);
      if (hybOp > 0.01) s += `<text x="${52 + h.k * (BW + BG) + (h.k <= 2 ? 10 : 0) + 8}" y="${A1.yH + 18}" font-size="13" font-weight="800" fill="#0ca678" opacity="${hybOp.toFixed(2)}">${h.type}</text>`;
      // Kästchen
      const moving = [];
      A1.boxes.forEach((b1, i) => {
        const b0 = A0.boxes[i];
        const x = lerp(b0.x, b1.x, t), y = lerp(b0.y, b1.y, t);
        const c = BOXCOL[t < 0.5 ? b0.col : b1.col];
        s += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${BW}" height="${BH}" rx="6" fill="${c[0]}" stroke="${c[1]}" stroke-width="1.6"/>`;
        const keep = Math.min(b0.e, b1.e);
        const cx = x + BW / 2, cy = y + BH / 2;
        if (b1.lig && (b0.lig || st.t >= 1)) s += spin(cx - 5, cy, true, "#1b2540") + spin(cx + 5, cy, false, "#e8590c");
        else if (b1.lig) s += spin(cx - 5, cy, true, "#1b2540") + `<g opacity="${t.toFixed(2)}" transform="translate(0 ${((1 - t) * -26).toFixed(1)})">${spin(cx + 5, cy, false, "#e8590c")}</g>`;
        else if (b0.lig && st.t < 1) s += spin(cx, cy, true, "#1b2540") + `<g opacity="${(1 - t).toFixed(2)}" transform="translate(0 ${(t * -26).toFixed(1)})">${spin(cx + 5, cy, false, "#e8590c")}</g>`;
        else if (st.t >= 1) s += inBox(cx, cy, b1.e);
        else s += keep === 1 && b1.e === 2 ? spin(cx - 5, cy, true, "#1b2540") : inBox(cx, cy, keep);
        if (b1.lp && st.step >= 3) s += `<text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" font-size="9.5" font-weight="700" fill="#e67700" text-anchor="middle" opacity="${(st.from >= 3 ? 1 : t).toFixed(2)}">frei</text>`;
        if (b1.lig && st.step >= 3) s += `<text x="${cx.toFixed(1)}" y="${(y - 6).toFixed(1)}" font-size="9.5" font-weight="700" fill="#0ca678" text-anchor="middle" opacity="${(st.from >= 3 ? 1 : t).toFixed(2)}">σ</text>`;
        if (b0.e > b1.e) for (let j = 0; j < b0.e - b1.e; j++) moving.push({ from: [b0.x + BW / 2, b0.y + BH / 2] });
        if (b1.e > b0.e) for (let j = 0; j < b1.e - b0.e; j++) moving.push({ to: [x + BW / 2 + (b1.e === 2 ? 5 : 0), y + BH / 2], idx: i });
      });
      // Restliche π-Elektronen/leere p kennzeichnen
      if (st.step >= 3 && h.rest) {
        A1.boxes.slice(h.k, 4).forEach((b) => {
          s += `<text x="${(b.x + BW / 2).toFixed(1)}" y="${(b.y - 6).toFixed(1)}" font-size="9.5" font-weight="700" fill="${b.e ? "#7048e8" : "#868e96"}" text-anchor="middle" opacity="${(st.from >= 3 ? 1 : t).toFixed(2)}">${b.e ? "π" : "leer"}</text>`;
        });
      }
      // springende Elektronen (Promotion)
      const src = moving.filter((m) => m.from), dst = moving.filter((m) => m.to);
      src.forEach((m, j) => {
        const d = dst[j];
        if (!d) return;
        if (st.t >= 1) return;
        const x = lerp(m.from[0] + 5, d.to[0], t), y = lerp(m.from[1], d.to[1], t) - Math.sin(t * Math.PI) * 40;
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="13" fill="#ffd43b" opacity="0.35" filter="url(#${u}-soft)"/>` + spin(x, y, true, "#e67700");
      });
      // Legende
      if (st.step >= 3) s += `<g opacity="${(st.from >= 3 ? 1 : t).toFixed(2)}">${spin(60, 352, true, "#1b2540")}<text x="70" y="356" font-size="10.5" fill="#495057">von ${h.center}</text>${spin(130, 352, false, "#e8590c")}<text x="140" y="356" font-size="10.5" fill="#495057">vom Bindungspartner</text></g>`;
      return s;
    }

    function draw3D(h) {
      const t = ease(st.t);
      const view = { cx: 578, cy: 196, S: 92, ay: st.ay, ax: st.ax, u };
      const sc = scene(view);
      let s = `<ellipse cx="578" cy="352" rx="150" ry="14" fill="url(#${u}-floor)"/>`;
      const wOrig = lerp(st.from < 2 ? 1 : 0, st.step < 2 ? 1 : 0, t);
      const wHyb = 1 - wOrig;
      const bondOp = lerp(st.from >= 3 ? 1 : 0, st.step >= 3 ? 1 : 0, t);
      if (wOrig > 0.02) {
        sc.sphere([0, 0, 0], 0.42 * wOrig, "s", 0.55 * wOrig, "", "", -0.3);
        [[1, 0, 0, "px"], [0, 1, 0, "py"], [0, 0, 1, "pz"]].forEach(([x, y, z, pal]) => {
          const v = [x, y, z];
          sc.lobe(v.map((q) => q * 0.5 * wOrig), v, 0.5 * wOrig, 0.24 * wOrig, pal, 0.75 * wOrig);
          sc.lobe(v.map((q) => -q * 0.5 * wOrig), v.map((q) => -q), 0.5 * wOrig, 0.24 * wOrig, pal, 0.75 * wOrig);
        });
      }
      if (wHyb > 0.02) {
        h.dirs.forEach((d, i) => {
          const v = norm(d), lp = !h.lig[i];
          const L = 0.62 * wHyb;
          sc.lobe(v.map((q) => q * L * 0.78), v, L * 0.8, 0.29 * wHyb, lp ? "lp" : "hyb", 0.88 - 0.3 * bondOp * (lp ? 0 : 1));
          sc.lobe(v.map((q) => -q * 0.1 * wHyb), v.map((q) => -q), 0.12 * wHyb, 0.1 * wHyb, "hybm", 0.8);
          if (lp && bondOp > 0) {
            const p = sc.P(W3(v.map((q) => q * 0.72)));
            sc.raw(p.z + 0.2, `<g opacity="${bondOp.toFixed(2)}"><circle cx="${(p.x - 5).toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.8" fill="#5c3d00"/><circle cx="${(p.x + 5).toFixed(1)}" cy="${p.y.toFixed(1)}" r="2.8" fill="#5c3d00"/></g>`);
          }
          if (!lp && bondOp > 0.01) {
            const el = h.lig[i], r = el === "H" ? 0.2 : el === "C" ? 0.27 : 0.3;
            const pos = v.map((q) => q * (1.18 + (1 - bondOp) * 0.5));
            sc.bond([0, 0, 0], pos, 6);
            sc.sphere(pos, r, el, bondOp, el, el === "C" ? "#fff" : "#1b2540");
          }
        });
        (h.rest || []).forEach((d, j) => {
          const pal = j ? "pv2" : "pv", v = norm(d);
          sc.lobe(v.map((q) => q * 0.45 * wHyb), v, 0.45 * wHyb, 0.2 * wHyb, pal, 0.55);
          sc.lobe(v.map((q) => -q * 0.45 * wHyb), v.map((q) => -q), 0.45 * wHyb, 0.2 * wHyb, pal, 0.55);
        });
      }
      sc.sphere([0, 0, 0], 0.2, h.center === "C" ? "C" : h.center, 1, h.center, h.center === "C" ? "#fff" : "#1b2540");
      s += sc.render();
      const lbl = st.step < 2 ? `${h.n}s + ${h.n}p` : st.step === 2 ? `${h.k} × ${h.type}` : h.label;
      s += pill(578, 40, lbl, st.step >= 2 ? "#087f5b" : "#1b2540", "#fff", 13);
      if (st.step >= 3 && bondOp > 0.5) s += pill(686, 344, h.angle, "#ae3ec9", "#fff", 12);
      if (st.step >= 2 && h.rest && h.rest.length) s += `<text x="${h.rest.length > 1 ? 742 : 742}" y="70" font-size="10.5" font-weight="700" fill="#7048e8" text-anchor="end">violett: nicht hybridisiertes p</text>`;
      return s;
    }

    function draw() {
      const h = HYB[st.id];
      g.innerHTML = `<rect width="760" height="380" rx="12" fill="url(#${u}-bg)"/>` + drawDiagram(h) + `<line x1="400" y1="24" x2="400" y2="356" stroke="#dbe1f1" stroke-width="1.5"/>` + draw3D(h);
    }
    function info() {
      const h = HYB[st.id];
      $("title").textContent = `${st.step + 1}. ${STEP_TITLES[st.step]}`;
      $("txt").textContent = h.txt[st.step];
      $("type").textContent = h.type; $("geo").textContent = h.geo; $("ang").textContent = h.angle;
      $("sx").textContent = `${Math.round(100 / h.k)} %`;
      box.querySelectorAll(".step-dots span").forEach((d, k) => { d.classList.toggle("done", k < st.step); d.classList.toggle("now", k === st.step); });
      $("prev").disabled = st.step === 0; $("next").textContent = st.step === 3 ? "↺ Von vorn" : "Weiter →";
    }
    const anim = loop((dt) => {
      if (st.t < 1) st.t = Math.min(1, st.t + dt / 1100);
      if (st.auto) st.ay += dt * 0.0004;
      st.clock += dt;
      draw();
    });
    const go = (k) => { st.from = st.step; st.step = k; st.t = prefersReduced ? 1 : 0; info(); draw(); anim.play(); };
    $("next").addEventListener("click", () => go(st.step === 3 ? 0 : st.step + 1));
    $("prev").addEventListener("click", () => { if (st.step > 0) go(st.step - 1); });
    $("sel").addEventListener("change", (e) => { st.id = e.target.value; st.step = 0; st.from = 0; st.t = 1; info(); draw(); });
    $("spin").addEventListener("click", () => { st.auto = !st.auto; anim.play(); });
    orbitDrag(svg, st, draw);
    info(); draw();
    if (!prefersReduced) anim.play();
    return () => anim.pause();
  };

  // ---------------- Animation: σ- und π-Bindung (Ethan, Ethen, Ethin) ----------------
  const MOL = {
    ethan: { label: "Ethan", f: "H₃C–CH₃", cc: 1.4, hyb: "sp³", ang: "109,5°", bonds: "7 σ", dist: "154 pm", pi: 0 },
    ethen: { label: "Ethen", f: "H₂C=CH₂", cc: 1.22, hyb: "sp²", ang: "120°", bonds: "5 σ + 1 π", dist: "134 pm", pi: 1 },
    ethin: { label: "Ethin", f: "HC≡CH", cc: 1.09, hyb: "sp", ang: "180°", bonds: "3 σ + 2 π", dist: "120 pm", pi: 2 }
  };
  A.sigmaPi = function (box) {
    const st = { m: "ethen", tw: 0, ay: 0.6, ax: 0.42, auto: false, orb: true, clock: 0 };
    const u = uidOf("sp");
    box.innerHTML = `
      <div class="toggle">${Object.entries(MOL).map(([k, m]) => `<button type="button" data-m="${k}" class="${k === st.m ? "on" : ""}">${m.label}</button>`).join("")}</div>
      <div class="anim-stage chem-stage"><svg viewBox="0 0 640 360" id="${u}-svg"><defs>${defs(u)}</defs><g id="${u}-g"></g></svg></div>
      <div class="anim-controls" style="margin-top:10px">
        <label style="flex:1;min-width:240px">Drehung um die C–C-Achse <input type="range" id="${u}-tw" min="0" max="180" step="1" value="0" style="width:100%"></label>
        <b id="${u}-twv" style="min-width:48px">0°</b>
        <label class="check-inline"><input type="checkbox" id="${u}-orb" checked> Orbitale</label>
      </div>
      <p class="muted small">Ziehen zum Drehen der Ansicht. Der Schieberegler verdreht die rechte CH-Gruppe gegen die linke.</p>
      <div class="stat-row">
        <div class="stat"><span>Hybridisierung C</span><b id="${u}-hyb"></b></div>
        <div class="stat"><span>Bindungen</span><b id="${u}-b"></b></div>
        <div class="stat"><span>C–C-Abstand</span><b id="${u}-d"></b></div>
        <div class="stat"><span>p-Überlappung (π)</span><b id="${u}-ov"></b><span class="rate-bar"><span id="${u}-ovb"></span></span></div>
      </div>
      <div class="anim-info"><div class="muted" id="${u}-note"></div></div>`;
    const $ = (s) => box.querySelector(`#${u}-${s}`);
    const svg = $("svg"), g = $("g");
    const rx = (v, a) => [v[0], v[1] * Math.cos(a) - v[2] * Math.sin(a), v[1] * Math.sin(a) + v[2] * Math.cos(a)];
    function draw() {
      const m = MOL[st.m], tw = (st.tw * Math.PI) / 180;
      const view = { cx: 320, cy: 186, S: 118, ay: st.ay, ax: st.ax, u };
      const sc = scene(view);
      const h = m.cc / 2, C1 = [-h, 0, 0], C2 = [h, 0, 0];
      let s = `<rect width="640" height="360" rx="12" fill="url(#${u}-bg)"/><ellipse cx="320" cy="334" rx="220" ry="16" fill="url(#${u}-floor)"/>`;
      // H-Positionen
      let H1 = [], H2 = [];
      const ch = 0.92;
      if (st.m === "ethan") {
        [90, 210, 330].forEach((p) => { const a = (p * Math.PI) / 180; H1.push([-0.333, 0.943 * Math.cos(a), 0.943 * Math.sin(a)]); });
        [150, 270, 30].forEach((p) => { const a = (p * Math.PI) / 180; H2.push(rx([0.333, 0.943 * Math.cos(a), 0.943 * Math.sin(a)], tw)); });
      } else if (st.m === "ethen") {
        H1 = [[-0.5, 0.866, 0], [-0.5, -0.866, 0]];
        H2 = [rx([0.5, 0.866, 0], tw), rx([0.5, -0.866, 0], tw)];
      } else { H1 = [[-1, 0, 0]]; H2 = [[1, 0, 0]]; }
      const hp1 = H1.map((v) => add(C1, v, ch)), hp2 = H2.map((v) => add(C2, v, ch));
      // Bindungen und Atome
      sc.bond(C1, C2, 7);
      hp1.forEach((p) => sc.bond(C1, p, 6)); hp2.forEach((p) => sc.bond(C2, p, 6));
      sc.sphere(C1, 0.24, "C", 1, "C", "#fff"); sc.sphere(C2, 0.24, "C", 1, "C", "#fff");
      hp1.concat(hp2).forEach((p) => sc.sphere(p, 0.15, "H", 1, "H"));
      if (st.orb) {
        // σ-Bindung: Überlappung der Hybridorbitale entlang der Achse
        sc.lobe([0, 0, 0], [1, 0, 0], m.cc * 0.42, 0.16, "hyb", 0.55);
        const ov = Math.abs(Math.cos(tw));
        if (st.m === "ethen") {
          const p1 = [0, 0, 1], p2 = rx([0, 0, 1], tw);
          [[C1, p1], [C2, p2]].forEach(([c, v]) => {
            sc.lobe(add(c, v, 0.4), v, 0.4, 0.17, "pv", 0.5 + 0.2 * (1 - ov));
            sc.lobe(add(c, v, -0.4), v.map((q) => -q), 0.4, 0.17, "pv2", 0.5 + 0.2 * (1 - ov));
          });
          if (ov > 0.05) {
            const v = rx([0, 0, 1], tw / 2);
            sc.lobe(add([0, 0, 0], v, 0.42), [1, 0, 0], m.cc * 0.75, 0.2, "pv", 0.55 * ov * ov);
            sc.lobe(add([0, 0, 0], v, -0.42), [1, 0, 0], m.cc * 0.75, 0.2, "pv2", 0.55 * ov * ov);
          }
        }
        if (st.m === "ethin") {
          [[[0, 0, 1], "pv"], [[0, 1, 0], "pv2"]].forEach(([v, pal]) => {
            sc.lobe(v.map((q) => q * 0.4), [1, 0, 0], m.cc * 0.8, 0.19, pal, 0.5);
            sc.lobe(v.map((q) => -q * 0.4), [1, 0, 0], m.cc * 0.8, 0.19, pal, 0.5);
          });
        }
      }
      s += sc.render();
      s += pill(110, 36, `${m.label} · ${m.f}`, "#1b2540", "#fff", 14);
      if (st.orb) s += `<g font-size="11" font-weight="700"><circle cx="470" cy="28" r="6" fill="#12b886"/><text x="482" y="32" fill="#087f5b">σ-Bindung</text><circle cx="560" cy="28" r="6" fill="#9775fa"/><text x="572" y="32" fill="#5f3dc4">π / p</text></g>`;
      if (st.m === "ethan") {
        const ecl = Math.round(st.tw) % 120 === 60;
        s += pill(530, 340, Math.round(st.tw) % 120 === 0 ? "gestaffelt" : ecl ? "ekliptisch" : "frei drehbar", ecl ? "#e8590c" : "#0ca678", "#fff", 12);
      }
      if (st.m === "ethen") {
        const ov = Math.abs(Math.cos(tw));
        s += pill(530, 340, ov > 0.95 ? "π-Bindung intakt" : ov < 0.05 ? "π-Bindung gebrochen" : "π-Überlappung sinkt", ov > 0.95 ? "#5f3dc4" : ov < 0.05 ? "#e03131" : "#e8590c", "#fff", 12);
      }
      g.innerHTML = s;
      const ovv = st.m === "ethan" ? null : st.m === "ethin" ? 1 : Math.abs(Math.cos(tw));
      $("ov").textContent = ovv == null ? "–" : `${Math.round(ovv * 100)} %`;
      $("ovb").style.width = `${ovv == null ? 0 : ovv * 100}%`;
    }
    function info() {
      const m = MOL[st.m];
      $("hyb").textContent = m.hyb; $("b").textContent = m.bonds; $("d").textContent = m.dist;
      $("tw").disabled = st.m === "ethin";
      $("note").textContent = st.m === "ethan"
        ? "Die C–C-σ-Bindung ist rotationssymmetrisch: Drehen ändert die Überlappung nicht. Ethan ist frei drehbar, nur die ekliptische Form ist um etwa 12 kJ/mol ungünstiger (Abstoßung der H-Atome)."
        : st.m === "ethen"
          ? "Die π-Bindung entsteht durch seitliche Überlappung der p-Orbitale oberhalb und unterhalb der Molekülebene. Beim Verdrehen sinkt die Überlappung (∝ cos θ), bei 90° ist die π-Bindung gebrochen. Das kostet etwa 270 kJ/mol, deshalb gibt es bei C=C keine freie Drehbarkeit und cis-trans-Isomere sind stabil."
          : "Ethin hat zwei π-Bindungen in senkrecht zueinander stehenden Ebenen. Zusammen umgeben sie die C–C-Achse wie ein Zylinder. Das Molekül ist linear, eine Drehung ändert nichts.";
    }
    const anim = loop((dt) => { if (st.auto) st.ay += dt * 0.0004; draw(); });
    box.querySelectorAll("[data-m]").forEach((b) => b.addEventListener("click", () => {
      st.m = b.dataset.m; st.tw = 0; $("tw").value = 0; $("twv").textContent = "0°";
      box.querySelectorAll("[data-m]").forEach((x) => x.classList.toggle("on", x === b));
      info(); draw();
    }));
    $("tw").addEventListener("input", (e) => { st.tw = Number(e.target.value); $("twv").textContent = `${st.tw}°`; draw(); });
    $("orb").addEventListener("change", (e) => { st.orb = e.target.checked; draw(); });
    orbitDrag(svg, st, draw);
    info(); draw();
    return () => anim.pause();
  };
})();
