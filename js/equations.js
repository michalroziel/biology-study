/* Gleichungen ausgleichen, Schritt für Schritt geführt (#/gleichungen).
 *   Reaktionsgleichungen: Element für Element, mit Live-Bilanz.
 *   Redoxgleichungen: Oxidationszahlen → Zuordnung → Elektronen →
 *   Teilgleichungen (mit H₂O, H⁺ bzw. OH⁻) → Elektronenausgleich → Gesamtgleichung.
 * Die Lösungen werden aus den Formeln berechnet (js/chem.js zählt die Atome). */
(function () {
  "use strict";

  const Chem = () => window.Chem;
  const P = (f) => Chem().pretty(f);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
  const lcm = (a, b) => (a / gcd(a, b)) * b;
  const parse = (sp) => Chem().parse(sp);

  // ---------- Daten ----------
  // Reaktionsgleichungen: links / rechts (Formeln im Format von chem.js)
  const REACTIONS = [
    { title: "Knallgas", left: ["H2", "O2"], right: ["H2O"] },
    { title: "Verbrennung von Propan", left: ["C3H8", "O2"], right: ["CO2", "H2O"] },
    { title: "Zellatmung (Glucose)", left: ["C6H12O6", "O2"], right: ["CO2", "H2O"] },
    { title: "Verbrennung von Ethanol", left: ["C2H5OH", "O2"], right: ["CO2", "H2O"] },
    { title: "Haber-Bosch", left: ["N2", "H2"], right: ["NH3"] },
    { title: "Ostwald-Verfahren", left: ["NH3", "O2"], right: ["NO", "H2O"] },
    { title: "Thermit", left: ["Fe2O3", "Al"], right: ["Al2O3", "Fe"] },
    { title: "Rosten (vereinfacht)", left: ["Fe", "O2"], right: ["Fe2O3"] },
    { title: "Aluminium in Salzsäure", left: ["Al", "HCl"], right: ["AlCl3", "H2"] },
    { title: "Natrium in Wasser", left: ["Na", "H2O"], right: ["NaOH", "H2"] },
    { title: "Kalkbrennen", left: ["CaCO3"], right: ["CaO", "CO2"] },
    { title: "Neutralisation", left: ["H2SO4", "NaOH"], right: ["Na2SO4", "H2O"] },
    { title: "Calciumphosphat fällen", left: ["Ca(OH)2", "H3PO4"], right: ["Ca3(PO4)2", "H2O"] },
    { title: "Kaliumchlorat zersetzen", left: ["KClO3"], right: ["KCl", "O2"] },
    { title: "Kontaktverfahren", left: ["SO2", "O2"], right: ["SO3"] },
    { title: "Natron erhitzen", left: ["NaHCO3"], right: ["Na2CO3", "H2O", "CO2"] },
    { title: "Bleinitrat erhitzen", left: ["Pb(NO3)2"], right: ["PbO", "NO2", "O2"] },
    { title: "Kupfer in Salpetersäure", left: ["Cu", "HNO3"], right: ["Cu(NO3)2", "NO", "H2O"] }
  ];

  // Redox: Teilgleichungen als [Edukt, Produkt, Element, OxZ Edukt, OxZ Produkt]
  const REDOX = [
    { title: "Permanganat oxidiert Eisen(II)", medium: "sauer", ox: ["Fe^2+", "Fe^3+", "Fe", 2, 3], red: ["MnO4^-", "Mn^2+", "Mn", 7, 2], note: "Manganometrie: Das violette Permanganat wird zu fast farblosem Mn²⁺." },
    { title: "Dichromat oxidiert Eisen(II)", medium: "sauer", ox: ["Fe^2+", "Fe^3+", "Fe", 2, 3], red: ["Cr2O7^2-", "Cr^3+", "Cr", 6, 3], note: "Orange Dichromat wird zu grünem Cr³⁺." },
    { title: "Permanganat und Oxalat", medium: "sauer", ox: ["C2O4^2-", "CO2", "C", 3, 4], red: ["MnO4^-", "Mn^2+", "Mn", 7, 2], note: "Einstellung von Permanganat-Maßlösungen mit Oxalsäure." },
    { title: "Permanganat und Chlorid", medium: "sauer", ox: ["Cl^-", "Cl2", "Cl", -1, 0], red: ["MnO4^-", "Mn^2+", "Mn", 7, 2], note: "Deshalb titriert man mit Permanganat nicht in salzsaurer Lösung." },
    { title: "Permanganat und Wasserstoffperoxid", medium: "sauer", ox: ["H2O2", "O2", "O", -1, 0], red: ["MnO4^-", "Mn^2+", "Mn", 7, 2], note: "H₂O₂ wirkt hier als Reduktionsmittel (Gehaltsbestimmung von H₂O₂ nach Arzneibuch)." },
    { title: "Permanganat und Sulfit (alkalisch)", medium: "basisch", ox: ["SO3^2-", "SO4^2-", "S", 4, 6], red: ["MnO4^-", "MnO2", "Mn", 7, 4], note: "Im Alkalischen entsteht braunes MnO₂ (Braunstein), nicht Mn²⁺." },
    { title: "Kupfer in verdünnter Salpetersäure", medium: "sauer", ox: ["Cu", "Cu^2+", "Cu", 0, 2], red: ["NO3^-", "NO", "N", 5, 2], note: "Verdünnte HNO₃ wird zu NO reduziert, konzentrierte zu NO₂." },
    { title: "Silber in konzentrierter Salpetersäure", medium: "sauer", ox: ["Ag", "Ag^+", "Ag", 0, 1], red: ["NO3^-", "NO2", "N", 5, 4], note: "Braunes NO₂ entweicht." },
    { title: "Zink reduziert Nitrat zu Ammonium", medium: "sauer", ox: ["Zn", "Zn^2+", "Zn", 0, 2], red: ["NO3^-", "NH4^+", "N", 5, -3], note: "Unedle Metalle wie Zink reduzieren Nitrat bis zum Ammonium." },
    { title: "Iodid und Iodat (Komproportionierung)", medium: "sauer", ox: ["I^-", "I2", "I", -1, 0], red: ["IO3^-", "I2", "I", 5, 0], note: "Beide Iod-Stufen werden zu elementarem Iod. Grundlage vieler iodometrischer Bestimmungen." },
    { title: "Chlor in Natronlauge (Disproportionierung)", medium: "basisch", ox: ["Cl2", "ClO^-", "Cl", 0, 1], red: ["Cl2", "Cl^-", "Cl", 0, -1], note: "So entsteht Bleichlauge (Hypochlorit)." },
    { title: "Schwefelwasserstoff und Schwefeldioxid", medium: "sauer", ox: ["H2S", "S", "S", -2, 0], red: ["SO2", "S", "S", 4, 0], note: "Komproportionierung zu Schwefel (Claus-Prozess)." },
    { title: "Eisen(III) oxidiert Iodid", medium: "sauer", ox: ["I^-", "I2", "I", -1, 0], red: ["Fe^3+", "Fe^2+", "Fe", 3, 2], note: "Das entstehende Iod färbt Stärke blau." },
    { title: "Wasserstoffperoxid oxidiert Iodid", medium: "sauer", ox: ["I^-", "I2", "I", -1, 0], red: ["H2O2", "H2O", "O", -1, -2], note: "Hier ist H₂O₂ das Oxidationsmittel." },
    { title: "Chrom(III) zu Chromat (alkalisch)", medium: "basisch", ox: ["Cr(OH)3", "CrO4^2-", "Cr", 3, 6], red: ["H2O2", "OH^-", "O", -1, -2], note: "Nachweis von Chrom: grünes Cr(OH)₃ wird zu gelbem Chromat." }
  ];

  // ---------- Rechnen ----------
  function atomsOf(sp) { return parse(sp).atoms; }
  function chargeOf(sp) { return parse(sp).charge; }

  // Kleinste ganzzahlige Lösung (Nullraum der Elementmatrix, Brüche als [z, n])
  function solve(left, right) {
    const species = left.concat(right);
    const els = [...new Set(species.flatMap((s) => Object.keys(atomsOf(s))))];
    const rows = els.map((el) => species.map((s, j) => (atomsOf(s)[el] || 0) * (j < left.length ? 1 : -1)));
    const chargeRow = species.map((s, j) => chargeOf(s) * (j < left.length ? 1 : -1));
    if (chargeRow.some((x) => x)) rows.push(chargeRow);
    const n = species.length;
    const M = rows.map((r) => r.map((x) => [x, 1]));
    const norm = ([a, b]) => { if (b < 0) { a = -a; b = -b; } const g = gcd(a, b) || 1; return [a / g, b / g]; };
    const sub = (x, y) => norm([x[0] * y[1] - y[0] * x[1], x[1] * y[1]]);
    const mul = (x, y) => norm([x[0] * y[0], x[1] * y[1]]);
    const div = (x, y) => norm([x[0] * y[1], x[1] * y[0]]);
    let r = 0;
    const pivots = [];
    for (let c = 0; c < n && r < M.length; c++) {
      const p = M.findIndex((row, i) => i >= r && row[c][0] !== 0);
      if (p < 0) continue;
      [M[r], M[p]] = [M[p], M[r]];
      const pv = M[r][c];
      M[r] = M[r].map((x) => div(x, pv));
      for (let i = 0; i < M.length; i++) if (i !== r && M[i][c][0] !== 0) { const f = M[i][c]; M[i] = M[i].map((x, k) => sub(x, mul(f, M[r][k]))); }
      pivots.push(c); r++;
    }
    const free = [...Array(n).keys()].filter((c) => !pivots.includes(c));
    if (free.length !== 1) return null;
    const sol = Array(n).fill([0, 1]);
    sol[free[0]] = [1, 1];
    pivots.forEach((c, i) => { sol[c] = norm([-M[i][free[0]][0], M[i][free[0]][1]]); });
    const den = sol.reduce((a, x) => lcm(a, x[1]), 1);
    let ints = sol.map((x) => (x[0] * den) / x[1]);
    if (ints.some((x) => x < 0)) ints = ints.map((x) => -x);
    const g = ints.reduce((a, x) => gcd(a, x), 0);
    return ints.map((x) => x / g);
  }

  // Teilgleichung: Element ausgleichen, Elektronen, O mit H₂O, H mit H⁺ (basisch: OH⁻)
  function makeHalf([from, to, el, oxFrom, oxTo], medium) {
    const nL = atomsOf(from)[el], nR = atomsOf(to)[el];
    const m = lcm(nL, nR);
    const L = new Map([[from, m / nL]]), R = new Map([[to, m / nR]]);
    const add = (map, sp, k) => map.set(sp, (map.get(sp) || 0) + k);
    const e = Math.abs(oxTo - oxFrom) * m;
    const tally = (map, x) => [...map].reduce((s, [sp, c]) => s + c * (atomsOf(sp)[x] || 0), 0);
    const dO = tally(L, "O") - tally(R, "O");
    if (dO > 0) add(R, "H2O", dO); else if (dO < 0) add(L, "H2O", -dO);
    const dH = tally(L, "H") - tally(R, "H");
    if (dH > 0) add(R, "H^+", dH); else if (dH < 0) add(L, "H^+", -dH);
    if (oxTo > oxFrom) add(R, "e^-", e); else add(L, "e^-", e);
    if (medium === "basisch") {
      for (const [A, B] of [[L, R], [R, L]]) {
        const k = A.get("H^+");
        if (k) { A.delete("H^+"); add(A, "H2O", k); add(B, "OH^-", k); }
      }
    }
    cancel(L, R);
    return { L, R, e, oxidation: oxTo > oxFrom };
  }

  function cancel(L, R) {
    for (const sp of [...L.keys()]) {
      if (!R.has(sp)) continue;
      const k = Math.min(L.get(sp), R.get(sp));
      L.set(sp, L.get(sp) - k); R.set(sp, R.get(sp) - k);
      if (!L.get(sp)) L.delete(sp);
      if (!R.get(sp)) R.delete(sp);
    }
  }

  function balanced(L, R) {
    const sum = (map) => {
      const a = {}; let q = 0;
      for (const [sp, c] of map) { const p = parse(sp); for (const [el, n] of Object.entries(p.atoms)) a[el] = (a[el] || 0) + n * c; q += p.charge * c; }
      return { a, q };
    };
    const l = sum(L), r = sum(R);
    const els = new Set([...Object.keys(l.a), ...Object.keys(r.a)]);
    return [...els].every((el) => (l.a[el] || 0) === (r.a[el] || 0)) && l.q === r.q;
  }

  function combine(ox, red, order) {
    const f = lcm(ox.e, red.e);
    const fo = f / ox.e, fr = f / red.e;
    const L = new Map(), R = new Map();
    const add = (map, sp, k) => map.set(sp, (map.get(sp) || 0) + k);
    for (const [h, k] of [[ox, fo], [red, fr]]) {
      for (const [sp, c] of h.L) add(L, sp, c * k);
      for (const [sp, c] of h.R) add(R, sp, c * k);
    }
    cancel(L, R);
    L.delete("e^-"); R.delete("e^-");
    const g = [...L.values(), ...R.values()].reduce((a, x) => gcd(a, x), 0);
    for (const m of [L, R]) for (const [sp, c] of m) m.set(sp, c / g);
    const sorted = (m) => new Map([...m].sort((a, b) => order(a[0]) - order(b[0])));
    return { L: sorted(L), R: sorted(R), fo, fr, g };
  }

  function analyseRedox(rx) {
    const ox = makeHalf(rx.ox, rx.medium);
    const red = makeHalf(rx.red, rx.medium);
    const main = [rx.red[0], rx.ox[0], rx.red[1], rx.ox[1]];
    const order = (sp) => { const i = main.indexOf(sp); return i >= 0 ? i : ["H^+", "OH^-", "H2O"].indexOf(sp) + 10; };
    const total = combine(ox, red, order);
    return { ox, red, total, ok: balanced(ox.L, ox.R) && balanced(red.L, red.R) && balanced(total.L, total.R) };
  }

  // ---------- Darstellung: Gleichung mit Eingabefeldern + Live-Bilanz ----------
  // terms: [{ sp, side: "L"|"R", helper }]; Hilfsstoffe: leeres Feld = 0, sonst leer = 1
  function eqInputs(terms, id) {
    const side = (s) => terms.map((t, i) => [t, i]).filter(([t]) => t.side === s).map(([t, i]) =>
      `<span class="eq-term${t.helper ? " helper" : ""}"><input class="eq-coef" inputmode="numeric" data-i="${i}" aria-label="Koeffizient ${esc(t.sp)}" placeholder="${t.helper ? "0" : "1"}" autocomplete="off"><span class="eq-sp">${esc(P(t.sp))}</span></span>`).join(`<span class="eq-plus">+</span>`);
    return `<div class="eq-row" id="${id}">${side("L")}<span class="eq-arrow">→</span>${side("R")}</div>`;
  }
  function readCoefs(box, terms) {
    return terms.map((t, i) => {
      const v = box.querySelector(`[data-i="${i}"]`).value.trim();
      if (v === "") return t.helper ? 0 : 1;
      const n = Number(v);
      return Number.isInteger(n) && n >= 0 ? n : NaN;
    });
  }
  function maps(terms, coefs) {
    const L = new Map(), R = new Map();
    terms.forEach((t, i) => { if (coefs[i]) { const m = t.side === "L" ? L : R; m.set(t.sp, (m.get(t.sp) || 0) + coefs[i]); } });
    return { L, R };
  }
  function bilanzHtml(terms, coefs, focus) {
    if (coefs.some((c) => Number.isNaN(c))) return `<div class="bilanz muted small">Bitte nur ganze Zahlen eintragen.</div>`;
    const tot = { L: {}, R: {} }, q = { L: 0, R: 0 };
    terms.forEach((t, i) => {
      const p = parse(t.sp);
      for (const [el, n] of Object.entries(p.atoms)) tot[t.side][el] = (tot[t.side][el] || 0) + n * coefs[i];
      q[t.side] += p.charge * coefs[i];
    });
    const els = [...new Set(terms.flatMap((t) => Object.keys(parse(t.sp).atoms)))];
    const hasCharge = terms.some((t) => parse(t.sp).charge);
    const cell = (label, l, r, f) => `<div class="bz${l === r ? " ok" : " no"}${f ? " focus" : ""}"><b>${label}</b><span>${l} | ${r}</span></div>`;
    const fmtQ = (x) => (x > 0 ? `+${x}` : x < 0 ? `−${-x}` : "0");
    return `<div class="bilanz">${els.map((el) => cell(el, tot.L[el] || 0, tot.R[el] || 0, focus === el)).join("")}${hasCharge ? `<div class="bz${q.L === q.R ? " ok" : " no"}"><b>Ladung</b><span>${fmtQ(q.L)} | ${fmtQ(q.R)}</span></div>` : ""}<small class="muted">links | rechts</small></div>`;
  }
  function fillCoefs(box, terms, values) {
    terms.forEach((t, i) => { box.querySelector(`[data-i="${i}"]`).value = values[i] ? String(values[i]) : t.helper ? "" : ""; });
    terms.forEach((t, i) => { if (!t.helper && values[i] === 1) box.querySelector(`[data-i="${i}"]`).value = "1"; });
  }
  const eqText = (L, R) => `${[...L].map(([sp, c]) => `${c > 1 ? `${c} ` : ""}${P(sp)}`).join(" + ")} → ${[...R].map(([sp, c]) => `${c > 1 ? `${c} ` : ""}${P(sp)}`).join(" + ")}`;
  const sameMaps = (a, b) => a.size === b.size && [...a].every(([k, v]) => b.get(k) === v);
  // Gleichung netto vergleichen (Hilfsstoffe dürfen auf beiden Seiten stehen)
  function net(L, R) {
    const n = new Map();
    for (const [sp, c] of L) n.set(sp, (n.get(sp) || 0) + c);
    for (const [sp, c] of R) n.set(sp, (n.get(sp) || 0) - c);
    for (const [k, v] of n) if (!v) n.delete(k);
    return n;
  }
  function ratio(user, ref) {
    const a = net(user.L, user.R), b = net(ref.L, ref.R);
    if (a.size !== b.size) return null;
    let k = null;
    for (const [sp, v] of b) {
      const u = a.get(sp);
      if (!u || u * v < 0) return null;
      const r = u / v;
      if (k == null) k = r; else if (Math.abs(k - r) > 1e-9) return null;
    }
    return k;
  }

  // ---------- Ansicht ----------
  let api = null;
  function view(app, mode, idx) {
    api = window.App;
    const list = mode === "redox" ? REDOX : REACTIONS;
    let i = Number.isInteger(idx) && idx >= 0 && idx < list.length ? idx : Math.floor(Math.random() * list.length);
    app.innerHTML = `
      <a class="back" href="#/bereich/chemie">← Chemie</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">⚖️</span><h1>Gleichungen ausgleichen</h1></div>
      <div class="pse-bar">
        <div class="seg" role="group" aria-label="Art">
          <a class="seg-a${mode !== "redox" ? " on" : ""}" href="#/gleichungen">Reaktionsgleichungen</a>
          <a class="seg-a${mode === "redox" ? " on" : ""}" href="#/gleichungen/redox">Redoxgleichungen</a>
        </div>
        <div class="eq-pick">
          <select id="eq-select" aria-label="Gleichung wählen">${list.map((r, k) => `<option value="${k}" ${k === i ? "selected" : ""}>${esc(r.title)}</option>`).join("")}</select>
          <button class="btn secondary small-btn" id="eq-random">🎲 Zufällig</button>
        </div>
      </div>
      <div id="eq-work"></div>`;
    const work = document.getElementById("eq-work");
    const start = (k) => { i = k; document.getElementById("eq-select").value = String(k); (mode === "redox" ? runRedox : runSimple)(work, list[k], () => start((k + 1) % list.length)); };
    document.getElementById("eq-select").addEventListener("change", (e) => start(Number(e.target.value)));
    document.getElementById("eq-random").addEventListener("click", () => {
      let k = i;
      while (list.length > 1 && k === i) k = Math.floor(Math.random() * list.length);
      start(k);
    });
    start(i);
  }

  function stepCard(n, title, body) {
    return `<section class="step-card" data-step="${n}"><div class="step-num">${n}</div><div class="step-main"><h3>${title}</h3>${body}<div class="step-fb"></div></div></section>`;
  }
  function feedback(card, ok, text) {
    card.querySelector(".step-fb").innerHTML = `<div class="feedback ${ok ? "good" : "bad"}"><strong>${ok ? "Richtig!" : "Noch nicht."}</strong><span>${text}</span></div>`;
  }
  function done(card, summary) {
    card.classList.add("done");
    card.querySelectorAll("input, select, button.step-btn").forEach((x) => { x.disabled = true; });
    const s = document.createElement("div");
    s.className = "step-sum";
    s.innerHTML = summary;
    card.querySelector(".step-main").appendChild(s);
  }
  const btns = (extra = "") => `<div class="actions step-actions"><button class="btn step-btn" data-act="check">Prüfen</button><button class="btn secondary step-btn" data-act="hint">💡 Tipp</button><button class="btn secondary step-btn" data-act="show">Lösung zeigen</button>${extra}</div>`;
  function wire(card, { check, hint, show }) {
    let hints = 0;
    card.querySelector('[data-act="check"]').addEventListener("click", check);
    card.querySelector('[data-act="hint"]').addEventListener("click", () => { feedback(card, false, hint(hints++)); card.querySelector(".feedback strong").textContent = "Tipp"; card.querySelector(".feedback").className = "feedback tip"; });
    card.querySelector('[data-act="show"]').addEventListener("click", () => { card.dataset.shown = "1"; show(); });
    card.addEventListener("keydown", (e) => { if (e.key === "Enter" && e.target.tagName === "INPUT") { e.preventDefault(); check(); } });
  }
  function finishBox(container, html, next) {
    const d = document.createElement("div");
    d.className = "eq-final";
    d.innerHTML = `${html}<div class="actions"><button class="btn" id="eq-next">Nächste Gleichung →</button></div>`;
    container.appendChild(d);
    d.querySelector("#eq-next").addEventListener("click", next);
    d.scrollIntoView({ behavior: "smooth", block: "nearest" });
    if (api) api.confetti();
  }
  function appendStep(container, html) {
    const tmp = document.createElement("div");
    tmp.innerHTML = html;
    const card = tmp.firstElementChild;
    container.appendChild(card);
    const first = card.querySelector("input, select");
    if (first) setTimeout(() => first.focus({ preventScroll: true }), 50);
    card.scrollIntoView({ behavior: "smooth", block: "nearest" });
    return card;
  }
  function liveBilanz(card, terms, focusFn) {
    const box = card.querySelector(".eq-row");
    const out = card.querySelector(".bilanz-box");
    const upd = () => { out.innerHTML = bilanzHtml(terms, readCoefs(box, terms), focusFn ? focusFn() : null); };
    box.addEventListener("input", upd);
    upd();
    return upd;
  }

  // ---- Reaktionsgleichung, Element für Element ----
  function runSimple(work, rx, next) {
    const terms = rx.left.map((sp) => ({ sp, side: "L" })).concat(rx.right.map((sp) => ({ sp, side: "R" })));
    const sol = solve(rx.left, rx.right);
    const species = terms.map((t) => t.sp);
    const els = [...new Set(species.flatMap((s) => Object.keys(atomsOf(s))))];
    const inHowMany = (el) => species.filter((s) => atomsOf(s)[el]).length;
    const rank = (el) => (el === "H" ? 100 : el === "O" ? 101 : 0) + inHowMany(el);
    const order = els.slice().sort((a, b) => rank(a) - rank(b));
    work.innerHTML = `
      <div class="card eq-task"><div class="muted small">Gleiche aus:</div><div class="eq-skel">${esc(rx.left.map(P).join(" + "))} → ${esc(rx.right.map(P).join(" + "))}</div>
      <p class="muted small">Wir gehen Element für Element vor: zuerst die Elemente, die nur in wenigen Stoffen vorkommen, Wasserstoff und Sauerstoff zum Schluss. Du änderst nur die Koeffizienten (die Zahlen vor den Formeln), nie die Formeln selbst. Leeres Feld = 1.</p>
      ${eqInputs(terms, "eq-main")}<div class="bilanz-box"></div></div>
      <div id="eq-steps"></div>`;
    const box = document.getElementById("eq-main");
    let stepIdx = 0;
    const steps = document.getElementById("eq-steps");
    const upd = liveBilanz(work.querySelector(".eq-task"), terms, () => order[stepIdx]);
    const elCount = (el, coefs) => {
      let l = 0, r = 0;
      terms.forEach((t, i) => { const n = (atomsOf(t.sp)[el] || 0) * coefs[i]; if (t.side === "L") l += n; else r += n; });
      return [l, r];
    };
    const isBal = (el, coefs) => { const [l, r] = elCount(el, coefs); return l === r; };
    const where = (el) => terms.filter((t) => atomsOf(t.sp)[el]).map((t) => `${P(t.sp)} (${atomsOf(t.sp)[el]}×)`).join(", ");
    const nextStep = () => {
      if (stepIdx >= order.length) return lastStep();
      const el = order[stepIdx];
      const card = appendStep(steps, stepCard(stepIdx + 1, `Element ${esc(el)} ausgleichen`,
        `<p>${esc(el)} steckt in: ${esc(where(el))}. Ändere die Koeffizienten oben, bis links und rechts gleich viele ${esc(el)}-Atome stehen${stepIdx ? " (die schon ausgeglichenen Elemente müssen stimmen bleiben)" : ""}.</p>${btns()}`));
      upd();
      wire(card, {
        check: () => {
          const c = readCoefs(box, terms);
          if (c.some((x) => Number.isNaN(x) || x === 0)) return feedback(card, false, "Bitte nur ganze Zahlen ab 1 eintragen.");
          const [l, r] = elCount(el, c);
          if (l !== r) return feedback(card, false, `${esc(el)}: links ${l}, rechts ${r}.`);
          const broken = order.slice(0, stepIdx).filter((x) => !isBal(x, c));
          if (broken.length) return feedback(card, false, `${esc(el)} stimmt jetzt, aber ${esc(broken.join(", "))} nicht mehr. Passe die anderen Koeffizienten im gleichen Verhältnis an.`);
          done(card, `✓ ${esc(el)}: links ${l} = rechts ${r}`);
          stepIdx++;
          nextStep();
        },
        hint: (n) => {
          const c = readCoefs(box, terms);
          const [l, r] = elCount(el, c.map((x) => (Number.isNaN(x) ? 1 : x)));
          if (n === 0) return `Zurzeit: links ${l}, rechts ${r} ${esc(el)}-Atome. Suche das kleinste gemeinsame Vielfache und setze die passenden Faktoren vor die Stoffe mit ${esc(el)}.`;
          return `Passt es nur mit einem Bruch (z. B. 1½ O₂)? Dann verdopple alle Koeffizienten. In der Endlösung steht vor ${esc(terms.filter((t) => atomsOf(t.sp)[el]).map((t) => `${P(t.sp)} eine ${sol[terms.indexOf(t)]}`).join(", vor "))}.`;
        },
        show: () => { fillCoefs(box, terms, sol); upd(); card.querySelector('[data-act="check"]').click(); }
      });
    };
    const lastStep = () => {
      const card = appendStep(steps, stepCard(order.length + 1, "Kleinste ganze Zahlen", `<p>Alle Elemente sind ausgeglichen. Lassen sich alle Koeffizienten noch durch dieselbe Zahl teilen?</p>${btns()}`));
      wire(card, {
        check: () => {
          const c = readCoefs(box, terms);
          if (!order.every((el) => isBal(el, c))) return feedback(card, false, "Es ist nicht mehr alles ausgeglichen.");
          const g = c.reduce((a, x) => gcd(a, x), 0);
          if (g > 1) return feedback(card, false, `Alle Koeffizienten sind durch ${g} teilbar. Kürze sie.`);
          done(card, "✓ gekürzt");
          box.querySelectorAll("input").forEach((x) => { x.disabled = true; });
          if (window.Store) Store.record({ prompt: rx.title }, !card.dataset.shown);
          finishBox(work, `<h2>Geschafft</h2><div class="eq-result">${esc(eqText(new Map(rx.left.map((s, k) => [s, sol[k]])), new Map(rx.right.map((s, k) => [s, sol[rx.left.length + k]]))))}</div>`, next);
        },
        hint: () => "Bestimme den größten gemeinsamen Teiler aller Koeffizienten.",
        show: () => { fillCoefs(box, terms, sol); upd(); card.querySelector('[data-act="check"]').click(); }
      });
    };
    nextStep();
  }

  // ---- Redoxgleichung ----
  function runRedox(work, rx, next) {
    const A = analyseRedox(rx);
    const helpers = rx.medium === "basisch" ? ["OH^-", "H2O"] : ["H^+", "H2O"];
    const skelL = [...new Set([rx.red[0], rx.ox[0]])], skelR = [...new Set([rx.red[1], rx.ox[1]])];
    const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");
    const parseOx = (v) => { const s = String(v).trim().replace(/[−–]/g, "-").replace(/^\+/, ""); if (!/^-?\d+$/.test(s)) return NaN; return Number(s); };
    work.innerHTML = `
      <div class="card eq-task"><div class="muted small">Gleiche aus (${rx.medium === "basisch" ? "in basischer Lösung" : "in saurer Lösung"}):</div>
        <div class="eq-skel">${esc(skelL.map(P).join(" + "))} → ${esc(skelR.map(P).join(" + "))}</div>
        ${rx.note ? `<p class="muted small">${esc(rx.note)}</p>` : ""}</div>
      <div id="eq-steps"></div>`;
    const steps = document.getElementById("eq-steps");
    const halves = [["ox", rx.ox], ["red", rx.red]];

    // 1 Oxidationszahlen
    const s1 = () => {
      const cells = [];
      for (const [, h] of halves) for (const k of [0, 1]) cells.push({ sp: h[k], el: h[2], ox: h[3 + k] });
      const uniq = cells.filter((c, k) => cells.findIndex((d) => d.sp === c.sp && d.el === c.el) === k);
      const card = appendStep(steps, stepCard(1, "Oxidationszahlen bestimmen",
        `<p>Welche Oxidationszahl hat das markierte Element? (z. B. +7, −1, 0)</p>
        <div class="ox-grid">${uniq.map((c, k) => `<label class="ox-cell"><span>${esc(c.el)} in <b>${esc(P(c.sp))}</b></span><input data-k="${k}" inputmode="text" placeholder="±?" autocomplete="off"></label>`).join("")}</div>${btns()}`));
      wire(card, {
        check: () => {
          const wrong = uniq.filter((c, k) => parseOx(card.querySelector(`[data-k="${k}"]`).value) !== c.ox);
          uniq.forEach((c, k) => card.querySelector(`[data-k="${k}"]`).classList.toggle("bad-in", wrong.includes(c)));
          if (wrong.length) return feedback(card, false, `${wrong.length} von ${uniq.length} stimmen noch nicht (rot markiert).`);
          done(card, uniq.map((c) => `${esc(c.el)} in ${esc(P(c.sp))}: <b>${signed(c.ox)}</b>`).join(" · "));
          s2();
        },
        hint: (n) => n === 0
          ? "Regeln: Elemente haben 0. O meist −2 (in Peroxiden −1), H meist +1. Die Summe aller Oxidationszahlen ist gleich der Ladung des Teilchens."
          : `Beispiel: In MnO₄⁻ gilt x + 4·(−2) = −1, also x = +7. Bei einatomigen Ionen ist die Oxidationszahl gleich der Ladung.`,
        show: () => { uniq.forEach((c, k) => { card.querySelector(`[data-k="${k}"]`).value = signed(c.ox); }); card.querySelector('[data-act="check"]').click(); }
      });
    };
    // 2 Oxidation / Reduktion zuordnen
    const s2 = () => {
      const opts = skelL.map((sp) => `<option value="${esc(sp)}">${esc(P(sp))}</option>`).join("");
      const disp = rx.ox[0] === rx.red[0];
      const card = appendStep(steps, stepCard(2, "Was wird oxidiert, was reduziert?",
        `<p>Oxidation = Oxidationszahl steigt (Elektronenabgabe), Reduktion = sie sinkt (Elektronenaufnahme).</p>
        <div class="ox-grid"><label class="ox-cell"><span>Oxidiert wird (Reduktionsmittel)</span><select data-r="ox"><option value="">– wählen –</option>${opts}</select></label>
        <label class="ox-cell"><span>Reduziert wird (Oxidationsmittel)</span><select data-r="red"><option value="">– wählen –</option>${opts}</select></label></div>${btns()}`));
      wire(card, {
        check: () => {
          const o = card.querySelector('[data-r="ox"]').value, r = card.querySelector('[data-r="red"]').value;
          if (o !== rx.ox[0] || r !== rx.red[0]) return feedback(card, false, "Vergleiche die Oxidationszahlen vor und nach der Reaktion.");
          done(card, disp ? `${esc(P(rx.ox[0]))} wird zugleich oxidiert und reduziert (Disproportionierung).` : `Oxidiert: ${esc(P(rx.ox[0]))} (${signed(rx.ox[3])} → ${signed(rx.ox[4])}) · Reduziert: ${esc(P(rx.red[0]))} (${signed(rx.red[3])} → ${signed(rx.red[4])})`);
          s3();
        },
        hint: () => `${esc(rx.ox[2])}: ${signed(rx.ox[3])} → ${signed(rx.ox[4])}, ${esc(rx.red[2])}: ${signed(rx.red[3])} → ${signed(rx.red[4])}. Welche Zahl steigt?`,
        show: () => { card.querySelector('[data-r="ox"]').value = rx.ox[0]; card.querySelector('[data-r="red"]').value = rx.red[0]; card.querySelector('[data-act="check"]').click(); }
      });
    };
    // 3 Elektronenzahl
    const s3 = () => {
      const card = appendStep(steps, stepCard(3, "Wie viele Elektronen?",
        `<p>Elektronen = Änderung der Oxidationszahl × Zahl der Atome, die sich ändern (nach Ausgleich dieses Elements).</p>
        <div class="ox-grid"><label class="ox-cell"><span>Oxidation: ${esc(P(rx.ox[0]))} → ${esc(P(rx.ox[1]))} gibt ab</span><input data-e="ox" inputmode="numeric" placeholder="e⁻"></label>
        <label class="ox-cell"><span>Reduktion: ${esc(P(rx.red[0]))} → ${esc(P(rx.red[1]))} nimmt auf</span><input data-e="red" inputmode="numeric" placeholder="e⁻"></label></div>${btns()}`));
      const nAt = (h) => lcm(atomsOf(h[0])[h[2]], atomsOf(h[1])[h[2]]);
      wire(card, {
        check: () => {
          const o = Number(card.querySelector('[data-e="ox"]').value), r = Number(card.querySelector('[data-e="red"]').value);
          if (o !== A.ox.e || r !== A.red.e) return feedback(card, false, `Oxidation: ${o === A.ox.e ? "stimmt" : "falsch"}, Reduktion: ${r === A.red.e ? "stimmt" : "falsch"}.`);
          done(card, `Oxidation: ${A.ox.e} e⁻ abgegeben · Reduktion: ${A.red.e} e⁻ aufgenommen`);
          s4("ox");
        },
        hint: () => `Oxidation: |${signed(rx.ox[4])} − (${signed(rx.ox[3])})| × ${nAt(rx.ox)} Atom(e). Reduktion: |${signed(rx.red[4])} − (${signed(rx.red[3])})| × ${nAt(rx.red)} Atom(e).`,
        show: () => { card.querySelector('[data-e="ox"]').value = A.ox.e; card.querySelector('[data-e="red"]').value = A.red.e; card.querySelector('[data-act="check"]').click(); }
      });
    };
    // 4/5 Teilgleichungen
    const halfTerms = (h, which) => {
      const ext = [h[0]].concat(helpers.filter((x) => x !== h[0]), ["e^-"]).map((sp, k) => ({ sp, side: "L", helper: k > 0 }));
      const right = [h[1]].concat(helpers.filter((x) => x !== h[1]), ["e^-"]).map((sp, k) => ({ sp, side: "R", helper: k > 0 }));
      return ext.concat(right);
    };
    const s4 = (which) => {
      const h = which === "ox" ? rx.ox : rx.red;
      const ref = which === "ox" ? A.ox : A.red;
      const terms = halfTerms(h, which);
      const n = which === "ox" ? 4 : 5;
      const card = appendStep(steps, stepCard(n, `Teilgleichung der ${which === "ox" ? "Oxidation" : "Reduktion"}`,
        `<p>1. ${esc(h[2])} ausgleichen, 2. Elektronen eintragen, 3. Ladung mit ${rx.medium === "basisch" ? "OH⁻" : "H⁺"} ausgleichen, 4. Sauerstoff und Wasserstoff mit H₂O. Graue Felder leer lassen = 0.</p>
        ${eqInputs(terms, `half-${which}`)}<div class="bilanz-box"></div>${btns()}`));
      const box = card.querySelector(".eq-row");
      const upd = liveBilanz(card, terms);
      const refVals = terms.map((t) => (t.side === "L" ? ref.L : ref.R).get(t.sp) || 0);
      wire(card, {
        check: () => {
          const c = readCoefs(box, terms);
          if (c.some(Number.isNaN)) return feedback(card, false, "Bitte nur ganze Zahlen eintragen.");
          const user = maps(terms, c);
          if (!balanced(user.L, user.R)) return feedback(card, false, "Atome oder Ladung sind noch nicht ausgeglichen (siehe rote Felder in der Bilanz).");
          const k = ratio(user, ref);
          if (k == null) return feedback(card, false, "Ausgeglichen, aber die Elektronenzahl passt nicht zur Änderung der Oxidationszahl.");
          if (k !== 1) return feedback(card, false, "Stimmt, aber alle Zahlen lassen sich noch kürzen.");
          done(card, `<span class="eq-result small-res">${esc(eqText(ref.L, ref.R))}</span>`);
          box.querySelectorAll("input").forEach((x) => { x.disabled = true; });
          if (which === "ox") s4("red"); else s6();
        },
        hint: (i) => [
          `Zuerst ${esc(h[2])}: links und rechts gleich viele Atome. Dann ${ref.e} e⁻ auf die Seite mit der ${which === "ox" ? "höheren" : "niedrigeren"} Oxidationszahl, also ${which === "ox" ? "rechts" : "links"}.`,
          rx.medium === "basisch"
            ? "Im Basischen gleichst du die Ladung mit OH⁻ aus und ergänzt danach H₂O auf der anderen Seite, bis H und O stimmen."
            : "Im Sauren gleichst du die Ladung mit H⁺ aus und ergänzt danach H₂O auf der anderen Seite, bis H und O stimmen.",
          `Lösung: ${esc(eqText(ref.L, ref.R))}`
        ][Math.min(i, 2)],
        show: () => { fillCoefs(box, terms, refVals); upd(); card.querySelector('[data-act="check"]').click(); }
      });
    };
    // 6 Elektronenausgleich
    const s6 = () => {
      const card = appendStep(steps, stepCard(6, "Elektronen angleichen",
        `<p>Abgegebene und aufgenommene Elektronen müssen gleich sein. Mit welchem Faktor multiplizierst du die Teilgleichungen? (kgV von ${A.ox.e} und ${A.red.e})</p>
        <div class="ox-grid"><label class="ox-cell"><span>Oxidation (${A.ox.e} e⁻) mal</span><input data-f="ox" inputmode="numeric"></label>
        <label class="ox-cell"><span>Reduktion (${A.red.e} e⁻) mal</span><input data-f="red" inputmode="numeric"></label></div>${btns()}`));
      wire(card, {
        check: () => {
          const o = Number(card.querySelector('[data-f="ox"]').value), r = Number(card.querySelector('[data-f="red"]').value);
          if (!o || !r || o * A.ox.e !== r * A.red.e) return feedback(card, false, `Oxidation: ${o || "?"} × ${A.ox.e} = ${(o || 0) * A.ox.e} e⁻, Reduktion: ${r || "?"} × ${A.red.e} = ${(r || 0) * A.red.e} e⁻.`);
          if (o !== A.total.fo || r !== A.total.fr) return feedback(card, false, "Gleich viele Elektronen, aber es geht mit kleineren Faktoren (kleinstes gemeinsames Vielfaches).");
          done(card, `${o} × Oxidation, ${r} × Reduktion → je ${o * A.ox.e} Elektronen`);
          s7();
        },
        hint: () => `Das kleinste gemeinsame Vielfache von ${A.ox.e} und ${A.red.e} ist ${lcm(A.ox.e, A.red.e)}.`,
        show: () => { card.querySelector('[data-f="ox"]').value = A.total.fo; card.querySelector('[data-f="red"]').value = A.total.fr; card.querySelector('[data-act="check"]').click(); }
      });
    };
    // 7 Gesamtgleichung
    const s7 = () => {
      const mains = (side) => [...(side === "L" ? A.total.L : A.total.R).keys()].filter((sp) => !helpers.includes(sp));
      const terms = mains("L").map((sp) => ({ sp, side: "L" })).concat(helpers.map((sp) => ({ sp, side: "L", helper: true })), mains("R").map((sp) => ({ sp, side: "R" })), helpers.map((sp) => ({ sp, side: "R", helper: true })));
      const card = appendStep(steps, stepCard(7, "Gesamtgleichung",
        `<p>Addiere beide Teilgleichungen mit ihren Faktoren. Die Elektronen fallen weg, ${helpers.map(P).join(" und ")} auf beiden Seiten werden gegeneinander gekürzt.</p>
        ${eqInputs(terms, "total")}<div class="bilanz-box"></div>${btns()}`));
      const box = card.querySelector(".eq-row");
      const upd = liveBilanz(card, terms);
      const refVals = terms.map((t) => (t.side === "L" ? A.total.L : A.total.R).get(t.sp) || 0);
      wire(card, {
        check: () => {
          const c = readCoefs(box, terms);
          if (c.some(Number.isNaN)) return feedback(card, false, "Bitte nur ganze Zahlen eintragen.");
          const user = maps(terms, c);
          if (!balanced(user.L, user.R)) return feedback(card, false, "Atome oder Ladung stimmen noch nicht.");
          const k = ratio(user, A.total);
          if (k == null) return feedback(card, false, "Ausgeglichen, aber das Verhältnis von Oxidations- und Reduktionsmittel passt nicht zum Elektronenausgleich.");
          if (k !== 1) return feedback(card, false, "Fast: Die Koeffizienten lassen sich noch kürzen.");
          const both = helpers.filter((sp) => user.L.get(sp) && user.R.get(sp));
          if (both.length) return feedback(card, false, `${both.map(P).join(", ")} steht noch auf beiden Seiten. Kürze es weg.`);
          done(card, "✓");
          box.querySelectorAll("input").forEach((x) => { x.disabled = true; });
          if (window.Store) Store.record({ prompt: rx.title }, !steps.querySelector("[data-shown]"));
          finishBox(work, `<h2>Geschafft</h2><div class="eq-result">${esc(eqText(A.total.L, A.total.R))}</div>${A.total.g > 1 ? `<p class="muted small">Nach dem Addieren wurde noch durch ${A.total.g} gekürzt.</p>` : ""}`, next);
        },
        hint: (i) => i === 0
          ? `Oxidation × ${A.total.fo} plus Reduktion × ${A.total.fr}. Was auf beiden Seiten vorkommt (z. B. H₂O), ziehst du ab.`
          : `Lösung: ${esc(eqText(A.total.L, A.total.R))}`,
        show: () => { fillCoefs(box, terms, refVals); upd(); card.querySelector('[data-act="check"]').click(); }
      });
    };
    s1();
  }

  window.Equations = { view, REACTIONS, REDOX, solve, analyseRedox, eqText };
})();
