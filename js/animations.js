/* Animationen und interaktive Ansichten. Jede Animation ist eine Funktion
 * (container, options, topic) → stop(), registriert in window.Animations.
 * Welche Animation ein Thema anbietet, steht in dessen JSON unter "animations". */
(function () {
  "use strict";

  const A = (window.Animations = window.Animations || {});
  const prefersReduced = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function esc(s) {
    return String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  }
  const fmt = (n) => n.toLocaleString("de-DE");

  // Kleine Schleife mit Pause, Tempo und sauberem Stopp
  function loop(tick) {
    let running = false, last = 0, raf = 0, speed = 1;
    const frame = (now) => {
      if (!running) return;
      const dt = Math.min(100, now - last) * speed;
      last = now;
      tick(dt);
      raf = requestAnimationFrame(frame);
    };
    return {
      play() { if (running) return; running = true; last = performance.now(); raf = requestAnimationFrame(frame); },
      pause() { running = false; cancelAnimationFrame(raf); },
      get running() { return running; },
      set speed(v) { speed = v; }
    };
  }

  // ===================================================================
  // PCR: Denaturierung → Annealing → Elongation, mit Temperaturkurve
  // ===================================================================
  A.pcr = function (box, opts) {
    const PHASES = [
      { key: "denat", name: "Denaturierung", temp: 95, text: "Bei ca. 95 °C lösen sich die Wasserstoffbrücken zwischen den Basen: Der DNA-Doppelstrang trennt sich in zwei Einzelstränge." },
      { key: "anneal", name: "Annealing (Primer-Anlagerung)", temp: 55, text: "Bei ca. 50–65 °C lagern sich die beiden Primer komplementär an das 3′-Ende ihres Einzelstrangs an." },
      { key: "elong", name: "Elongation", temp: 72, text: "Bei 72 °C verlängert die hitzestabile Taq-Polymerase die Primer in 5′→3′-Richtung. Freie dNTPs liefern die Bausteine." }
    ];
    const DUR = opts.phaseMs || 2600;
    const MAXC = opts.maxCycles || 30;
    const st = { cycle: 0, phase: -1, t: 1, clock: 0 };

    box.innerHTML = `
      <div class="anim-stage"><svg viewBox="0 0 600 330" id="pcr-svg"></svg></div>
      <div class="anim-controls">
        <button class="btn" id="pcr-play">▶ Start</button>
        <button class="btn secondary" id="pcr-step">Nächster Schritt</button>
        <button class="btn secondary" id="pcr-reset">Zurücksetzen</button>
        <label>Tempo <select id="pcr-speed"><option value="0.5">langsam</option><option value="1" selected>normal</option><option value="2.5">schnell</option></select></label>
      </div>
      <div class="anim-info">
        <div class="step" id="pcr-step-name"></div>
        <div id="pcr-text" class="muted"></div>
        <div class="stat-row">
          <div>Zyklus<b id="pcr-cycle">0</b></div>
          <div>Temperatur<b id="pcr-temp">–</b></div>
          <div>DNA-Kopien (theoretisch 2ⁿ)<b id="pcr-copies">1</b></div>
        </div>
      </div>`;
    const svg = box.querySelector("#pcr-svg");
    const $ = (id) => box.querySelector(id);

    const BASE_COL = { A: "#e03131", T: "#f59f00", G: "#2f9e44", C: "#1c7ed6" };
    const COMP = { A: "T", T: "A", G: "C", C: "G" };
    const SEQ = "ATGCGTACCTAGGCTTACGATCGGATCAGT";
    const X0 = 80, STEP = 14, N = SEQ.length, X1 = X0 + (N - 1) * STEP, PN = 5; // Primer: 5 Basen
    const xb = (k) => X0 + k * STEP;
    const temps = PHASES.map((p) => p.temp);

    // dNTPs schweben im Hintergrund
    const dntps = Array.from({ length: 22 }, (_, k) => ({ x: (k * 97) % 520 + 40, y: (k * 53) % 150 + 20, b: "ATGC"[k % 4], s: 0.6 + ((k * 37) % 10) / 12, ph: k }));

    function strand(y, dir, k0, k1, colFn, op = 1, cls = "") {
      // Rückgrat plus Basen-Stäbchen (dir = +1: Stäbchen nach unten)
      if (k1 < k0) return "";
      let s = `<g opacity="${op}" class="${cls}">`;
      for (let k = Math.ceil(k0); k <= Math.floor(k1); k++) {
        const b = colFn(k);
        s += `<line x1="${xb(k)}" y1="${y}" x2="${xb(k)}" y2="${y + dir * 12}" stroke="${BASE_COL[b]}" stroke-width="5" stroke-linecap="round"/>`;
      }
      return s + "</g>";
    }
    const backbone = (y, xa, xc, col, w = 6, op = 1) => `<line x1="${xa}" y1="${y}" x2="${xc}" y2="${y}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op}"/>`;
    const txt = (x, y, t, extra = "") => `<text x="${x}" y="${y}" font-size="12" fill="#5c6478" ${extra}>${t}</text>`;

    function curTemp() {
      if (st.phase < 0) return 25;
      const prev = st.phase === 0 ? (st.cycle <= 1 ? 25 : temps[2]) : temps[st.phase - 1];
      return lerp(prev, temps[st.phase], ease(Math.min(1, st.t * 3)));
    }

    function draw() {
      const { phase, t } = st;
      const e = ease(t);
      const T = curTemp();
      const hot = Math.max(0, Math.min(1, (T - 55) / 40));
      const sep = phase === -1 ? 0 : phase === 0 ? e : 1;
      const yTop = 96 - 46 * sep, yBot = 124 + 46 * sep;

      let s = `<defs>
        <filter id="pcr-soft" x="-5%" y="-50%" width="110%" height="200%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.5" flood-opacity="0.25"/></filter>
        <radialGradient id="pcr-taq" cx="35%" cy="35%"><stop offset="0" stop-color="#b197fc"/><stop offset="1" stop-color="#6741d9"/></radialGradient>
        <linearGradient id="pcr-bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="rgb(${Math.round(lerp(228, 255, hot))},${Math.round(lerp(240, 236, hot))},${Math.round(lerp(255, 230, hot))})"/><stop offset="1" stop-color="#ffffff"/></linearGradient>
        <linearGradient id="pcr-merc" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#4dabf7"/><stop offset="0.5" stop-color="#ffa94d"/><stop offset="1" stop-color="#f03e3e"/></linearGradient>
        <marker id="pcr-arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#6741d9"/></marker>
      </defs>`;
      s += `<rect x="0" y="0" width="600" height="215" rx="10" fill="url(#pcr-bg)"/>`;
      // dNTPs
      dntps.forEach((d) => {
        const x = 30 + ((d.x + st.clock * 0.012 * d.s) % 470), y = d.y + Math.sin(st.clock / 700 + d.ph) * 6 + 0;
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="3.2" fill="${BASE_COL[d.b]}" opacity="0.28"/>`;
      });
      // Hitze-Wellen bei Denaturierung
      if (hot > 0.6) for (let k = 0; k < 4; k++) {
        const x = 130 + k * 100, y = 200 - ((st.clock / 18 + k * 40) % 60);
        s += `<path d="M${x},${y} q4,-6 0,-12 t0,-12" fill="none" stroke="#ff8787" stroke-width="2" stroke-linecap="round" opacity="${(hot - 0.6) * 1.6 * (1 - ((st.clock / 18 + k * 40) % 60) / 60)}"/>`;
      }

      // Template-Stränge: oben 5′→3′ (blau), unten 3′→5′ (rot)
      s += strand(yTop, 1, 0, N - 1, (k) => SEQ[k]) + backbone(yTop, X0, X1, "#1c64c4");
      s += strand(yBot, -1, 0, N - 1, (k) => COMP[SEQ[k]]) + backbone(yBot, X0, X1, "#c92a2a");
      s += txt(X0 - 22, yTop + 4, "5′", 'text-anchor="end" font-weight="700"') + txt(X1 + 22, yTop + 4, "3′", 'font-weight="700"');
      s += txt(X0 - 22, yBot + 4, "3′", 'text-anchor="end" font-weight="700"') + txt(X1 + 22, yBot + 4, "5′", 'font-weight="700"');

      if (phase >= 1) {
        const a = phase === 1 ? e : 1;
        const yF = yBot - 26 - (1 - a) * 50, yR = yTop + 26 + (1 - a) * 50;
        const grow = phase === 2 ? Math.min(1, t * 1.08) : 0;
        const fEnd = (PN - 1) + (N - PN) * grow;      // Index der letzten Base des neuen Strangs (vorwärts)
        const rEnd = (N - PN) - (N - PN) * grow;       // rückwärts
        // Vorwärtsprimer (grün) an den unteren Strang, wächst nach rechts
        s += strand(yF, 1, 0, Math.floor(fEnd), (k) => SEQ[k], a);
        s += backbone(yF, xb(0), xb(PN - 1), "#2b8a3e", 6, a);
        if (fEnd > PN - 1) s += backbone(yF, xb(PN - 1), xb(Math.floor(fEnd)), "#4dabf7", 6, 1);
        // Rückwärtsprimer (orange) an den oberen Strang, wächst nach links
        s += strand(yR, -1, Math.ceil(rEnd), N - 1, (k) => COMP[SEQ[k]], a);
        s += backbone(yR, xb(N - PN), xb(N - 1), "#e8590c", 6, a);
        if (rEnd < N - PN) s += backbone(yR, xb(Math.ceil(rEnd)), xb(N - PN), "#ff8787", 6, 1);
        if (phase === 1) {
          s += txt(xb(2), yF - 22, "Primer", `text-anchor="middle" font-weight="700" fill="#2b8a3e" opacity="${a}"`);
          s += txt(xb(N - 3), yR + 32, "Primer", `text-anchor="middle" font-weight="700" fill="#e8590c" opacity="${a}"`);
        }
        if (phase === 2 && grow < 1) {
          const taq = (x, y, dir) => `<g filter="url(#pcr-soft)"><ellipse cx="${x}" cy="${y}" rx="22" ry="16" fill="url(#pcr-taq)"/><text x="${x}" y="${y + 4}" font-size="11" font-weight="700" fill="#fff" text-anchor="middle">Taq</text></g><line x1="${x + dir * 26}" y1="${y}" x2="${x + dir * 44}" y2="${y}" stroke="#6741d9" stroke-width="2" marker-end="url(#pcr-arr)"/>`;
          s += taq(xb(fEnd) + 10, yF - 2, 1) + taq(xb(rEnd) - 10, yR + 2, -1);
        }
        if (phase === 2 && t >= 1) s += `<text x="300" y="${yBot + 34}" font-size="13" font-weight="700" fill="#2b8a3e" text-anchor="middle">✓ Aus einem Doppelstrang sind zwei geworden</text>`;
      } else if (phase === -1) {
        s += `<text x="300" y="178" font-size="13" fill="#5c6478" text-anchor="middle">Doppelsträngige Ausgangs-DNA (Template), A–T und G–C gepaart</text>`;
      }

      // Thermometer
      const tx = 566, tTop = 40, tBot = 186, lvl = tBot - ((T - 20) / 80) * (tBot - tTop);
      s += `<rect x="${tx - 7}" y="${tTop - 6}" width="14" height="${tBot - tTop + 6}" rx="7" fill="#fff" stroke="#adb5bd" stroke-width="1.5"/>`;
      s += `<rect x="${tx - 4}" y="${lvl}" width="8" height="${tBot - lvl}" rx="4" fill="url(#pcr-merc)"/>`;
      s += `<circle cx="${tx}" cy="${tBot + 8}" r="11" fill="${T > 80 ? "#f03e3e" : T > 62 ? "#ff922b" : "#4dabf7"}" stroke="#adb5bd" stroke-width="1.5"/>`;
      s += `<text x="${tx}" y="${tTop - 12}" font-size="12" font-weight="700" fill="#343a40" text-anchor="middle">${Math.round(T)} °C</text>`;

      // Temperaturprofil eines Zyklus mit Rampen
      const gx0 = 70, gx1 = 560, gy = (v) => 312 - (v - 40) * 1.25;
      const seg = (gx1 - gx0) / 3, ramp = 14;
      let d = `M${gx0},${gy(temps[2])}`;
      PHASES.forEach((p, i) => { d += ` L${gx0 + i * seg + ramp},${gy(p.temp)} L${gx0 + (i + 1) * seg},${gy(p.temp)}`; });
      s += `<path d="${d} L${gx1},312 L${gx0},312 Z" fill="#ffe3e3" opacity="0.55"/>`;
      s += `<path d="${d}" fill="none" stroke="#e03131" stroke-width="2.5" stroke-linejoin="round"/>`;
      s += `<line x1="${gx0}" y1="312" x2="${gx1}" y2="312" stroke="#adb5bd"/>`;
      PHASES.forEach((p, i) => {
        const on = i === phase;
        s += `<text x="${gx0 + (i + 0.5) * seg}" y="${gy(p.temp) - 7}" font-size="12" text-anchor="middle" fill="${on ? "#c92a2a" : "#868e96"}" font-weight="${on ? 700 : 400}">${p.name.split(" ")[0]} · ${p.temp} °C</text>`;
      });
      if (phase >= 0) {
        const cx = gx0 + (phase + t) * seg;
        s += `<circle cx="${cx}" cy="${gy(T)}" r="9" fill="#1c64c4" opacity="0.2"/><circle cx="${cx}" cy="${gy(T)}" r="5.5" fill="#1c64c4" stroke="#fff" stroke-width="2"/>`;
      }
      svg.innerHTML = s;

      const p = PHASES[phase];
      $("#pcr-step-name").textContent = phase === -1 ? "Start" : p.name;
      $("#pcr-text").textContent = phase === -1 ? "Ein Zyklus besteht aus drei Temperaturschritten. Starte die Animation oder gehe schrittweise vor." : p.text;
      $("#pcr-cycle").textContent = st.cycle;
      $("#pcr-temp").textContent = phase === -1 ? "–" : `${Math.round(T)} °C`;
      const done = phase === 2 && t >= 1 ? st.cycle : st.cycle - 1;
      const copies = Math.pow(2, Math.max(0, done));
      $("#pcr-copies").textContent = copies >= 1e6 ? `≈ ${fmt(Math.round(copies / 1e6))} Mio.` : fmt(copies);
    }

    function advancePhase() {
      if (st.phase === 2 || st.phase === -1) {
        if (st.cycle >= MAXC) { anim.pause(); setPlayLabel(); return false; }
        st.cycle += 1; st.phase = 0;
      } else st.phase += 1;
      st.t = 0;
      return true;
    }

    const anim = loop((dt) => {
      st.clock += dt;
      st.t += dt / DUR;
      if (st.t >= 1) {
        st.t = 1;
        st.hold = (st.hold || 0) + dt;
        if (st.hold >= 500) { st.hold = 0; advancePhase(); }
      }
      draw();
    });
    // Hintergrund (dNTPs, Wärme) bewegt sich auch, wenn pausiert
    const idle = loop((dt) => { if (!anim.running) { st.clock += dt; draw(); } });
    if (!prefersReduced) idle.play();

    const setPlayLabel = () => { $("#pcr-play").textContent = anim.running ? "⏸ Pause" : "▶ Start"; };
    $("#pcr-play").addEventListener("click", () => { anim.running ? anim.pause() : anim.play(); setPlayLabel(); });
    let one = null;
    $("#pcr-step").addEventListener("click", () => {
      anim.pause(); setPlayLabel();
      if (one) one.pause();
      if (st.t < 1) st.t = 1; else advancePhase();
      if (prefersReduced) st.t = 1;
      draw();
      if (st.t < 1) {
        one = loop((dt) => { st.t = Math.min(1, st.t + dt / DUR); if (st.t >= 1) one.pause(); });
        one.play();
      }
    });
    $("#pcr-reset").addEventListener("click", () => { anim.pause(); if (one) one.pause(); Object.assign(st, { cycle: 0, phase: -1, t: 1, hold: 0 }); setPlayLabel(); draw(); });
    $("#pcr-speed").addEventListener("change", (e) => { anim.speed = Number(e.target.value); });
    draw();
    return () => { anim.pause(); idle.pause(); if (one) one.pause(); };
  };

  // ===================================================================
  // Gelelektrophorese (Agarose oder SDS-PAGE), Daten aus den Optionen
  // ===================================================================
  A.gel = function (box, opts) {
    const unit = opts.unit || "bp";
    const percents = opts.percents || [1];
    let pct = opts.defaultPercent || percents[0];
    const lanes = opts.lanes || [];
    const RUN_MS = opts.runMs || 9000;
    const LOAD_MS = 600 * Math.max(1, lanes.length);
    let t = 0, stained = true, revealed = false, load = prefersReduced ? 1 : 0, clock = 0;
    const dark = opts.mode === "agarose";

    box.innerHTML = `
      <div class="anim-stage"><svg viewBox="0 0 600 410" id="gel-svg"></svg></div>
      <div class="anim-controls">
        <button class="btn" id="gel-play">▶ Strom an</button>
        <button class="btn secondary" id="gel-reset">Neu beladen</button>
        <label>${esc(opts.percentLabel || "Gelkonzentration")} <select id="gel-pct">${percents.map((p) => `<option value="${p}" ${p === pct ? "selected" : ""}>${String(p).replace(".", ",")} %</option>`).join("")}</select></label>
        <label><input type="checkbox" id="gel-stain" checked> ${esc(opts.stainLabel || "Färbung anzeigen")}</label>
      </div>
      <div class="anim-info">
        <div id="gel-text" class="muted"></div>
        <ol id="gel-legend"></ol>
      </div>`;
    const svg = box.querySelector("#gel-svg");
    const $ = (id) => box.querySelector(id);

    // Beweglichkeit: im Trennbereich [lo, hi] linear in log(Größe), außerhalb gestaucht
    function mobility(size) {
      const [lo, hi] = (opts.ranges || {})[String(pct)] || [100, 10000];
      const x = (Math.log10(hi) - Math.log10(size)) / (Math.log10(hi) - Math.log10(lo));
      const squash = (v) => (v < 0 ? 0.06 * Math.exp(v * 3) : v > 1 ? 1 - 0.04 * Math.exp(-(v - 1) * 3) : 0.06 + 0.9 * v);
      return Math.max(0.02, Math.min(1, squash(x)));
    }

    const GX0 = 110, GX1 = 520, GY0 = 58, GY1 = 372, WELL = 72, TRAVEL = 280;
    const laneW = (GX1 - GX0) / Math.max(1, lanes.length);
    const laneX = (i) => GX0 + laneW * (i + 0.5);
    const bandCol = dark ? [255, 170, 60] : [30, 60, 160];
    const running = () => anim.running;

    function draw() {
      const w = laneW * 0.62;
      let s = `<defs>
        <filter id="gel-glow" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="${dark ? 2.6 : 0.9}" result="b"/><feMerge><feMergeNode in="b"/>${dark ? '<feMergeNode in="b"/>' : ""}<feMergeNode in="SourceGraphic"/></feMerge></filter>
        <linearGradient id="gel-band" x1="0" x2="1"><stop offset="0" stop-color="#fff" stop-opacity="0.35"/><stop offset="0.15" stop-color="#fff" stop-opacity="1"/><stop offset="0.85" stop-color="#fff" stop-opacity="1"/><stop offset="1" stop-color="#fff" stop-opacity="0.35"/></linearGradient>
        <mask id="gel-bandmask" maskContentUnits="objectBoundingBox"><rect width="1" height="1" fill="url(#gel-band)"/></mask>
        <linearGradient id="gel-body" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${dark ? "#26324a" : "#f4f7fb"}"/><stop offset="1" stop-color="${dark ? "#141b28" : "#e3e9f1"}"/></linearGradient>
        <linearGradient id="gel-dye" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#5c7cfa" stop-opacity="0"/><stop offset="1" stop-color="#5c7cfa" stop-opacity="0.75"/></linearGradient>
        <marker id="ga" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#868e96"/></marker>
      </defs>`;
      // Puffertank und Elektroden
      s += `<rect x="${GX0 - 16}" y="${GY0 - 30}" width="${GX1 - GX0 + 32}" height="${GY1 - GY0 + 60}" rx="14" fill="#e7f5ff" stroke="#a5d8ff"/>`;
      s += `<rect x="${GX0}" y="${GY0 - 22}" width="${GX1 - GX0}" height="6" rx="3" fill="#343a40"/><text x="${GX0 - 22}" y="${GY0 - 14}" font-size="15" font-weight="700" text-anchor="end" fill="#343a40">− Kathode</text>`;
      s += `<rect x="${GX0}" y="${GY1 + 16}" width="${GX1 - GX0}" height="6" rx="3" fill="#e03131"/><text x="${GX0 - 22}" y="${GY1 + 24}" font-size="15" font-weight="700" text-anchor="end" fill="#c92a2a">+ Anode</text>`;
      if (running()) for (let k = 0; k < 14; k++) {
        const ph = (clock / 900 + k * 0.37) % 1;
        const bx = GX0 + 12 + ((k * 61) % (GX1 - GX0 - 24));
        s += `<circle cx="${bx}" cy="${GY0 - 22 - ph * 16}" r="${1.4 + (k % 3) * 0.6}" fill="none" stroke="#868e96" opacity="${1 - ph}"/>`;
        s += `<circle cx="${bx + 7}" cy="${GY1 + 16 - ph * 14}" r="${1 + (k % 2) * 0.7}" fill="none" stroke="#fa5252" opacity="${(1 - ph) * 0.8}"/>`;
      }
      // Gel
      s += `<rect x="${GX0}" y="${GY0}" width="${GX1 - GX0}" height="${GY1 - GY0}" rx="6" fill="url(#gel-body)" stroke="#8892a0"/>`;
      s += `<rect x="${GX0 + 6}" y="${GY0 + 4}" width="${GX1 - GX0 - 12}" height="18" rx="6" fill="#fff" opacity="${dark ? 0.04 : 0.5}"/>`;
      s += `<line x1="560" y1="90" x2="560" y2="340" stroke="#868e96" stroke-width="2" marker-end="url(#ga)"/>`;
      s += `<text x="574" y="215" font-size="12" fill="#666" transform="rotate(90 574 215)" text-anchor="middle">Laufrichtung</text>`;

      let lastLabelY = -Infinity;
      lanes.forEach((lane, i) => {
        const x = laneX(i);
        const filled = Math.max(0, Math.min(1, load * lanes.length - i));
        s += `<rect x="${x - w / 2}" y="${WELL - 9}" width="${w}" height="9" rx="1.5" fill="${dark ? "#0b1018" : "#c9d1dc"}" stroke="#8892a0" stroke-width="0.8"/>`;
        if (filled > 0 && t === 0) s += `<rect x="${x - w / 2 + 1}" y="${WELL - 1 - 8 * filled}" width="${w - 2}" height="${8 * filled}" fill="#4c6ef5" opacity="0.75"/>`;
        s += `<text x="${x}" y="${GY0 - 36}" font-size="13" font-weight="700" text-anchor="middle" fill="#343a40">${esc(lane.short || i + 1)}</text>`;
        // Farbstofffront
        if (t > 0) { const dy = WELL + t * TRAVEL; s += `<rect x="${x - w / 2}" y="${dy - 10}" width="${w}" height="10" rx="2" fill="url(#gel-dye)"/>`; }
        if (!stained || t === 0) return;
        (lane.bands || []).forEach((b) => {
          const size = typeof b === "number" ? b : b.size;
          const amount = typeof b === "number" ? 1 : b.amount || 1;
          const y = WELL + 1 + t * TRAVEL * mobility(size);
          const h = 3 + amount * 1.6 + t * 1.2; // Banden werden beim Laufen etwas breiter
          const a = Math.min(1, 0.45 + 0.35 * amount) * Math.min(1, t * 6);
          s += `<rect x="${x - w / 2}" y="${y}" width="${w}" height="${h}" rx="${h / 2}" fill="rgba(${bandCol.join(",")},${a})" filter="url(#gel-glow)"/>`;
          if (lane.marker && t > 0.15 && y - lastLabelY >= 14) {
            lastLabelY = y;
            s += `<text x="${GX0 - 8}" y="${y + 5}" font-size="13" text-anchor="end" fill="#343a40">${fmt(size)} ${unit}</text>`;
          }
        });
      });
      // Pipette beim Beladen
      if (load < 1) {
        const px = GX0 + laneW * (load * lanes.length);
        const dip = Math.sin(((load * lanes.length) % 1) * Math.PI);
        const py = WELL - 70 + dip * 46;
        s += `<g transform="translate(${px} ${py})"><path d="M-7,-60 L7,-60 L5,0 L1,22 L-1,22 L-5,0 Z" fill="#f1f3f5" stroke="#868e96"/><rect x="-9" y="-78" width="18" height="20" rx="4" fill="#4dabf7"/><path d="M-4,-8 L4,-8 L1,20 L-1,20 Z" fill="#4c6ef5" opacity="${1 - dip * 0.8}"/></g>`;
      }
      svg.innerHTML = s;
      $("#gel-text").textContent = load < 1 ? "Die Proben werden mit Ladepuffer in die Taschen pipettiert …"
        : t === 0 ? (opts.startText || "Proben sind in die Taschen geladen. Schalte den Strom ein.")
          : t >= 1 ? (opts.endText || "Lauf beendet. Kleine Moleküle sind am weitesten gewandert.")
            : (opts.runText || "Die negativ geladenen Moleküle wandern zur Anode (+). Kleine Moleküle kommen schneller durch die Gelporen.");
    }

    function legend() {
      $("#gel-legend").innerHTML = lanes.map((l) => {
        const sizes = (l.bands || []).map((b) => fmt(typeof b === "number" ? b : b.size)).join(" + ");
        const hide = l.hidden && !revealed;
        const noBands = !l.marker && !(l.bands || []).length;
        return `<li><b>${esc(l.short || "")}</b> ${esc(l.label)}${l.marker || noBands ? "" : `: ${hide ? `<button class="small-links" style="border:0;background:none;color:var(--accent);cursor:pointer;font:inherit;padding:0" id="gel-reveal">Größe auflösen</button>` : `${sizes} ${unit}`}`}${l.note ? ` <span class="muted">(${esc(l.note)})</span>` : ""}</li>`;
      }).join("");
      const r = $("#gel-reveal");
      if (r) r.addEventListener("click", () => { revealed = true; legend(); });
    }

    const loader = loop((dt) => { load = Math.min(1, load + dt / LOAD_MS); draw(); if (load >= 1) loader.pause(); });
    const anim = loop((dt) => {
      clock += dt;
      if (load < 1) return;
      t = Math.min(1, t + dt / RUN_MS);
      draw();
      if (t >= 1) { anim.pause(); setLabel(); draw(); }
    });
    const setLabel = () => { $("#gel-play").textContent = anim.running ? "⏸ Strom aus" : t >= 1 ? "✓ Fertig" : "▶ Strom an"; };
    $("#gel-play").addEventListener("click", () => {
      if (t >= 1) return;
      if (load < 1) { load = 1; loader.pause(); }
      if (prefersReduced) { t = 1; draw(); setLabel(); return; }
      anim.running ? anim.pause() : anim.play(); setLabel(); draw();
    });
    $("#gel-reset").addEventListener("click", () => { anim.pause(); t = 0; revealed = false; load = prefersReduced ? 1 : 0; legend(); setLabel(); draw(); if (load < 1) loader.play(); });
    $("#gel-pct").addEventListener("change", (e) => { pct = Number(e.target.value); draw(); });
    $("#gel-stain").addEventListener("change", (e) => { stained = e.target.checked; draw(); });
    legend();
    draw();
    if (load < 1) loader.play();
    return () => { anim.pause(); loader.pause(); };
  };

  // ===================================================================
  // Zelle erkunden: auf Organellen klicken
  // ===================================================================
  A.cellExplorer = function (box, opts, topic) {
    const field = opts.field || "cell";
    const items = (topic.items || []).filter((i) => i[field]);
    let diagram = "tier", selected = null;

    box.innerHTML = `
      <div class="toggle" role="group" aria-label="Zelltyp">
        <button data-d="tier" class="on">Tierzelle</button><button data-d="pflanze">Pflanzenzelle</button>
      </div>
      <div class="structure explore" id="cell-box"></div>
      <div id="cell-info" class="feedback"><strong>Klicke auf einen Zellbestandteil.</strong></div>`;
    const $ = (id) => box.querySelector(id);

    function itemFor(part) {
      // Bevorzugt den Eintrag, dessen Skizze zur aktuellen Ansicht passt
      return items.find((i) => i[field].part === part && i[field].diagram === diagram)
        || items.find((i) => i[field].part === part);
    }

    function draw() {
      const cellBox = $("#cell-box");
      cellBox.innerHTML = CellDiagram.render({ diagram, part: selected }, 1.45);
      CellDiagram.after(cellBox.firstElementChild);
      CellDiagram.addHitAreas(cellBox.firstElementChild);
      cellBox.querySelectorAll(".part").forEach((el) => {
        el.addEventListener("click", (e) => {
          e.stopPropagation();
          selected = el.dataset.part;
          draw();
          const it = itemFor(selected);
          $("#cell-info").innerHTML = it
            ? `<strong>${esc(it.name)}</strong>${esc(it.function)}<br><span class="muted">${esc(it.membrane)} · ${esc(it.occurrence)}${it.note ? ` · ${esc(it.note)}` : ""}</span>`
            : `<strong>${esc(selected)}</strong>`;
        });
      });
    }
    box.querySelectorAll(".toggle button").forEach((b) => b.addEventListener("click", () => {
      diagram = b.dataset.d; selected = null;
      box.querySelectorAll(".toggle button").forEach((x) => x.classList.toggle("on", x === b));
      $("#cell-info").innerHTML = "<strong>Klicke auf einen Zellbestandteil.</strong>";
      draw();
    }));
    draw();
    return null;
  };

  // ===================================================================
  // Hilfe: Schritt-Abspieler mit Start/Pause, Schritt, Zurücksetzen.
  // steps: [{ text, ms }], draw(stepIndex, t) zeichnet den Zustand.
  // ===================================================================
  function stepper(box, steps, draw, opts = {}) {
    const st = { i: 0, t: 0, hold: 0 };
    box.insertAdjacentHTML("beforeend", `
      <div class="anim-controls">
        <button class="btn" data-a="play">▶ Start</button>
        <button class="btn secondary" data-a="step">Nächster Schritt</button>
        <button class="btn secondary" data-a="reset">Zurücksetzen</button>
        ${opts.extraControls || ""}
      </div>
      <div class="anim-info">
        <div class="step-dots">${steps.map((_, k) => `<span data-k="${k}"></span>`).join("")}</div>
        <div class="step" data-a="title"></div>
        <div class="muted" data-a="text"></div>
      </div>`);
    const $ = (a) => box.querySelector(`[data-a="${a}"]`);
    const render = () => {
      draw(st.i, st.t);
      const s = steps[st.i];
      $("title").textContent = `${st.i + 1}. ${s.title}`;
      $("text").textContent = s.text;
      box.querySelectorAll(".step-dots span").forEach((d, k) => {
        d.classList.toggle("done", k < st.i || (k === st.i && st.t >= 1));
        d.classList.toggle("now", k === st.i);
      });
    };
    const anim = loop((dt) => {
      if (st.t < 1) { st.t = Math.min(1, st.t + dt / (steps[st.i].ms || 2200)); render(); return; }
      st.hold += dt;
      if (st.hold < 700) return;
      st.hold = 0;
      if (st.i < steps.length - 1) { st.i += 1; st.t = 0; render(); }
      else { anim.pause(); label(); }
    });
    const label = () => { $("play").textContent = anim.running ? "⏸ Pause" : st.i === steps.length - 1 && st.t >= 1 ? "↺ Nochmal" : "▶ Start"; };
    $("play").addEventListener("click", () => {
      if (!anim.running && st.i === steps.length - 1 && st.t >= 1) { st.i = 0; st.t = 0; }
      if (prefersReduced) { st.t = 1; render(); return; }
      anim.running ? anim.pause() : anim.play(); label();
    });
    $("step").addEventListener("click", () => {
      anim.pause();
      if (st.t < 1) st.t = 1;
      else if (st.i < steps.length - 1) { st.i += 1; st.t = prefersReduced ? 1 : 0; }
      render(); label();
      if (st.t < 1) {
        const one = loop((dt) => { st.t = Math.min(1, st.t + dt / (steps[st.i].ms || 2200)); render(); if (st.t >= 1) one.pause(); });
        one.play();
      }
    });
    $("reset").addEventListener("click", () => { anim.pause(); st.i = 0; st.t = 0; st.hold = 0; render(); label(); });
    render();
    return { stop: () => anim.pause(), render, state: st };
  }

  const ease = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
  const lerp = (a, b, t) => a + (b - a) * t;
  // Text mit tiefgestellten Ziffern und hochgestellten Ladungen für SVG
  function chem(str, size = 16) {
    let out = "", shift = 0;
    for (const ch of String(str)) {
      let target = 0, fs = size;
      if (/[0-9]/.test(ch)) { target = size * 0.28; fs = size * 0.7; }
      else if (ch === "+" || ch === "−") { target = -size * 0.45; fs = size * 0.7; }
      out += `<tspan dy="${(target - shift).toFixed(1)}" font-size="${fs.toFixed(1)}">${esc(ch)}</tspan>`;
      shift = target;
    }
    return out;
  }

  // ===================================================================
  // Ladung einer Aminosäure in Abhängigkeit vom pH
  // ===================================================================
  A.phCharge = function (box, opts) {
    const acids = opts.acids || [];
    let cur = acids[0], pH = 7, sweep = null;

    const charge = (g, p) => (g.type === "acid" ? -1 / (1 + Math.pow(10, g.pKa - p)) : 1 / (1 + Math.pow(10, p - g.pKa)));
    const net = (a, p) => a.groups.reduce((s, g) => s + charge(g, p), 0);
    function pI(a) {
      let lo = 0, hi = 14;
      for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2; if (net(a, m) > 0) lo = m; else hi = m; }
      return (lo + hi) / 2;
    }

    box.innerHTML = `
      <div class="toggle" role="group" aria-label="Aminosäure">${acids.map((a, k) => `<button data-k="${k}" class="${k === 0 ? "on" : ""}">${esc(a.name)}</button>`).join("")}</div>
      <div class="anim-stage"><svg viewBox="0 0 600 300" id="ph-svg"></svg></div>
      <div class="anim-controls">
        <label>pH <input type="range" min="0" max="14" step="0.1" value="7" id="ph-range"></label>
        <b id="ph-val" style="min-width:3.5em;font-variant-numeric:tabular-nums"></b>
        <button class="btn secondary" id="ph-sweep">▶ pH 0 → 14 abfahren</button>
      </div>
      <div class="stat-row">
        <div>Nettoladung<b id="ph-net"></b></div>
        <div>Isoelektrischer Punkt<b id="ph-pi"></b></div>
        <div>Im elektrischen Feld<b id="ph-move"></b></div>
      </div>
      <div class="group-list" id="ph-groups"></div>`;
    const $ = (id) => box.querySelector(id);
    const fmt1 = (v) => v.toLocaleString("de-DE", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const fmt2 = (v) => (v > 0.005 ? "+" : v < -0.005 ? "−" : "±") + Math.abs(v).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    function draw() {
      const X = (p) => 60 + (p / 14) * 510, Y = (q) => 150 - q * 55;
      let s = `<rect x="60" y="20" width="510" height="260" fill="#fafbff"/>`;
      for (let q = -2; q <= 2; q++) s += `<line x1="60" x2="570" y1="${Y(q)}" y2="${Y(q)}" stroke="${q === 0 ? "#888" : "#e3e6ef"}" stroke-width="${q === 0 ? 1.4 : 1}"/><text x="50" y="${Y(q) + 4}" font-size="12" text-anchor="end" fill="#555">${q > 0 ? "+" + q : q === 0 ? "0" : "−" + -q}</text>`;
      for (let p = 0; p <= 14; p += 2) s += `<text x="${X(p)}" y="296" font-size="12" text-anchor="middle" fill="#555">${p}</text>`;
      s += `<text x="16" y="150" font-size="12" fill="#555" transform="rotate(-90 16 150)" text-anchor="middle">Nettoladung</text>`;
      // Kurve
      let d = "";
      for (let p = 0; p <= 14.001; p += 0.1) d += `${p === 0 ? "M" : "L"}${X(p).toFixed(1)},${Y(net(cur, p)).toFixed(1)} `;
      s += `<path d="${d}" fill="none" stroke="#7048e8" stroke-width="3"/>`;
      // pKa-Marken und pI
      cur.groups.forEach((g) => { s += `<line x1="${X(g.pKa)}" x2="${X(g.pKa)}" y1="24" y2="276" stroke="#adb5bd" stroke-dasharray="3 4"/><text x="${X(g.pKa) + 3}" y="34" font-size="11" fill="#868e96">pKa ${fmt1(g.pKa)}</text>`; });
      const iso = pI(cur);
      s += `<line x1="${X(iso)}" x2="${X(iso)}" y1="${Y(0) - 8}" y2="${Y(0) + 8}" stroke="#e8590c" stroke-width="3"/><text x="${X(iso)}" y="${Y(0) + 24}" font-size="12" font-weight="700" fill="#e8590c" text-anchor="middle">pI ${fmt1(iso)}</text>`;
      // Cursor
      const q = net(cur, pH);
      s += `<line x1="${X(pH)}" x2="${X(pH)}" y1="20" y2="280" stroke="#1c64c4" stroke-width="2"/><circle cx="${X(pH)}" cy="${Y(q)}" r="8" fill="#1c64c4" stroke="#fff" stroke-width="2"/>`;
      $("#ph-svg").innerHTML = s;
      $("#ph-val").textContent = fmt1(pH);
      $("#ph-net").textContent = fmt2(q);
      $("#ph-pi").textContent = fmt1(iso);
      $("#ph-move").textContent = q > 0.05 ? "→ zur Kathode (−)" : q < -0.05 ? "→ zur Anode (+)" : "bleibt stehen";
      $("#ph-groups").innerHTML = cur.groups.map((g) => {
        const prot = g.type === "acid" ? 1 / (1 + Math.pow(10, pH - g.pKa)) : 1 / (1 + Math.pow(10, pH - g.pKa));
        const pct = Math.round(prot * 100);
        const form = prot >= 0.5 ? g.protonated : g.deprotonated;
        return `<div class="group-card"><div><b>${esc(g.label)}</b> <span class="muted">pKa ${fmt1(g.pKa)}</span></div>
          <div class="form">${esc(form)}</div>
          <div class="bar"><span style="width:${pct}%"></span></div>
          <div class="muted small">${pct} % protoniert (${esc(g.protonated)}), ${100 - pct} % deprotoniert (${esc(g.deprotonated)})</div></div>`;
      }).join("");
    }

    $("#ph-range").addEventListener("input", (e) => { pH = Number(e.target.value); if (sweep) { sweep.pause(); sweep = null; } draw(); });
    box.querySelectorAll(".toggle button").forEach((b) => b.addEventListener("click", () => {
      cur = acids[Number(b.dataset.k)];
      box.querySelectorAll(".toggle button").forEach((x) => x.classList.toggle("on", x === b));
      draw();
    }));
    $("#ph-sweep").addEventListener("click", () => {
      if (sweep) { sweep.pause(); sweep = null; return; }
      pH = 0;
      sweep = loop((dt) => {
        pH = Math.min(14, pH + dt / 700);
        $("#ph-range").value = pH;
        draw();
        if (pH >= 14 && sweep) { sweep.pause(); sweep = null; }
      });
      sweep.play();
    });
    draw();
    return () => { if (sweep) sweep.pause(); };
  };

  // ===================================================================
  // Peptidbindung: Kondensation zweier Aminosäuren
  // ===================================================================
  A.peptide = function (box, opts) {
    const pairs = opts.pairs || [{ a: { name: "Glycin", r: "H" }, b: { name: "Alanin", r: "CH3" } }];
    let pair = pairs[0];
    box.innerHTML = `
      <div class="toggle" role="group" aria-label="Aminosäuren">${pairs.map((p, k) => `<button data-k="${k}" class="${k === 0 ? "on" : ""}">${esc(p.a.name)} + ${esc(p.b.name)}</button>`).join("")}</div>
      <div class="anim-stage"><svg viewBox="0 0 640 300" id="pep-svg"></svg></div>`;
    const svg = box.querySelector("#pep-svg");
    const steps = [
      { title: "Zwei Aminosäuren", text: "Die Carboxylgruppe der ersten Aminosäure trifft auf die Aminogruppe der zweiten.", ms: 1800 },
      { title: "Reaktive Gruppen", text: "Die OH-Gruppe der Carboxylgruppe und ein H-Atom der Aminogruppe werden abgespalten.", ms: 1600 },
      { title: "Kondensation", text: "Dabei entsteht Wasser (H₂O). Die Reaktion heißt deshalb Kondensation.", ms: 2000 },
      { title: "Peptidbindung", text: "Zwischen C und N entsteht die Peptidbindung (Amidbindung). Sie ist planar und wegen Mesomerie teilweise doppelt.", ms: 1800 },
      { title: "Dipeptid", text: "Das Dipeptid hat ein freies N-Terminus (links) und ein freies C-Terminus (rechts). An beiden Enden kann die Kette weiterwachsen.", ms: 1500 }
    ];
    const T = (x, y, str, extra = "") => `<text x="${x}" y="${y}" font-size="18" font-weight="700" text-anchor="middle" fill="#1b1b1b" ${extra}>${chem(str, 18)}</text>`;
    const L = (x1, y1, x2, y2, extra = "") => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#1b1b1b" stroke-width="2" stroke-linecap="round" ${extra}/>`;

    function aminoAcid(x, r, opts2) {
      // x = Lage des α-C, y = 150. opts2: { leftLabel, rightOH, hideOH, hideH, hiOH, hiH }
      let s = "";
      s += T(x, 156, "C");
      s += T(x, 96, "H") + L(x, 104, x, 138);
      s += T(x, 216, r) + L(x, 162, x, 196);
      // Aminogruppe links
      s += L(x - 14, 150, x - 50, 150);
      if (opts2.amineFull) s += T(x - 72, 156, "H2N");
      else {
        s += T(x - 62, 156, "N") + T(x - 62, 98, "H") + L(x - 62, 106, x - 62, 138);
        if (!opts2.hideH) s += `<g opacity="${opts2.hOpacity ?? 1}">${opts2.hiH ? `<circle cx="${x - 106}" cy="150" r="17" fill="#ffe3e3"/>` : ""}${T(x - 106, 156, "H")}${L(x - 96, 150, x - 74, 150)}</g>`;
      }
      // Carboxylgruppe rechts
      s += L(x + 14, 150, x + 52, 150);
      s += T(x + 64, 156, "C");
      s += T(x + 64, 92, "O") + L(x + 60, 104, x + 60, 138) + L(x + 68, 104, x + 68, 138);
      if (!opts2.hideOH) s += `<g opacity="${opts2.ohOpacity ?? 1}">${opts2.hiOH ? `<ellipse cx="${x + 118}" cy="150" rx="24" ry="17" fill="#ffe3e3"/>` : ""}${L(x + 76, 150, x + 100, 150)}${T(x + 120, 156, "OH")}</g>`;
      return s;
    }

    function draw(i, t) {
      const e = ease(t);
      const r1 = pair.a.r, r2 = pair.b.r;
      let s = "";
      const x1 = 140;
      let x2;
      if (i === 0) x2 = lerp(520, 400, e);
      else if (i <= 2) x2 = 400;
      else x2 = lerp(400, x1 + 64 + 62 + 62 - 0, i === 3 ? e : 1); // N rückt an das Carbonyl-C
      const hi = i >= 1;
      const leaving = i === 2 ? e : i > 2 ? 1 : 0;
      s += aminoAcid(x1, r1, { amineFull: true, hiOH: hi && i < 3, ohOpacity: 1 - leaving, hideOH: i > 2 });
      s += aminoAcid(x2, r2, { amineFull: false, hiH: hi && i < 3, hOpacity: 1 - leaving, hideH: i > 2 });
      // Wasser
      if (i === 2) {
        const wx = lerp((x1 + 120 + x2 - 106) / 2, 320, e), wy = lerp(150, 260, e);
        s += `<g opacity="${Math.min(1, e * 2)}"><circle cx="${wx}" cy="${wy - 6}" r="26" fill="#d0ebff"/>${T(wx, wy, "H2O", 'fill="#1c64c4"')}</g>`;
      }
      if (i >= 3) {
        s += `<g opacity="${i === 3 ? Math.max(0, 1 - e) : 0}"><circle cx="320" cy="254" r="26" fill="#d0ebff"/>${T(320, 260, "H2O", 'fill="#1c64c4"')}</g>`;
        // neue Bindung C–N
        const cx = x1 + 64, nx = x2 - 62;
        s += L(cx + 12, 150, nx - 12, 150, `stroke="#e8590c" stroke-width="3" opacity="${i === 3 ? e : 1}"`);
        if (i >= 3) {
          const op = i === 3 ? e : 1;
          s += `<rect x="${cx - 22}" y="70" width="${nx - cx + 44}" height="98" rx="10" fill="none" stroke="#e8590c" stroke-width="2" stroke-dasharray="6 5" opacity="${op}"/>`;
          s += `<text x="${(cx + nx) / 2}" y="60" font-size="14" font-weight="700" fill="#e8590c" text-anchor="middle" opacity="${op}">Peptidbindung</text>`;
        }
        if (i === 4) {
          s += `<text x="${x1 - 72}" y="250" font-size="13" fill="#555" text-anchor="middle" opacity="${e}">N-Terminus</text>`;
          s += `<text x="${x2 + 120}" y="250" font-size="13" fill="#555" text-anchor="middle" opacity="${e}">C-Terminus</text>`;
        }
      }
      s += `<text x="${x1}" y="285" font-size="13" fill="#555" text-anchor="middle">${esc(pair.a.name)}</text>`;
      s += `<text x="${x2}" y="285" font-size="13" fill="#555" text-anchor="middle">${esc(pair.b.name)}</text>`;
      svg.innerHTML = s;
    }
    const player = stepper(box, steps, draw);
    box.querySelectorAll(".toggle button").forEach((b) => b.addEventListener("click", () => {
      pair = pairs[Number(b.dataset.k)];
      box.querySelectorAll(".toggle button").forEach((x) => x.classList.toggle("on", x === b));
      player.render();
    }));
    return player.stop;
  };

  // ===================================================================
  // Translation am Ribosom
  // ===================================================================
  const CODE = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
  const THREE = { A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", Q: "Gln", E: "Glu", G: "Gly", H: "His", I: "Ile", L: "Leu", K: "Lys", M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val", "*": "Stopp" };
  const AA_COLORS = { A: "#f59f00", G: "#f59f00", V: "#f59f00", L: "#f59f00", I: "#f59f00", M: "#f59f00", P: "#f59f00", F: "#ae3ec9", Y: "#ae3ec9", W: "#ae3ec9", S: "#2b8a3e", T: "#2b8a3e", C: "#2b8a3e", N: "#2b8a3e", Q: "#2b8a3e", K: "#1c7ed6", R: "#1c7ed6", H: "#1c7ed6", D: "#e03131", E: "#e03131" };
  const translate = (codon) => {
    const idx = (b) => "UCAG".indexOf(b);
    const [a, b, c] = codon.split("").map(idx);
    return a < 0 || b < 0 || c < 0 ? "?" : CODE[16 * a + 4 * b + c];
  };
  const PAIR = { A: "U", U: "A", G: "C", C: "G" };

  A.translation = function (box, opts) {
    let mrna = (opts.mrna || "GCAUGGCUUCAUGGAAAGGCUAAGC").toUpperCase();
    box.innerHTML = `
      <div class="anim-controls" style="margin-top:0">
        <label>mRNA (5′→3′) <input id="tr-in" value="${esc(mrna)}" maxlength="60" spellcheck="false" style="font:inherit;font-family:ui-monospace,Menlo,monospace;padding:8px 10px;border-radius:10px;border:1px solid var(--border);background:var(--surface);color:var(--text);width:min(420px,80vw)"></label>
        <button class="btn secondary" id="tr-rand">Zufällige mRNA</button>
      </div>
      <div class="anim-stage"><svg viewBox="0 0 640 300" id="tr-svg"></svg></div>`;
    const svg = box.querySelector("#tr-svg");

    let codons = [], start = 0, steps = [];
    function build() {
      mrna = mrna.replace(/T/g, "U").replace(/[^ACGU]/g, "");
      start = mrna.indexOf("AUG");
      codons = [];
      if (start >= 0) {
        for (let k = start; k + 3 <= mrna.length; k += 3) {
          const c = mrna.slice(k, k + 3);
          codons.push(c);
          if (translate(c) === "*") break;
        }
      }
      steps = [{ title: "Initiation", text: start >= 0 ? "Die kleine Ribosomen-Untereinheit sucht das Startcodon AUG. Die Initiator-tRNA mit Methionin bindet, dann kommt die große Untereinheit dazu." : "Kein Startcodon AUG gefunden. Ohne AUG beginnt keine Translation.", ms: 2000 }];
      codons.slice(1).forEach((c, k) => {
        const aa = translate(c);
        steps.push(aa === "*"
          ? { title: `Stoppcodon ${c}`, text: "Ein Stoppcodon wird von keinem tRNA erkannt. Ein Release-Faktor bindet, die Polypeptidkette wird freigesetzt.", ms: 2200 }
          : { title: `Codon ${c} → ${THREE[aa]}`, text: `Die tRNA mit dem Anticodon ${c.split("").map((b) => PAIR[b]).join("")} bringt ${THREE[aa]}. Die Peptidyltransferase verknüpft es mit der Kette, dann rückt das Ribosom ein Codon weiter.`, ms: 2000 });
      });
      if (codons.length && translate(codons[codons.length - 1]) !== "*") steps.push({ title: "Ende der mRNA", text: "Die mRNA endet ohne Stoppcodon. In der Zelle würde so ein Fehler erkannt und abgebaut.", ms: 1500 });
    }

    const BW = 17; // Breite einer Base
    function draw(i, t) {
      const e = ease(t);
      const nShown = mrna.length;
      // mRNA so verschieben, dass das aktuelle Codon mittig unter dem Ribosom liegt
      const curCodon = Math.min(i, codons.length - 1);
      const startX = start >= 0 ? start : 0;
      const targetOff = 320 - (startX + curCodon * 3 + 1.5) * BW;
      const prevOff = 320 - (startX + Math.max(0, curCodon - 1) * 3 + 1.5) * BW;
      const off = i === 0 ? targetOff : lerp(prevOff, targetOff, Math.min(1, e * 1.6));
      let s = `<defs><clipPath id="trclip"><rect x="0" y="0" width="640" height="300"/></clipPath></defs><g clip-path="url(#trclip)">`;
      // mRNA
      s += `<line x1="${off - 10}" y1="232" x2="${off + nShown * BW + 10}" y2="232" stroke="#adb5bd" stroke-width="2"/>`;
      for (let k = 0; k < nShown; k++) {
        const b = mrna[k];
        const inFrame = start >= 0 && k >= start && k < start + codons.length * 3;
        const codonIdx = Math.floor((k - start) / 3);
        const col = { A: "#e03131", U: "#f08c00", G: "#2f9e44", C: "#1c7ed6" }[b];
        s += `<rect x="${off + k * BW + 1}" y="236" width="${BW - 2}" height="22" rx="3" fill="${col}" opacity="${inFrame && codonIdx <= curCodon ? 1 : 0.55}"/>`;
        s += `<text x="${off + k * BW + BW / 2}" y="252" font-size="12" font-weight="700" fill="#fff" text-anchor="middle">${b}</text>`;
        if (inFrame && (k - start) % 3 === 0) s += `<line x1="${off + k * BW}" y1="262" x2="${off + k * BW + 3 * BW}" y2="262" stroke="#868e96" stroke-width="1.5"/>`;
      }
      s += `<text x="${off - 16}" y="252" font-size="12" fill="#555" text-anchor="end">5′</text><text x="${off + nShown * BW + 16}" y="252" font-size="12" fill="#555">3′</text>`;
      s += "</g>";
      // Ribosom
      s += `<ellipse cx="320" cy="244" rx="72" ry="26" fill="#91a7ff" opacity="0.55"/>`;
      s += `<ellipse cx="320" cy="178" rx="96" ry="52" fill="#748ffc" opacity="0.45"/>`;
      s += `<text x="424" y="150" font-size="12" fill="#364fc7">Ribosom</text>`;
      if (start < 0) { svg.innerHTML = s; return; }
      // wachsende Kette (über dem Ribosom nach links)
      const chain = codons.slice(0, curCodon + 1).map(translate).filter((a) => a !== "*");
      const isStop = translate(codons[curCodon]) === "*";
      const released = isStop ? e : 0;
      chain.forEach((aa, k) => {
        const fromEnd = chain.length - 1 - k;
        const newest = fromEnd === 0 && !isStop && i > 0;
        let cx = 320 - fromEnd * 32, cy = 150 - Math.min(fromEnd, 6) * 14;
        if (newest) { cy = lerp(60, 150, Math.min(1, e * 1.5)); }
        cx -= released * 40; cy -= released * 110;
        if (k > 0) {
          const px = 320 - (fromEnd + 1) * 32 - released * 40, py = 150 - Math.min(fromEnd + 1, 6) * 14 - released * 110;
          s += `<line x1="${px}" y1="${py}" x2="${cx}" y2="${cy}" stroke="#495057" stroke-width="3" opacity="${newest ? Math.min(1, e * 1.5) : 1}"/>`;
        }
        s += `<circle cx="${cx}" cy="${cy}" r="15" fill="${AA_COLORS[aa] || "#868e96"}"/><text x="${cx}" y="${cy + 4}" font-size="10" font-weight="700" fill="#fff" text-anchor="middle">${THREE[aa]}</text>`;
      });
      // tRNA mit Anticodon über dem aktuellen Codon
      if (!isStop) {
        const c = codons[curCodon];
        const ty = i === 0 ? 0 : lerp(-90, 0, Math.min(1, e * 1.5));
        s += `<g transform="translate(0 ${ty})" opacity="${i === 0 ? 1 : Math.min(1, e * 2)}"><path d="M296 170 L296 222 L344 222 L344 170 Z" fill="#ffd8a8" stroke="#e8590c" stroke-width="1.5"/>`;
        s += `<text x="320" y="216" font-size="13" font-weight="700" fill="#d9480f" text-anchor="middle" font-family="ui-monospace,Menlo,monospace">${c.split("").map((b) => PAIR[b]).join("")}</text><text x="320" y="190" font-size="10" fill="#d9480f" text-anchor="middle">tRNA</text></g>`;
      } else {
        s += `<rect x="296" y="182" width="48" height="40" rx="8" fill="#ffc9c9" stroke="#c92a2a" opacity="${e}"/><text x="320" y="207" font-size="11" fill="#c92a2a" text-anchor="middle" opacity="${e}">RF</text>`;
      }
      s += `<text x="16" y="292" font-size="13" fill="#555">Kette: ${chain.map((a) => THREE[a]).join("–") || "–"}</text>`;
      svg.innerHTML = s;
    }

    let player;
    function restart() {
      build();
      box.querySelectorAll(".anim-controls").forEach((c, k) => { if (k > 0) c.remove(); });
      box.querySelectorAll(".anim-info").forEach((c) => c.remove());
      if (player) player.stop();
      player = stepper(box, steps, draw);
    }
    box.querySelector("#tr-in").addEventListener("change", (e) => { mrna = e.target.value.toUpperCase(); e.target.value = mrna.replace(/T/g, "U").replace(/[^ACGU]/g, ""); restart(); });
    box.querySelector("#tr-rand").addEventListener("click", () => {
      const sense = "ACGU";
      let body = "";
      const n = 4 + Math.floor(Math.random() * 4);
      for (let k = 0; k < n; k++) {
        let c;
        do { c = Array.from({ length: 3 }, () => sense[Math.floor(Math.random() * 4)]).join(""); } while (translate(c) === "*");
        body += c;
      }
      mrna = "GC" + "AUG" + body + ["UAA", "UAG", "UGA"][Math.floor(Math.random() * 3)] + "GC";
      box.querySelector("#tr-in").value = mrna;
      restart();
    });
    restart();
    return () => player && player.stop();
  };

  // ===================================================================
  // Sekretorischer Weg in der Tierzelle
  // ===================================================================
  A.secretory = function (box) {
    box.innerHTML = `<div class="structure" id="sec-box" style="margin-bottom:0"></div>`;
    const cellBox = box.querySelector("#sec-box");
    cellBox.innerHTML = CellDiagram.render({ diagram: "tier" }, 1.45);
    const svgEl = cellBox.firstElementChild;
    svgEl.setAttribute("viewBox", "0 0 430 300");
    const layer = document.createElementNS("http://www.w3.org/2000/svg", "g");
    svgEl.appendChild(layer);
    const steps = [
      { part: "kern", from: [160, 150], to: [212, 146], obj: "mrna", title: "Transkription", text: "Im Zellkern wird das Gen in mRNA umgeschrieben. Die mRNA verlässt den Kern durch eine Kernpore." },
      { part: "rer", from: [212, 146], to: [226, 124], obj: "protein", title: "Translation am rauen ER", text: "Ribosomen am rauen ER übersetzen die mRNA. Das Protein wird dabei direkt in das ER-Lumen eingeschleust und gefaltet." },
      { part: "rer", from: [226, 124], to: [262, 170], obj: "vesicle", title: "Transportvesikel", text: "Ein Vesikel schnürt sich vom ER ab und bringt das Protein zur cis-Seite des Golgi-Apparats." },
      { part: "golgi", from: [262, 170], to: [322, 166], obj: "vesicle", title: "Golgi-Apparat", text: "Im Golgi-Apparat wird das Protein modifiziert (z. B. glykosyliert) und sortiert. Es verlässt ihn an der trans-Seite." },
      { part: "golgi", from: [322, 166], to: [372, 198], obj: "vesicle", title: "Sekretorisches Vesikel", text: "Ein sekretorisches Vesikel transportiert das fertige Protein zur Zellmembran." },
      { part: "membran", from: [372, 198], to: [372, 198], obj: "release", title: "Exozytose", text: "Das Vesikel verschmilzt mit der Zellmembran und gibt das Protein nach außen ab, z. B. Insulin aus β-Zellen des Pankreas." }
    ].map((s) => Object.assign({ ms: 2300 }, s));

    function draw(i, t) {
      const s = steps[i];
      const e = ease(t);
      svgEl.querySelectorAll(".part").forEach((p) => p.classList.toggle("hl", p.dataset.part === s.part));
      const x = lerp(s.from[0], s.to[0], e), y = lerp(s.from[1], s.to[1], e);
      let g = "";
      // Spur der bisherigen Strecke
      const pts = steps.slice(0, i + 1).map((st, k) => (k < i ? st.to : [x, y]));
      g += `<polyline points="${[steps[0].from].concat(pts).map((p) => p.join(",")).join(" ")}" fill="none" stroke="#1c64c4" stroke-width="2" stroke-dasharray="4 5" opacity="0.6"/>`;
      if (s.obj === "mrna") g += `<path d="M${x - 10},${y} q3,-6 6,0 t6,0 t6,0" fill="none" stroke="#e03131" stroke-width="3" stroke-linecap="round"/>`;
      if (s.obj === "protein") g += `<circle cx="${x}" cy="${y}" r="${3 + 3 * e}" fill="#1c64c4"/>`;
      if (s.obj === "vesicle") g += `<circle cx="${x}" cy="${y}" r="10" fill="#e7f5ff" stroke="#1c64c4" stroke-width="2"/><circle cx="${x}" cy="${y}" r="5" fill="#1c64c4"/>`;
      if (s.obj === "release") {
        g += `<circle cx="${x + 6 * e}" cy="${y + 2 * e}" r="${10 * (1 - e) + 0.01}" fill="#e7f5ff" stroke="#1c64c4" stroke-width="2" opacity="${1 - e}"/>`;
        [[1, 0.2], [0.8, 1], [0.9, -0.8]].forEach(([dx, dy]) => { g += `<circle cx="${x + 40 * e * dx}" cy="${y + 30 * e * dy}" r="4" fill="#1c64c4" opacity="${0.3 + 0.7 * e}"/>`; });
        g += `<text x="${x + 18}" y="${y + 52}" font-size="11" fill="#1c64c4" opacity="${e}">außen</text>`;
      }
      layer.innerHTML = g;
    }
    const player = stepper(box, steps, draw);
    return player.stop;
  };

  // ===================================================================
  // Mitose einer Tierzelle
  // ===================================================================
  A.mitosis = function (box) {
    box.innerHTML = `<div class="anim-stage"><svg viewBox="0 0 600 320" id="mit-svg"></svg></div>`;
    const svg = box.querySelector("#mit-svg");
    const steps = [
      { title: "Interphase", text: "In der S-Phase wurde die DNA verdoppelt. Das Chromatin ist noch locker, die Kernhülle intakt. Auch das Zentrosom hat sich verdoppelt.", ms: 1800 },
      { title: "Prophase", text: "Das Chromatin kondensiert zu sichtbaren Chromosomen aus je zwei Schwesterchromatiden, die am Centromer zusammenhängen. Die Zentrosomen wandern zu den Polen, der Spindelapparat entsteht.", ms: 2600 },
      { title: "Prometaphase", text: "Die Kernhülle zerfällt. Spindelfasern (Mikrotubuli) heften sich an die Kinetochore der Centromere.", ms: 2200 },
      { title: "Metaphase", text: "Die Chromosomen ordnen sich in der Äquatorialebene an. Die beiden Schwesterchromatiden sind mit entgegengesetzten Polen verbunden.", ms: 2400 },
      { title: "Anaphase", text: "Die Schwesterchromatiden werden getrennt und von den kürzer werdenden Spindelfasern zu den Polen gezogen.", ms: 2600 },
      { title: "Telophase und Zytokinese", text: "An beiden Polen bilden sich neue Kernhüllen, die Chromosomen entspiralisieren. Ein Aktin-Ring schnürt die Zelle durch: Es entstehen zwei genetisch identische Tochterzellen.", ms: 2800 }
    ];
    const CX = 300, CY = 160;
    const CHR = [
      { L: 60, col: "#e03131", p: [262, 128, -0.5], y: 66 },
      { L: 60, col: "#1c7ed6", p: [338, 138, 0.6], y: 134 },
      { L: 38, col: "#f08c00", p: [278, 196, 1.0], y: 194 },
      { L: 38, col: "#7048e8", p: [326, 192, -0.8], y: 244 }
    ];
    const clamp = (v) => Math.max(0, Math.min(1, v));
    // Chromatid als gebogener Strich: Mitte (x, y), Länge L, Biegung bow (positiv = Mitte nach rechts)
    const chromatid = (x, y, L, bow, col, op) => `<path d="M${(x).toFixed(1)},${(y - L / 2).toFixed(1)} Q${(x + bow).toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${(y + L / 2).toFixed(1)}" fill="none" stroke="${col}" stroke-width="9" stroke-linecap="round" opacity="${op}"/>`;
    function chromatin(cx, cy, r, op, seed) {
      let s = "";
      for (let k = 0; k < 7; k++) {
        const a = seed + k * 0.9, x = cx + Math.cos(a) * r * 0.45, y = cy + Math.sin(a * 1.3) * r * 0.4;
        s += `<path d="M${x - 16},${y} q6,-10 12,0 t12,0 t12,0" fill="none" stroke="${CHR[k % 4].col}" stroke-width="2.5" stroke-linecap="round" opacity="${op * 0.7}"/>`;
      }
      return s;
    }
    function cellPath(pinch) {
      const pts = [];
      for (let k = 0; k < 96; k++) {
        const a = (k / 96) * Math.PI * 2, x = Math.cos(a) * 250, y0 = Math.sin(a) * 135;
        const y = y0 * (1 - 0.9 * pinch * Math.exp(-(x * x) / (2 * 55 * 55)));
        pts.push(`${(CX + x).toFixed(1)},${(CY + y).toFixed(1)}`);
      }
      return `M${pts.join(" L")} Z`;
    }

    function draw(i, t) {
      const P = i + ease(t); // Fortschritt 0 … 6
      const cond = clamp(P - 1);                // Kondensation (Prophase)
      const env = 1 - clamp((P - 2) * 1.4);     // alte Kernhülle
      const spindle = clamp((P - 1.3) * 1.2);
      const meta = clamp(P - 3);                // Weg zur Äquatorialebene
      const ana = clamp(P - 4);
      const telo = clamp(P - 5);
      const poleL = [lerp(CX - 10, 60, clamp(P - 1)), lerp(CY - 104, CY, clamp(P - 1))];
      const poleR = [lerp(CX + 10, 540, clamp(P - 1)), lerp(CY - 104, CY, clamp(P - 1))];
      let s = `<defs><radialGradient id="mit-cyto" cx="50%" cy="40%"><stop offset="0" stop-color="#fff9db"/><stop offset="1" stop-color="#ffec99"/></radialGradient>
        <filter id="mit-sh"><feDropShadow dx="0" dy="2" stdDeviation="2.5" flood-opacity="0.2"/></filter></defs>`;
      s += `<path d="${cellPath(telo)}" fill="url(#mit-cyto)" stroke="#f59f00" stroke-width="3" filter="url(#mit-sh)"/>`;
      // Kern (Interphase / Prophase)
      if (env > 0) {
        s += `<circle cx="${CX}" cy="${CY}" r="92" fill="#e5dbff" fill-opacity="${0.75 * env}" stroke="#7950f2" stroke-width="3" stroke-dasharray="${P > 2 ? "10 8" : "none"}" opacity="${env}"/>`;
        s += chromatin(CX, CY, 92, (1 - cond) * env, 0.3);
        s += `<circle cx="${CX + 30}" cy="${CY - 26}" r="16" fill="#9775fa" opacity="${0.6 * (1 - cond)}"/>`;
      }
      // Spindelfasern
      if (spindle > 0) {
        s += `<g stroke="#adb5bd" stroke-width="1.5" opacity="${spindle * (1 - telo)}">`;
        for (let k = -3; k <= 3; k++) s += `<path d="M${poleL[0]},${poleL[1]} Q${CX},${CY + k * 34} ${poleR[0]},${poleR[1]}" fill="none"/>`;
        s += "</g>";
      }
      // Chromosomen
      CHR.forEach((c, k) => {
        if (cond <= 0) return;
        const op = cond * (1 - telo);
        const mx = lerp(c.p[0], CX, meta), my = lerp(c.p[1], c.y + (CY - 160), meta);
        const rot = lerp(c.p[2], 0, meta);
        if (ana <= 0) {
          // Fasern zu den Kinetochoren
          if (P > 2.2) {
            const fo = clamp((P - 2.2) * 1.5) * 0.9;
            s += `<line x1="${poleL[0]}" y1="${poleL[1]}" x2="${mx - 6}" y2="${my}" stroke="#495057" stroke-width="1.6" opacity="${fo}"/><line x1="${poleR[0]}" y1="${poleR[1]}" x2="${mx + 6}" y2="${my}" stroke="#495057" stroke-width="1.6" opacity="${fo}"/>`;
          }
          s += `<g transform="rotate(${(rot * 57.3).toFixed(1)} ${mx.toFixed(1)} ${my.toFixed(1)})">${chromatid(mx - 6, my, c.L * (0.6 + 0.4 * cond), 6, c.col, op)}${chromatid(mx + 6, my, c.L * (0.6 + 0.4 * cond), -6, c.col, op)}<circle cx="${mx}" cy="${my}" r="4.5" fill="#212529" opacity="${op}"/></g>`;
        } else {
          [-1, 1].forEach((dir) => {
            const x = lerp(CX + dir * 6, CX + dir * 165, ana), y = lerp(my, CY + (my - CY) * 0.45, ana);
            const pole = dir < 0 ? poleL : poleR;
            if (telo < 0.5) s += `<line x1="${pole[0]}" y1="${pole[1]}" x2="${x}" y2="${y}" stroke="#495057" stroke-width="1.6" opacity="${0.9 * (1 - telo * 2)}"/>`;
            const bow = lerp(-dir * 6, dir * 16, ana);
            s += chromatid(x, y, c.L * (1 - 0.15 * ana), bow, c.col, op);
            s += `<circle cx="${x + bow / 2}" cy="${y}" r="3.5" fill="#212529" opacity="${op}"/>`;
          });
        }
      });
      // Tochterkerne
      if (telo > 0) [CX - 170, CX + 170].forEach((x, k) => {
        s += `<circle cx="${x}" cy="${CY}" r="${lerp(30, 58, telo)}" fill="#e5dbff" fill-opacity="${0.75 * telo}" stroke="#7950f2" stroke-width="2.5" opacity="${telo}"/>`;
        s += chromatin(x, CY, 58, telo, k * 2);
      });
      // Zentrosomen
      [poleL, poleR].forEach(([x, y]) => {
        s += `<g transform="translate(${x} ${y})"><circle r="11" fill="#ffd8a8" opacity="0.8"/><rect x="-6" y="-2.5" width="12" height="5" rx="2" fill="#e8590c"/><rect x="-2.5" y="-6" width="5" height="12" rx="2" fill="#e8590c"/></g>`;
      });
      // Äquatorialebene
      if (meta > 0 && ana < 1) s += `<line x1="${CX}" y1="26" x2="${CX}" y2="294" stroke="#7048e8" stroke-dasharray="4 6" opacity="${0.6 * meta * (1 - ana)}"/><text x="${CX + 8}" y="304" font-size="12" fill="#7048e8" opacity="${meta * (1 - ana)}">Äquatorialebene</text>`;
      if (P < 1.2) s += `<text x="${CX - 20}" y="${CY - 112}" font-size="12" fill="#e8590c" text-anchor="end" opacity="${1 - clamp((P - 0.8) * 3)}">Zentrosomen</text>`;
      svg.innerHTML = s;
    }
    const player = stepper(box, steps, draw);
    return player.stop;
  };

  // ===================================================================
  // DNA-Replikation an der Replikationsgabel
  // ===================================================================
  A.replication = function (box) {
    box.innerHTML = `<div class="anim-stage"><svg viewBox="0 0 640 300" id="rep-svg"></svg></div>`;
    const svg = box.querySelector("#rep-svg");
    const steps = [
      { title: "Helikase öffnet die Doppelhelix", text: "Am Replikationsursprung trennt die Helikase die beiden Stränge unter ATP-Verbrauch. Einzelstrang-bindende Proteine (SSB) halten sie offen.", ms: 2400 },
      { title: "Primase setzt RNA-Primer", text: "DNA-Polymerasen brauchen ein freies 3′-OH-Ende. Die Primase legt deshalb kurze RNA-Primer (rosa) an beide Matrizenstränge.", ms: 2000 },
      { title: "Leitstrang: kontinuierlich", text: "Die DNA-Polymerase III verlängert den Primer in 5′→3′-Richtung, also in Richtung der Gabel. Der Leitstrang wächst ohne Unterbrechung mit.", ms: 2600 },
      { title: "Folgestrang: Okazaki-Fragmente", text: "Am anderen Strang zeigt 5′→3′ von der Gabel weg. Die Polymerase muss immer wieder neu ansetzen: Es entstehen kurze Okazaki-Fragmente.", ms: 3000 },
      { title: "Primer ersetzen, Lücken schließen", text: "Die DNA-Polymerase I tauscht die RNA-Primer gegen DNA aus, die DNA-Ligase verknüpft die Fragmente. Ergebnis: zwei Doppelstränge aus je einem alten und einem neuen Strang (semikonservativ).", ms: 2600 }
    ];
    const clamp = (v) => Math.max(0, Math.min(1, v));
    const YT = 92, YB = 208, YN_T = 112, YN_B = 188, XL = 30, XR = 620;
    function fork(P) {
      if (P < 1) return lerp(170, 300, P);
      if (P < 2) return 300;
      if (P < 3) return lerp(300, 420, P - 2);
      if (P < 4) return lerp(420, 540, P - 3);
      return 540;
    }
    const PL = 22; // Primerlänge
    // Okazaki-Fragmente: Primer bei px (rechtes Ende), erscheinen bei a, wachsen [g0,g1] nach links bis to
    const FR = [{ px: 232, a: 1.2, g0: 2.05, g1: 2.85, to: XL + 4 }, { px: 352, a: 3.0, g0: 3.1, g1: 3.6, to: 232 }, { px: 472, a: 3.65, g0: 3.7, g1: 3.98, to: 352 }];
    const T = (x, y, s, extra = "") => `<text x="${x}" y="${y}" font-size="12" fill="#495057" ${extra}>${s}</text>`;
    const seg = (x1, y1, x2, y2, col, w = 6, op = 1) => `<line x1="${x1.toFixed(1)}" y1="${y1}" x2="${x2.toFixed(1)}" y2="${y2}" stroke="${col}" stroke-width="${w}" stroke-linecap="round" opacity="${op}"/>`;
    const rungs = (xa, xb, y1, y2, op = 0.5) => { let s = ""; for (let x = Math.ceil(xa / 12) * 12; x <= xb; x += 12) s += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#ced4da" stroke-width="2" opacity="${op}"/>`; return s; };
    const blob = (x, y, rx, ry, col, label, lc = "#fff") => `<g filter="url(#rep-sh)"><ellipse cx="${x.toFixed(1)}" cy="${y}" rx="${rx}" ry="${ry}" fill="${col}"/><text x="${x.toFixed(1)}" y="${y + 4}" font-size="10" font-weight="700" fill="${lc}" text-anchor="middle">${label}</text></g>`;

    function draw(i, t) {
      const P = i + ease(t);
      const F = fork(P);
      const primerCol = (k) => (P < 4 ? "#f783ac" : `rgb(${Math.round(lerp(247, 47, clamp((P - 4) * 2)))},${Math.round(lerp(131, 158, clamp((P - 4) * 2)))},${Math.round(lerp(172, 68, clamp((P - 4) * 2)))})`);
      const NEW = "#2f9e44";
      let s = `<defs><filter id="rep-sh"><feDropShadow dx="0" dy="1.5" stdDeviation="1.6" flood-opacity="0.25"/></filter></defs>`;
      // Elternstrang rechts der Gabel (noch gepaart)
      s += rungs(F + 4, XR, 146, 154, 0.8);
      s += seg(F, 144, XR, 144, "#1c64c4") + seg(F, 156, XR, 156, "#c92a2a");
      // Gabel: Matrizenstränge links
      s += `<path d="M${F},144 C${F - 26},144 ${F - 30},${YT} ${F - 60},${YT} L${XL},${YT}" fill="none" stroke="#1c64c4" stroke-width="6" stroke-linecap="round"/>`;
      s += `<path d="M${F},156 C${F - 26},156 ${F - 30},${YB} ${F - 60},${YB} L${XL},${YB}" fill="none" stroke="#c92a2a" stroke-width="6" stroke-linecap="round"/>`;
      s += T(XL - 4, YT - 10, "5′") + T(XR - 10, 136, "3′") + T(XL - 4, YB + 22, "3′") + T(XR - 10, 176, "5′");
      // SSB-Proteine auf den Einzelsträngen
      if (P > 0.3) for (let x = F - 70; x > XL + 10; x -= 46) {
        const coveredT = FR.some((f) => P > f.a && x < f.px && x > f.to) ; // Folgestrang bereits gepaart
        const coveredB = P > 2 && x < F - 60;
        if (!coveredT) s += `<ellipse cx="${x}" cy="${YT - 9}" rx="8" ry="5" fill="#adb5bd" opacity="${clamp((P - 0.3) * 2) * 0.9}"/>`;
        if (!coveredB && P < 2.2) s += `<ellipse cx="${x}" cy="${YB + 9}" rx="8" ry="5" fill="#adb5bd" opacity="${clamp((P - 0.3) * 2) * 0.9}"/>`;
      }
      // Leitstrang (unten, wächst nach rechts)
      const lp = clamp((P - 1) * 2);
      if (lp > 0) {
        const lead = P < 2 ? XL + PL : lerp(XL + PL, F - 64, clamp((P - 2) / 0.5));
        if (lead > XL + PL) { s += rungs(XL + PL, lead, YN_B + 4, YB - 4) + seg(XL + PL, YN_B, lead, YN_B, NEW); }
        s += rungs(XL, XL + PL, YN_B + 4, YB - 4, lp * 0.5) + seg(XL, YN_B, XL + PL, YN_B, primerCol(), 6, lp);
        if (P >= 2 && P < 4.2) s += blob(lead + 14, YN_B, 20, 13, "#1c7ed6", "Pol III");
        if (P > 2.3) s += T(140, YN_B - 12, "Leitstrang (5′→3′, kontinuierlich)", 'font-weight="700" fill="#2b8a3e"');
      }
      // Folgestrang (oben, Fragmente wachsen nach links)
      FR.forEach((f, k) => {
        const a = clamp((P - f.a) * 3);
        if (a <= 0) return;
        const g = clamp((P - f.g0) / (f.g1 - f.g0));
        const end = lerp(f.px - PL, f.to + (k === 0 ? 0 : 3), g);
        if (g > 0) s += rungs(end, f.px - PL, YT + 4, YN_T - 4) + seg(end, YN_T, f.px - PL, YN_T, NEW);
        s += rungs(f.px - PL, f.px, YT + 4, YN_T - 4, a * 0.5) + seg(f.px - PL, YN_T, f.px, YN_T, primerCol(), 6, a);
        if (g > 0 && g < 1) s += blob(end - 14, YN_T, 20, 13, "#1c7ed6", "Pol III");
        if (P < f.g0 && a > 0 && P - f.a < 0.6) s += blob(f.px - PL / 2, YT - 18, 20, 12, "#40c057", "Primase");
        // Ligase-Lücke
        if (k > 0 && P > 4 && P < 5) {
          const lo = clamp((P - 4.3) * 3) * (1 - clamp((P - 4.85) * 6));
          if (lo > 0) s += blob(f.to + 2, YN_T + 22, 20, 12, "#e8590c", "Ligase");
        }
      });
      if (P > 3.2) s += T(140, YT - 22, "Folgestrang (Okazaki-Fragmente, 5′→3′ von der Gabel weg)", 'font-weight="700" fill="#2b8a3e"');
      if (P > 4 && P < 4.6) s += blob(XL + PL + 8, YN_B + 22, 22, 12, "#ae3ec9", "Pol I");
      // Helikase an der Gabel
      s += `<g transform="translate(${F + 6} 150)" filter="url(#rep-sh)"><polygon points="${[0, 1, 2, 3, 4, 5].map((k) => `${(Math.cos(k * Math.PI / 3) * 20).toFixed(1)},${(Math.sin(k * Math.PI / 3) * 20).toFixed(1)}`).join(" ")}" fill="#7048e8"/><circle r="7" fill="#e5dbff"/></g>`;
      s += T(F + 6, 116, "Helikase", 'text-anchor="middle" font-weight="700" fill="#7048e8"');
      // Legende
      s += `<g transform="translate(30 270)" font-size="11"><rect width="14" height="6" y="-6" rx="3" fill="#1c64c4"/><rect x="18" width="14" height="6" y="-6" rx="3" fill="#c92a2a"/>${T(36, 0, "alte Stränge")}<rect x="120" width="14" height="6" y="-6" rx="3" fill="${NEW}"/>${T(138, 0, "neue DNA")}<rect x="210" width="14" height="6" y="-6" rx="3" fill="#f783ac"/>${T(228, 0, "RNA-Primer")}<text x="580" y="0" font-size="11" text-anchor="end" fill="#495057">Gabel wandert →</text></g>`;
      svg.innerHTML = s;
    }
    const player = stepper(box, steps, draw);
    return player.stop;
  };

})();
