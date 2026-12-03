/* Schematische Tier- und Pflanzenzelle als SVG.
 * Wert eines Bildfelds: { "diagram": "tier" | "pflanze", "part": "<id>" }.
 * Das Teil mit der id "part" wird farbig markiert und pulsiert; alle anderen
 * bleiben neutral. Ohne "part" (Erkunden-Modus) ist nichts markiert.
 *
 * Teile-ids: membran, zellwand, kern, nucleolus, rer, ser, golgi, mito,
 * chloro, lyso, perox, ribo, zentriol, vakuole */
(function () {
  "use strict";

  // Hilfen, die SVG-Schnipsel bauen. Jedes Teil ist eine <g class="part" data-part="…">.
  const g = (part, inner, extra = "") => `<g class="part" data-part="${part}" ${extra}>${inner}</g>`;

  function arcPath(cx, cy, r, a0, a1) {
    const rad = (a) => (a * Math.PI) / 180;
    const x0 = cx + r * Math.cos(rad(a0)), y0 = cy + r * Math.sin(rad(a0));
    const x1 = cx + r * Math.cos(rad(a1)), y1 = cy + r * Math.sin(rad(a1));
    return `M${x0.toFixed(1)},${y0.toFixed(1)} A${r},${r} 0 0 1 ${x1.toFixed(1)},${y1.toFixed(1)}`;
  }

  function dotsOnArc(cx, cy, r, a0, a1, step) {
    let out = "";
    for (let a = a0; a <= a1; a += step) {
      const x = cx + r * Math.cos((a * Math.PI) / 180), y = cy + r * Math.sin((a * Math.PI) / 180);
      out += `<circle class="dot" cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="1.6"/>`;
    }
    return out;
  }

  // Raues ER: Zisternen als Bögen um den Kern, mit Ribosomen besetzt
  function rer(cx, cy, r0, a0, a1) {
    let out = "";
    for (let k = 0; k < 3; k++) {
      const r = r0 + k * 8;
      out += `<path class="tube" d="${arcPath(cx, cy, r, a0, a1)}"/>`;
      out += dotsOnArc(cx, cy, r + 3, a0 + 2, a1 - 2, 7) + dotsOnArc(cx, cy, r - 3, a0 + 5, a1 - 2, 8);
    }
    return out;
  }

  function ser(x, y, scale = 1, rot = 0) {
    const w = (dy) => `<path class="tube" d="M0,${dy} c10,-10 20,10 30,0 s20,10 30,0 s20,-10 30,0"/>`;
    return `<g transform="translate(${x},${y}) rotate(${rot}) scale(${scale})">${w(0)}${w(9)}${w(18)}</g>`;
  }

  function golgi(x, y, scale = 1) {
    let out = "";
    const widths = [56, 50, 44, 38];
    widths.forEach((w, k) => {
      const yy = k * 8;
      out += `<path class="fill" d="M${-w / 2},${yy} Q0,${yy - 10} ${w / 2},${yy} Q0,${yy - 4} ${-w / 2},${yy} Z"/>`;
    });
    out += `<circle class="fill" cx="${32}" cy="${-4}" r="4"/><circle class="fill" cx="${-33}" cy="${6}" r="3.5"/><circle class="fill" cx="${26}" cy="${24}" r="3.5"/>`;
    return `<g transform="translate(${x},${y}) scale(${scale})">${out}</g>`;
  }

  function mito(x, y, rot = 0, scale = 1) {
    return `<g transform="translate(${x},${y}) rotate(${rot}) scale(${scale})">
      <ellipse class="fill" rx="30" ry="15"/>
      <polyline class="line" points="-24,0 -18,-9 -12,9 -6,-9 0,9 6,-9 12,9 18,-9 24,0"/>
    </g>`;
  }

  function chloro(x, y, rot = 0) {
    let grana = "";
    for (const gx of [-14, 0, 14]) {
      for (let k = 0; k < 3; k++) grana += `<rect class="granum" x="${gx - 4}" y="${-6 + k * 4}" width="8" height="3" rx="1"/>`;
    }
    return `<g transform="translate(${x},${y}) rotate(${rot})">
      <ellipse class="fill green" rx="28" ry="14"/>
      <line class="line" x1="-18" y1="0" x2="18" y2="0"/>${grana}
    </g>`;
  }

  const lyso = (x, y, r = 9) => `<g transform="translate(${x},${y})"><circle class="fill" r="${r}"/>
    <circle class="dot" cx="-3" cy="-2" r="1.4"/><circle class="dot" cx="3" cy="1" r="1.4"/><circle class="dot" cx="-1" cy="4" r="1.4"/></g>`;

  const perox = (x, y, r = 8) => `<g transform="translate(${x},${y})"><circle class="fill" r="${r}"/>
    <rect class="dark" x="-3.5" y="-3.5" width="7" height="7" transform="rotate(45)"/></g>`;

  const ribos = (pts) => pts.map(([x, y]) => `<circle class="dot big" cx="${x}" cy="${y}" r="2.4"/>`).join("");

  function zentriol(x, y) {
    const cyl = (rot) => `<g transform="rotate(${rot})"><rect class="fill" x="-10" y="-4" width="20" height="8" rx="2"/>
      <line class="line" x1="-5" y1="-4" x2="-5" y2="4"/><line class="line" x1="0" y1="-4" x2="0" y2="4"/><line class="line" x1="5" y1="-4" x2="5" y2="4"/></g>`;
    return `<g transform="translate(${x},${y})">${cyl(0)}<g transform="translate(14,10)">${cyl(90)}</g></g>`;
  }

  function animal() {
    return [
      g("membran", `<ellipse class="cyto" cx="200" cy="150" rx="188" ry="136"/>`),
      g("kern", `<circle class="nucleus" cx="160" cy="150" r="50"/><circle class="nucleus inner" cx="160" cy="150" r="45"/>`),
      g("nucleolus", `<circle class="dark" cx="150" cy="142" r="14"/>`),
      g("rer", rer(160, 150, 60, -70, 35)),
      g("ser", ser(70, 222, 1, -8)),
      g("golgi", golgi(292, 168)),
      g("mito", mito(300, 78, -20)),
      g("mito", mito(80, 92, 25, 0.9)),
      g("mito", mito(225, 255, 5, 0.85)),
      g("lyso", lyso(335, 215)),
      g("lyso", lyso(118, 262, 7)),
      g("perox", perox(48, 160)),
      g("ribo", ribos([[238, 52], [247, 60], [255, 50], [244, 44]])),
      g("ribo", ribos([[350, 140], [358, 150], [347, 156]])),
      g("ribo", ribos([[175, 262], [184, 270], [168, 272]])),
      g("zentriol", zentriol(250, 205))
    ].join("");
  }

  function plant() {
    return [
      g("zellwand", `<rect class="wall" x="6" y="6" width="388" height="288" rx="16"/>`),
      g("membran", `<rect class="cyto" x="16" y="16" width="368" height="268" rx="10"/>`),
      g("vakuole", `<rect class="vacuole" x="120" y="72" width="190" height="150" rx="45"/>`),
      g("kern", `<circle class="nucleus" cx="68" cy="78" r="36"/><circle class="nucleus inner" cx="68" cy="78" r="32"/>`),
      g("nucleolus", `<circle class="dark" cx="62" cy="74" r="10"/>`),
      g("rer", rer(68, 78, 44, 10, 95)),
      g("ser", ser(30, 150, 0.7, 70)),
      g("golgi", golgi(245, 252, 0.8)),
      g("chloro", chloro(345, 62, 20)),
      g("chloro", chloro(208, 42, -5)),
      g("chloro", chloro(345, 238, -25)),
      g("chloro", chloro(72, 250, 10)),
      g("mito", mito(345, 150, 80, 0.7)),
      g("mito", mito(150, 255, 0, 0.7)),
      g("perox", perox(96, 172)),
      g("ribo", ribos([[330, 110], [338, 118], [325, 122]])),
      g("ribo", ribos([[300, 262], [309, 268], [296, 272]]))
    ].join("");
  }

  function render(value, scale = 1) {
    const v = value || {};
    const body = v.diagram === "pflanze" ? plant() : animal();
    const w = 400 * scale, h = 300 * scale;
    let svg = `<svg class="cell" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 400 300" width="${w.toFixed(0)}" height="${h.toFixed(0)}" role="img" aria-label="Schematische ${v.diagram === "pflanze" ? "Pflanzen" : "Tier"}zelle">${body}</svg>`;
    if (v.part) {
      // markiertes Teil per Klasse hervorheben
      svg = svg.replace(new RegExp(`class="part" data-part="${v.part}"`, "g"), `class="part hl" data-part="${v.part}"`);
    }
    return svg;
  }

  // Nach dem Einfügen: Ring um jedes markierte Teil, damit auch kleine Teile auffallen.
  function after(svg) {
    if (!svg) return;
    svg.querySelectorAll(".part.hl").forEach((part) => {
      const b = part.getBBox();
      if (b.width > 150) return; // große Teile (Membran, Vakuole …) sind auch ohne Ring gut zu sehen
      const r = Math.max(b.width, b.height) / 2 + 9;
      const ring = document.createElementNS("http://www.w3.org/2000/svg", "circle");
      ring.setAttribute("class", "ring");
      ring.setAttribute("cx", (b.x + b.width / 2).toFixed(1));
      ring.setAttribute("cy", (b.y + b.height / 2).toFixed(1));
      ring.setAttribute("r", r.toFixed(1));
      svg.appendChild(ring);
    });
  }

  // Für den Erkunden-Modus: unsichtbare Klickflächen über kleinen Teilen,
  // damit man z. B. den Golgi-Apparat nicht exakt auf einer Zisterne treffen muss.
  function addHitAreas(svg) {
    svg.querySelectorAll(".part").forEach((part) => {
      const b = part.getBBox();
      if (b.width > 150) return;
      const hit = document.createElementNS("http://www.w3.org/2000/svg", "rect");
      hit.setAttribute("class", "hit");
      hit.setAttribute("x", (b.x - 3).toFixed(1));
      hit.setAttribute("y", (b.y - 3).toFixed(1));
      hit.setAttribute("width", (b.width + 6).toFixed(1));
      hit.setAttribute("height", (b.height + 6).toFixed(1));
      part.appendChild(hit);
    });
  }

  // Ankerpunkte für nummerierte Markierungen (Beschriftungsaufgaben)
  const PINS = {
    tier: {
      membran: [200, 15], kern: [138, 180], nucleolus: [150, 142], rer: [224, 127], ser: [112, 226],
      golgi: [292, 168], mito: [300, 78], lyso: [335, 215], perox: [48, 160], ribo: [247, 53], zentriol: [256, 211]
    },
    pflanze: {
      zellwand: [200, 6], membran: [384, 196], vakuole: [215, 150], kern: [52, 98], nucleolus: [62, 74],
      rer: [101, 118], ser: [42, 182], golgi: [245, 252], chloro: [345, 62], mito: [345, 150], perox: [96, 172], ribo: [331, 116]
    }
  };

  function partsOf(diagram) {
    return Object.keys(PINS[diagram] || {});
  }

  // Nummern 1, 2, 3 … auf die angegebenen Teile setzen
  function addPins(svg, diagram, parts) {
    const NS = "http://www.w3.org/2000/svg";
    parts.forEach((part, i) => {
      const pos = (PINS[diagram] || {})[part];
      if (!pos) return;
      const grp = document.createElementNS(NS, "g");
      grp.setAttribute("class", "pin");
      grp.innerHTML = `<circle cx="${pos[0]}" cy="${pos[1]}" r="10"/><text x="${pos[0]}" y="${pos[1] + 4.5}" text-anchor="middle">${i + 1}</text>`;
      svg.appendChild(grp);
    });
  }

  window.Visuals = window.Visuals || {};
  window.Visuals.cell = { render, after };
  window.CellDiagram = { render, after, addHitAreas, addPins, partsOf };
})();
