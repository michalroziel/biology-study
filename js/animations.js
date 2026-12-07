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


  // ===================================================================
  // CHEMIE
  // ===================================================================

  // Kleiner 3D-Helfer: Punkt um y (Drehung) und x (Neigung) drehen
  function rot3(p, ay, ax) {
    const [x, y, z] = p;
    const cy = Math.cos(ay), sy = Math.sin(ay), cx = Math.cos(ax), sx = Math.sin(ax);
    const x1 = cy * x + sy * z, z1 = -sy * x + cy * z;
    const y2 = cx * y - sx * z1, z2 = sx * y + cx * z1;
    return [x1, y2, z2];
  }
  // Ziehen mit Maus/Finger dreht, sonst langsame Eigendrehung
  function orbit(svg, state, redraw) {
    let drag = null;
    svg.style.touchAction = "none";
    svg.style.cursor = "grab";
    svg.addEventListener("pointerdown", (e) => { drag = { x: e.clientX, y: e.clientY, ay: state.ay, ax: state.ax }; svg.setPointerCapture(e.pointerId); state.auto = false; svg.style.cursor = "grabbing"; });
    svg.addEventListener("pointermove", (e) => {
      if (!drag) return;
      state.ay = drag.ay + (e.clientX - drag.x) * 0.01;
      state.ax = Math.max(-1.4, Math.min(1.4, drag.ax + (e.clientY - drag.y) * 0.01));
      redraw();
    });
    const end = () => { drag = null; svg.style.cursor = "grab"; };
    svg.addEventListener("pointerup", end);
    svg.addEventListener("pointercancel", end);
  }

  // ----------------------- MO-Schema -----------------------
  const MO_NOTES = {
    "H2+": "Ein einzelnes Elektron im bindenden σ1s reicht für eine (halbe) Bindung.",
    H2: "Beide Elektronen im bindenden σ1s: Einfachbindung.",
    "He2+": "Ein Elektron sitzt antibindend, Bindungsordnung ½. He₂⁺ existiert in der Gasphase.",
    He2: "Bindend und antibindend sind gleich besetzt: Bindungsordnung 0. Deshalb ist Helium einatomig.",
    Li2: "Nur σ2s ist besetzt: Einfachbindung. Li₂ gibt es im Lithiumdampf.",
    Be2: "σ2s und σ*2s heben sich auf: Bindungsordnung 0, kein stabiles Molekül.",
    B2: "B₂ ist paramagnetisch. Das geht nur, weil π2p durch die s-p-Mischung unter σ2p liegt und die zwei Elektronen nach Hund die beiden π-Orbitale einzeln besetzen.",
    C2: "Bindungsordnung 2 aus zwei π-Bindungen, σ2p bleibt leer. Diamagnetisch.",
    "N2+": "Ein Elektron aus σ2p entfernt: Bindungsordnung 2,5, paramagnetisch.",
    N2: "Dreifachbindung (1 σ + 2 π), Bindungsenergie ≈ 945 kJ/mol. Deshalb ist N₂ so reaktionsträge und Haber-Bosch braucht Katalysator und hohe Temperatur.",
    "O2+": "Ein π*-Elektron weniger als O₂: Bindungsordnung 2,5, kürzere und stärkere Bindung als in O₂.",
    O2: "Zwei ungepaarte Elektronen in den entarteten π*-Orbitalen: O₂ ist paramagnetisch (Diradikal). Die Lewis-Formel O=O kann das nicht erklären, die MO-Theorie schon.",
    "O2-": "Hyperoxid O₂⁻: Bindungsordnung 1,5, ein ungepaartes Elektron (Radikal).",
    "O2 2-": "Peroxid O₂²⁻ (z. B. in H₂O₂, Na₂O₂): Bindungsordnung 1, diamagnetisch, längste O–O-Bindung der Reihe.",
    F2: "Bindungsordnung 1. Ab O₂ liegt σ2p unter π2p (keine s-p-Mischung mehr).",
    Ne2: "Alle MOs voll besetzt, Bindungsordnung 0: Neon ist einatomig."
  };

  A.moDiagram = function (box, opts) {
    const list = opts.species || ["H2", "He2", "N2", "O2", "F2"];
    let id = list[0], k = 0, timer = null;
    box.innerHTML = `
      <div class="toggle" role="group" aria-label="Molekül">${list.map((s, i) => `<button data-s="${esc(s)}" class="${i === 0 ? "on" : ""}">${esc(Chem.SPECIES[s].label)}</button>`).join("")}</div>
      <div class="anim-stage" id="mo-stage"></div>
      <div class="anim-controls">
        <button class="btn" id="mo-play">▶ Elektronen einfüllen</button>
        <button class="btn secondary" id="mo-one">+1 Elektron</button>
        <button class="btn secondary" id="mo-all">Alle auf einmal</button>
        <button class="btn secondary" id="mo-reset">Leeren</button>
      </div>
      <div class="stat-row">
        <div>Elektronen<b id="mo-e"></b></div>
        <div>bindend / antibindend<b id="mo-ba"></b></div>
        <div>Bindungsordnung<b id="mo-bo"></b></div>
        <div>Magnetismus<b id="mo-mag"></b></div>
      </div>
      <div class="anim-info"><div class="muted" id="mo-note"></div></div>`;
    const $ = (s) => box.querySelector(s);
    const stop = () => { if (timer) { timer.pause(); timer = null; } $("#mo-play").textContent = "▶ Elektronen einfüllen"; };
    function draw(hl) {
      const sp = Chem.SPECIES[id];
      const order = Chem.fillOrder(sp.set);
      const occ = Chem.boxes(sp.set).map(() => 0);
      order.slice(0, k).forEach((i) => { occ[i] += 1; });
      $("#mo-stage").innerHTML = Chem.moSvg(id, occ, { highlight: hl, showAtoms: true });
      const a = Chem.analyse(sp.set, occ);
      $("#mo-e").textContent = `${k} / ${sp.e}`;
      $("#mo-ba").textContent = `${a.bond} / ${a.anti}`;
      $("#mo-bo").textContent = k === sp.e ? fmtNum(a.order) : "…";
      $("#mo-mag").textContent = k === sp.e ? a.magnetic : "…";
      $("#mo-note").textContent = k === sp.e ? MO_NOTES[id] || "" : `Aufbauprinzip: von unten nach oben auffüllen. Hundsche Regel: entartete Orbitale (π) erst einfach, dann doppelt besetzen. ${sp.neutral ? "" : "Ion: die Atomorbitale links und rechts sind hier leer gezeichnet."}`;
    }
    const fmtNum = (v) => v.toLocaleString("de-DE");
    function step() {
      const sp = Chem.SPECIES[id];
      if (k >= sp.e) { stop(); return false; }
      k += 1;
      draw(Chem.fillOrder(sp.set)[k - 1]);
      return true;
    }
    $("#mo-play").addEventListener("click", () => {
      if (timer) { stop(); return; }
      if (k >= Chem.SPECIES[id].e) k = 0;
      let acc = 0;
      timer = loop((dt) => { acc += dt; if (acc > 650) { acc = 0; if (!step()) stop(); } });
      timer.play();
      $("#mo-play").textContent = "⏸ Pause";
    });
    $("#mo-one").addEventListener("click", () => { stop(); step(); });
    $("#mo-all").addEventListener("click", () => { stop(); k = Chem.SPECIES[id].e; draw(); });
    $("#mo-reset").addEventListener("click", () => { stop(); k = 0; draw(); });
    box.querySelectorAll(".toggle button").forEach((b) => b.addEventListener("click", () => {
      stop();
      id = b.dataset.s; k = 0;
      box.querySelectorAll(".toggle button").forEach((x) => x.classList.toggle("on", x === b));
      draw();
    }));
    draw();
    return stop;
  };

  // ----------------------- VSEPR in 3D -----------------------
  const V3 = (() => {
    const n = (v) => { const l = Math.hypot(...v); return v.map((x) => x / l); };
    const t = Math.sqrt(8 / 9);
    return {
      2: [[1, 0, 0], [-1, 0, 0]],
      3: [[0, 1, 0], [Math.sin(2.0944), Math.cos(2.0944), 0], [-Math.sin(2.0944), Math.cos(2.0944), 0]],
      4: [[0, 1, 0], [t, -1 / 3, 0], [t * Math.cos(2.0944), -1 / 3, t * Math.sin(2.0944)], [t * Math.cos(4.1888), -1 / 3, t * Math.sin(4.1888)]].map(n),
      // trigonale Bipyramide: zuerst äquatorial (freie Paare gehen dorthin), dann axial
      5: [[1, 0, 0], [Math.cos(2.0944), 0, Math.sin(2.0944)], [Math.cos(4.1888), 0, Math.sin(4.1888)], [0, 1, 0], [0, -1, 0]],
      6: [[0, 1, 0], [0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1]]
    };
  })();
  const VSEPR_SHAPES = [
    { axe: "AX₂", d: 2, lp: [], name: "linear", ep: "linear", angle: "180°", ex: "CO₂, BeCl₂ (Gas), HCN" },
    { axe: "AX₃", d: 3, lp: [], name: "trigonal-planar", ep: "trigonal-planar", angle: "120°", ex: "BF₃, SO₃, NO₃⁻, CO₃²⁻" },
    { axe: "AX₂E", d: 3, lp: [0], name: "gewinkelt", ep: "trigonal-planar", angle: "< 120° (SO₂ ≈ 119°)", ex: "SO₂, O₃, NO₂⁻" },
    { axe: "AX₄", d: 4, lp: [], name: "tetraedrisch", ep: "tetraedrisch", angle: "109,5°", ex: "CH₄, NH₄⁺, SO₄²⁻, PO₄³⁻" },
    { axe: "AX₃E", d: 4, lp: [0], name: "trigonal-pyramidal", ep: "tetraedrisch", angle: "≈ 107° (NH₃)", ex: "NH₃, H₃O⁺, PCl₃" },
    { axe: "AX₂E₂", d: 4, lp: [0, 1], name: "gewinkelt", ep: "tetraedrisch", angle: "≈ 104,5° (H₂O)", ex: "H₂O, H₂S, OF₂" },
    { axe: "AX₅", d: 5, lp: [], name: "trigonal-bipyramidal", ep: "trigonal-bipyramidal", angle: "90° und 120°", ex: "PCl₅, PF₅" },
    { axe: "AX₄E", d: 5, lp: [0], name: "wippenförmig (Sägebock)", ep: "trigonal-bipyramidal", angle: "< 90° / < 120°", ex: "SF₄" },
    { axe: "AX₃E₂", d: 5, lp: [0, 1], name: "T-förmig", ep: "trigonal-bipyramidal", angle: "< 90°", ex: "ClF₃, BrF₃" },
    { axe: "AX₂E₃", d: 5, lp: [0, 1, 2], name: "linear", ep: "trigonal-bipyramidal", angle: "180°", ex: "XeF₂, I₃⁻" },
    { axe: "AX₆", d: 6, lp: [], name: "oktaedrisch", ep: "oktaedrisch", angle: "90°", ex: "SF₆, [Fe(CN)₆]³⁻" },
    { axe: "AX₅E", d: 6, lp: [0], name: "quadratisch-pyramidal", ep: "oktaedrisch", angle: "< 90°", ex: "BrF₅, IF₅" },
    { axe: "AX₄E₂", d: 6, lp: [0, 1], name: "quadratisch-planar", ep: "oktaedrisch", angle: "90°", ex: "XeF₄, ICl₄⁻" }
  ];

  A.vsepr = function (box) {
    let cur = VSEPR_SHAPES[3];
    const st = { ay: 0.5, ax: 0.35, auto: true, showLp: true };
    box.innerHTML = `
      <div class="anim-controls"><label>Typ <select id="vs-sel">${VSEPR_SHAPES.map((s, i) => `<option value="${i}" ${i === 3 ? "selected" : ""}>${s.axe} · ${s.name}</option>`).join("")}</select></label>
        <label class="check-inline"><input type="checkbox" id="vs-lp" checked> freie Elektronenpaare zeigen</label>
        <button class="btn secondary" id="vs-spin">⟳ Drehen an/aus</button></div>
      <div class="anim-stage"><svg viewBox="0 0 600 340" id="vs-svg"></svg></div>
      <p class="muted small">Ziehen zum Drehen. A = Zentralatom, X = Bindungspartner, E = freies Elektronenpaar.</p>
      <div class="stat-row">
        <div>Elektronenpaar-Geometrie<b id="vs-ep"></b></div>
        <div>Molekülgeometrie<b id="vs-name"></b></div>
        <div>Bindungswinkel<b id="vs-angle"></b></div>
        <div>Beispiele<b id="vs-ex"></b></div>
      </div>
      <div class="anim-info"><div class="muted" id="vs-note"></div></div>`;
    const svg = box.querySelector("#vs-svg");
    const $ = (s) => box.querySelector(s);
    function draw() {
      const S = 120, cx = 300, cy = 170;
      const dirs = V3[cur.d];
      const objs = [];
      dirs.forEach((v, i) => {
        const lp = cur.lp.includes(i);
        const p = rot3(v, st.ay, st.ax);
        objs.push({ lp, p, z: p[2] });
      });
      let s = `<defs>
        <radialGradient id="vs-a" cx="35%" cy="30%"><stop offset="0" stop-color="#fff"/><stop offset="0.35" stop-color="#ff8787"/><stop offset="1" stop-color="#c92a2a"/></radialGradient>
        <radialGradient id="vs-x" cx="35%" cy="30%"><stop offset="0" stop-color="#fff"/><stop offset="0.35" stop-color="#74c0fc"/><stop offset="1" stop-color="#1864ab"/></radialGradient>
        <radialGradient id="vs-e" cx="50%" cy="50%"><stop offset="0" stop-color="#ffe066" stop-opacity="0.85"/><stop offset="1" stop-color="#fab005" stop-opacity="0.35"/></radialGradient></defs>`;
      const back = objs.filter((o) => o.z < 0).sort((a, b) => a.z - b.z);
      const front = objs.filter((o) => o.z >= 0).sort((a, b) => a.z - b.z);
      const item = (o) => {
        const px = cx + o.p[0] * S, py = cy - o.p[1] * S;
        const sc = 1 + o.p[2] * 0.18;
        if (o.lp) {
          if (!st.showLp) return "";
          const ang = Math.atan2(-(o.p[1]), o.p[0]) * 180 / Math.PI;
          const len = Math.hypot(o.p[0], o.p[1]);
          const L = 30 + 42 * len, mx = cx + o.p[0] * S * 0.42, my = cy - o.p[1] * S * 0.42;
          return `<g transform="translate(${mx.toFixed(1)} ${my.toFixed(1)}) rotate(${ang.toFixed(1)})"><ellipse rx="${(L * 0.75).toFixed(1)}" ry="${(24 * sc).toFixed(1)}" fill="url(#vs-e)" stroke="#f08c00" stroke-width="1"/><circle cx="${(L * 0.2).toFixed(1)}" cy="-6" r="3.2" fill="#5c3c00"/><circle cx="${(L * 0.2).toFixed(1)}" cy="6" r="3.2" fill="#5c3c00"/></g>`;
        }
        return `<line x1="${cx}" y1="${cy}" x2="${px.toFixed(1)}" y2="${py.toFixed(1)}" stroke="#868e96" stroke-width="${(9 * sc).toFixed(1)}" stroke-linecap="round"/>
          <circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="${(22 * sc).toFixed(1)}" fill="url(#vs-x)"/><text x="${px.toFixed(1)}" y="${(py + 5).toFixed(1)}" font-size="15" font-weight="700" fill="#fff" text-anchor="middle">X</text>`;
      };
      s += back.map(item).join("");
      s += `<circle cx="${cx}" cy="${cy}" r="30" fill="url(#vs-a)"/><text x="${cx}" y="${cy + 6}" font-size="18" font-weight="800" fill="#fff" text-anchor="middle">A</text>`;
      s += front.map(item).join("");
      s += `<text x="16" y="28" font-size="20" font-weight="800" fill="#495057">${esc(cur.axe)}</text>`;
      svg.innerHTML = s;
    }
    function info() {
      $("#vs-ep").textContent = cur.ep;
      $("#vs-name").textContent = cur.name;
      $("#vs-angle").textContent = cur.angle;
      $("#vs-ex").textContent = cur.ex;
      $("#vs-note").textContent = cur.lp.length
        ? `Die Elektronenpaar-Geometrie zählt alle ${cur.d} Elektronenpaare, die Molekülgeometrie nur die Atome. Freie Elektronenpaare brauchen mehr Platz als bindende und drücken die Bindungswinkel zusammen.${cur.d === 5 ? " In der trigonalen Bipyramide sitzen freie Paare immer äquatorial, dort haben sie mehr Platz." : ""}${cur.axe === "AX₄E₂" ? " Die zwei freien Paare stehen sich gegenüber (trans)." : ""}`
        : "Ohne freie Elektronenpaare stimmen Elektronenpaar- und Molekülgeometrie überein. Doppelbindungen zählen bei VSEPR wie ein Bindungspartner.";
    }
    $("#vs-sel").addEventListener("change", (e) => { cur = VSEPR_SHAPES[Number(e.target.value)]; info(); draw(); });
    $("#vs-lp").addEventListener("change", (e) => { st.showLp = e.target.checked; draw(); });
    $("#vs-spin").addEventListener("click", () => { st.auto = !st.auto; });
    orbit(svg, st, draw);
    const spin = loop((dt) => { if (st.auto && !prefersReduced) { st.ay += dt * 0.0006; draw(); } });
    spin.play();
    info(); draw();
    return () => spin.pause();
  };

  // ----------------------- Galvanische Zelle / Nernst -----------------------
  const METALS = {
    Zn: { e0: -0.76, z: 2, color: "#a5b4c3", sol: "#f1f3f5" },
    Fe: { e0: -0.44, z: 2, color: "#6c757d", sol: "#ebfbee" },
    Ni: { e0: -0.25, z: 2, color: "#adb5bd", sol: "#d3f9d8" },
    Pb: { e0: -0.13, z: 2, color: "#5f6b7a", sol: "#f1f3f5" },
    Cu: { e0: 0.34, z: 2, color: "#d9480f", sol: "#74c0fc" },
    Ag: { e0: 0.8, z: 1, color: "#ced4da", sol: "#f8f9fa" }
  };
  A.galvanic = function (box) {
    const st = { L: "Zn", R: "Cu", cL: 1, cR: 1, t: 0 };
    const ionName = (m) => `${m}${METALS[m].z === 1 ? "⁺" : "²⁺"}`;
    const opt = (sel) => Object.keys(METALS).map((m) => `<option ${m === sel ? "selected" : ""}>${m}</option>`).join("");
    box.innerHTML = `
      <div class="anim-stage"><svg viewBox="0 0 640 360" id="gv-svg"></svg></div>
      <div class="gv-grid">
        <div class="card gv-side"><label>Linke Halbzelle <select id="gv-L">${opt("Zn")}</select></label>
          <label>c(<span id="gv-ionL"></span>) <input type="range" id="gv-cL" min="-4" max="0" step="0.1" value="0"> <b id="gv-cLv"></b></label>
          <div class="small muted" id="gv-EL"></div></div>
        <div class="card gv-side"><label>Rechte Halbzelle <select id="gv-R">${opt("Cu")}</select></label>
          <label>c(<span id="gv-ionR"></span>) <input type="range" id="gv-cR" min="-4" max="0" step="0.1" value="0"> <b id="gv-cRv"></b></label>
          <div class="small muted" id="gv-ER"></div></div>
      </div>
      <div class="stat-row"><div>Zellspannung ΔE<b id="gv-dE"></b></div><div>Minuspol (Anode, Oxidation)<b id="gv-an"></b></div><div>Pluspol (Kathode, Reduktion)<b id="gv-ka"></b></div></div>
      <div class="anim-info"><div class="step">Nernst-Gleichung (25 °C)</div><div class="muted" id="gv-eq"></div></div>`;
    const svg = box.querySelector("#gv-svg");
    const $ = (s) => box.querySelector(s);
    const E = (m, c) => METALS[m].e0 + (0.059 / METALS[m].z) * Math.log10(c);
    const fmtV = (v) => `${v >= 0 ? "+" : "−"}${Math.abs(v).toLocaleString("de-DE", { minimumFractionDigits: 3, maximumFractionDigits: 3 })} V`;
    const fmtC = (c) => c.toLocaleString("de-DE", { maximumSignificantDigits: 2 });
    function info() {
      const eL = E(st.L, st.cL), eR = E(st.R, st.cR), dE = Math.abs(eR - eL);
      $("#gv-ionL").textContent = ionName(st.L); $("#gv-ionR").textContent = ionName(st.R);
      $("#gv-cLv").textContent = `${fmtC(st.cL)} mol/l`; $("#gv-cRv").textContent = `${fmtC(st.cR)} mol/l`;
      $("#gv-EL").textContent = `E = ${fmtV(eL)} (E° = ${fmtV(METALS[st.L].e0)})`;
      $("#gv-ER").textContent = `E = ${fmtV(eR)} (E° = ${fmtV(METALS[st.R].e0)})`;
      $("#gv-dE").textContent = fmtV(dE).replace("+", "");
      const flat = dE < 0.0005;
      const an = eL < eR ? "L" : "R", ka = an === "L" ? "R" : "L";
      $("#gv-an").textContent = flat ? "–" : `${st[an]} → ${ionName(st[an])} + ${METALS[st[an]].z} e⁻`;
      $("#gv-ka").textContent = flat ? "–" : `${ionName(st[ka])} + ${METALS[st[ka]].z} e⁻ → ${st[ka]}`;
      $("#gv-eq").textContent = `E = E° + (0,059 V / z) · lg c(Mᶻ⁺). ΔE = E(Kathode) − E(Anode). ${st.L === st.R ? "Gleiches Metall auf beiden Seiten = Konzentrationselement: Die Spannung kommt nur vom Konzentrationsunterschied, ΔE = (0,059 V / z) · lg(c₁/c₂)." : "Das unedlere Metall (kleineres Potenzial) wird oxidiert und geht in Lösung, am edleren scheidet sich Metall ab."}${flat ? " Keine Spannung: Es fließt kein Strom." : ""}`;
    }
    function draw() {
      const eL = E(st.L, st.cL), eR = E(st.R, st.cR), dE = eR - eL;
      const flow = Math.abs(dE) < 0.0005 ? 0 : Math.sign(dE); // +1: Elektronen links → rechts
      const ml = METALS[st.L], mr = METALS[st.R];
      const solOp = (c) => 0.25 + 0.75 * ((Math.log10(c) + 4) / 4);
      let s = "";
      // Becher und Lösungen
      [[60, st.cL, ml], [390, st.cR, mr]].forEach(([x, c, m]) => {
        s += `<rect x="${x}" y="190" width="190" height="140" fill="${m.sol}" opacity="${solOp(c).toFixed(2)}"/>`;
        s += `<path d="M${x} 160 V330 H${x + 190} V160" fill="none" stroke="#495057" stroke-width="3"/>`;
      });
      // Salzbrücke
      s += `<path d="M205 250 V120 H435 V250" fill="none" stroke="#e9ecef" stroke-width="26" stroke-linejoin="round"/><path d="M205 250 V120 H435 V250" fill="none" stroke="#adb5bd" stroke-width="28" stroke-linejoin="round" opacity="0.35"/>`;
      s += `<text x="320" y="112" font-size="12" text-anchor="middle" fill="#495057">Salzbrücke (KNO₃)</text>`;
      // Elektroden
      s += `<rect x="110" y="140" width="26" height="160" fill="${ml.color}" stroke="#343a40"/><rect x="504" y="140" width="26" height="160" fill="${mr.color}" stroke="#343a40"/>`;
      s += `<text x="102" y="160" font-size="15" font-weight="700" text-anchor="end">${st.L}</text><text x="538" y="160" font-size="15" font-weight="700">${st.R}</text>`;
      // Draht und Voltmeter
      s += `<path d="M123 140 V50 H517 V140" fill="none" stroke="#343a40" stroke-width="3"/>`;
      s += `<circle cx="320" cy="50" r="30" fill="#fff" stroke="#343a40" stroke-width="3"/><text x="320" y="47" font-size="13" font-weight="700" text-anchor="middle">${Math.abs(dE).toLocaleString("de-DE", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</text><text x="320" y="63" font-size="11" text-anchor="middle">V</text>`;
      if (flow) {
        const minus = flow > 0 ? 123 : 517, plus = flow > 0 ? 517 : 123;
        s += `<text x="${minus}" y="178" font-size="22" font-weight="800" fill="#c92a2a" text-anchor="middle">−</text><text x="${plus}" y="178" font-size="22" font-weight="800" fill="#2b8a3e" text-anchor="middle">+</text>`;
        // Elektronen auf dem Draht
        const path = [[123, 140], [123, 50], [517, 50], [517, 140]];
        const segs = [90, 394, 90], total = 574;
        for (let k = 0; k < 9; k++) {
          let d = ((st.t * 0.12 * Math.min(1, Math.abs(dE) + 0.15) + k * total / 9) % total);
          if (flow < 0) d = total - d;
          let i = 0; while (i < 2 && d > segs[i]) { d -= segs[i]; i++; }
          const a = path[i], b = path[i + 1], f = d / segs[i];
          const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
          if (Math.hypot(x - 320, y - 50) < 30) continue;
          s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="#fab005" stroke="#e67700"/><text x="${x.toFixed(1)}" y="${(y + 3).toFixed(1)}" font-size="8" text-anchor="middle" fill="#5c3c00">e⁻</text>`;
        }
        s += `<text x="${flow > 0 ? 200 : 440}" y="38" font-size="12" text-anchor="middle" fill="#e67700">Elektronenfluss ${flow > 0 ? "→" : "←"}</text>`;
        // Ionen: an der Anode gehen sie in Lösung, an der Kathode werden sie entladen
        const anX = flow > 0 ? 136 : 504, kaX = flow > 0 ? 504 : 136, dir = flow > 0 ? 1 : -1;
        for (let k = 0; k < 3; k++) {
          const ph = ((st.t / 1800) + k / 3) % 1;
          const ax = anX + dir * (8 + ph * 60), ay = 220 + k * 30;
          s += `<circle cx="${ax.toFixed(1)}" cy="${ay}" r="9" fill="#e7f5ff" stroke="#1c7ed6" opacity="${(1 - ph * 0.6).toFixed(2)}"/><text x="${ax.toFixed(1)}" y="${ay + 3}" font-size="7" text-anchor="middle" fill="#1c7ed6">${flow > 0 ? st.L : st.R}</text>`;
          const kx = kaX - dir * (68 - ph * 60), ky = 235 + k * 30;
          s += `<circle cx="${kx.toFixed(1)}" cy="${ky}" r="9" fill="#fff4e6" stroke="#e8590c" opacity="${(0.4 + ph * 0.6).toFixed(2)}"/><text x="${kx.toFixed(1)}" y="${ky + 3}" font-size="7" text-anchor="middle" fill="#e8590c">${flow > 0 ? st.R : st.L}</text>`;
        }
        // Anionen in der Salzbrücke wandern zur Anode
        for (let k = 0; k < 4; k++) {
          let d = ((st.t * 0.05 + k * 140) % 560);
          const x = flow > 0 ? 435 - d * (230 / 560) : 205 + d * (230 / 560);
          s += `<circle cx="${x.toFixed(1)}" cy="120" r="7" fill="#fff" stroke="#7048e8"/><text x="${x.toFixed(1)}" y="123" font-size="8" text-anchor="middle" fill="#7048e8">−</text>`;
        }
      } else {
        s += `<text x="200" y="38" font-size="12" text-anchor="middle" fill="#868e96">kein Stromfluss (ΔE = 0)</text>`;
      }
      s += `<text x="155" y="350" font-size="12" text-anchor="middle" fill="#495057">${st.L} | ${ionName(st.L)}</text><text x="485" y="350" font-size="12" text-anchor="middle" fill="#495057">${ionName(st.R)} | ${st.R}</text>`;
      svg.innerHTML = s;
    }
    const update = () => { info(); draw(); };
    $("#gv-L").addEventListener("change", (e) => { st.L = e.target.value; update(); });
    $("#gv-R").addEventListener("change", (e) => { st.R = e.target.value; update(); });
    $("#gv-cL").addEventListener("input", (e) => { st.cL = Math.pow(10, Number(e.target.value)); update(); });
    $("#gv-cR").addEventListener("input", (e) => { st.cR = Math.pow(10, Number(e.target.value)); update(); });
    const anim = loop((dt) => { st.t += dt; draw(); });
    if (!prefersReduced) anim.play();
    update();
    return () => anim.pause();
  };

  // ----------------------- Haber-Bosch -----------------------
  // Gleichgewicht ½ N₂ + 3/2 H₂ ⇌ NH₃, Kp nach Gillespie & Beattie (1930), ideales Gas, N₂ : H₂ = 1 : 3
  function nh3Fraction(tC, pBar) {
    const T = tC + 273.15, P = pBar / 1.01325;
    const lgK = -2.691122 * Math.log10(T) - 5.519265e-5 * T + 1.848863e-7 * T * T + 2001.6 / T + 2.6899;
    const r = Math.pow(10, lgK) * P * Math.pow(0.25, 0.5) * Math.pow(0.75, 1.5); // y / (1−y)² = r
    // r·y² − (2r+1)·y + r = 0
    return ((2 * r + 1) - Math.sqrt((2 * r + 1) * (2 * r + 1) - 4 * r * r)) / (2 * r);
  }

  A.haberBosch = function (box) {
    const st = { T: 450, p: 200, cat: true, t: 0 };
    box.innerHTML = `
      <div class="anim-stage"><svg viewBox="0 0 640 300" id="hb-plot"></svg></div>
      <div class="anim-controls">
        <label>Temperatur <input type="range" id="hb-T" min="200" max="700" step="10" value="450"> <b id="hb-Tv"></b></label>
        <label>Druck <input type="range" id="hb-p" min="0" max="3" step="0.02" value="2.301"> <b id="hb-pv"></b></label>
        <label class="check-inline"><input type="checkbox" id="hb-cat" checked> Eisenkatalysator</label>
      </div>
      <div class="stat-row">
        <div>NH₃ im Gleichgewicht<b id="hb-y"></b></div>
        <div>Geschwindigkeit (qualitativ)<b id="hb-rate"></b></div>
        <div>Bewertung<b id="hb-verdict"></b></div>
      </div>
      <div class="anim-info"><div class="muted">N₂ + 3 H₂ ⇌ 2 NH₃, ΔH = −92 kJ/mol. Exotherm und Volumen nimmt ab (4 → 2 Teilchen): Nach Le Chatelier liefern niedrige Temperatur und hoher Druck mehr NH₃. Bei niedriger Temperatur ist die Reaktion aber viel zu langsam. Kompromiss in der Technik: etwa 400 bis 500 °C, 150 bis 300 bar, Eisenkatalysator. Werte: Näherung für ideale Gase.</div></div>
      <h2>Anlage im Kreislauf</h2>
      <div class="anim-stage"><svg viewBox="0 0 640 220" id="hb-flow"></svg></div>
      <p class="muted small">Pro Durchgang setzen sich nur etwa 15 % um. Ammoniak wird durch Kühlen flüssig abgetrennt, das unverbrauchte Gas läuft zurück in den Reaktor. So wird am Ende fast alles umgesetzt.</p>`;
    const $ = (s) => box.querySelector(s);
    const X = (t) => 70 + ((t - 200) / 500) * 540, Y = (y) => 260 - y * 240;
    const pressures = [10, 50, 100, 200, 300, 1000];
    function plot() {
      let s = `<rect x="70" y="20" width="540" height="240" fill="#fafbff"/>`;
      for (let y = 0; y <= 1.0001; y += 0.2) s += `<line x1="70" x2="610" y1="${Y(y)}" y2="${Y(y)}" stroke="#e3e6ef"/><text x="62" y="${Y(y) + 4}" font-size="11" text-anchor="end" fill="#555">${Math.round(y * 100)} %</text>`;
      for (let t = 200; t <= 700; t += 100) s += `<text x="${X(t)}" y="278" font-size="11" text-anchor="middle" fill="#555">${t} °C</text>`;
      s += `<text x="16" y="140" font-size="11" fill="#555" transform="rotate(-90 16 140)" text-anchor="middle">Stoffmengenanteil NH₃</text>`;
      s += `<rect x="${X(400)}" y="20" width="${X(500) - X(400)}" height="240" fill="#fff3bf" opacity="0.7"/><text x="${X(450)}" y="34" font-size="11" text-anchor="middle" fill="#e67700">technisch</text>`;
      pressures.forEach((p) => {
        let d = "";
        for (let t = 200; t <= 700; t += 5) d += `${t === 200 ? "M" : "L"}${X(t).toFixed(1)},${Y(nh3Fraction(t, p)).toFixed(1)} `;
        s += `<path d="${d}" fill="none" stroke="#adb5bd" stroke-width="1.5"/>`;
        s += `<text x="${X(212)}" y="${(Y(nh3Fraction(212, p)) - 5).toFixed(1)}" font-size="10" fill="#868e96">${p} bar</text>`;
      });
      let d = "";
      for (let t = 200; t <= 700; t += 5) d += `${t === 200 ? "M" : "L"}${X(t).toFixed(1)},${Y(nh3Fraction(t, st.p)).toFixed(1)} `;
      s += `<path d="${d}" fill="none" stroke="#e8590c" stroke-width="3"/>`;
      const y = nh3Fraction(st.T, st.p);
      s += `<line x1="${X(st.T)}" x2="${X(st.T)}" y1="20" y2="260" stroke="#1c64c4" stroke-dasharray="4 4"/><circle cx="${X(st.T)}" cy="${Y(y)}" r="8" fill="#1c64c4" stroke="#fff" stroke-width="2"/>`;
      $("#hb-plot").innerHTML = s;
      const pct = (y * 100).toLocaleString("de-DE", { maximumFractionDigits: 1 });
      $("#hb-y").textContent = `${pct} %`;
      $("#hb-Tv").textContent = `${st.T} °C`;
      $("#hb-pv").textContent = `${Math.round(st.p)} bar`;
      // grobe Geschwindigkeit: Arrhenius-artig, Katalysator senkt die Aktivierungsenergie
      const Ea = st.cat ? 60e3 : 230e3;
      const k = Math.exp(-Ea / 8.314 * (1 / (st.T + 273.15) - 1 / 723.15));
      const level = st.cat ? k : k * 1e-3;
      const rate = level > 0.5 ? "schnell" : level > 0.08 ? "brauchbar" : level > 0.005 ? "langsam" : "praktisch null";
      $("#hb-rate").textContent = rate;
      $("#hb-verdict").textContent = !st.cat ? "ohne Katalysator zu langsam" : st.T < 380 ? "viel NH₃, aber zu langsam" : st.T > 550 ? "schnell, aber wenig NH₃" : st.p < 100 ? "zu wenig Druck" : st.p > 400 ? "gut, aber teure Anlage" : "technischer Kompromiss ✓";
    }
    function flow() {
      // Stationen: Frischgas → Verdichter → Reaktor → Kühler/Abscheider → zurück
      const pts = [[150, 110], [270, 110], [270, 60], [420, 60], [420, 110], [540, 110], [540, 180], [150, 180], [150, 110]];
      let len = 0; const seg = [];
      for (let i = 0; i < pts.length - 1; i++) { const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]); seg.push(l); len += l; }
      let s = `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#ced4da" stroke-width="10" stroke-linejoin="round"/>`;
      s += `<path d="M20 110 H150" stroke="#ced4da" stroke-width="10"/><text x="20" y="96" font-size="11" fill="#495057">Frischgas N₂ + 3 H₂</text>`;
      for (let k = 0; k < 14; k++) {
        let d = (st.t * 0.06 + k * len / 14) % len;
        let i = 0; while (d > seg[i]) { d -= seg[i]; i++; }
        const a = pts[i], b = pts[i + 1], f = d / seg[i];
        const x = a[0] + (b[0] - a[0]) * f, y = a[1] + (b[1] - a[1]) * f;
        const nh3 = i >= 4 && i < 6 && !(i === 5 && f > 0.6);
        s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" fill="${nh3 && k % 4 === 0 ? "#1c7ed6" : "#868e96"}"/>`;
      }
      s += `<rect x="120" y="90" width="60" height="40" rx="8" fill="#e7f5ff" stroke="#1c7ed6"/><text x="150" y="114" font-size="11" text-anchor="middle">Verdichter</text>`;
      s += `<rect x="310" y="30" width="80" height="70" rx="10" fill="#fff4e6" stroke="#e8590c" stroke-width="2"/><text x="350" y="58" font-size="12" font-weight="700" text-anchor="middle">Reaktor</text><text x="350" y="74" font-size="10" text-anchor="middle">Fe-Kat., 450 °C</text><text x="350" y="88" font-size="10" text-anchor="middle">200 bar</text>`;
      s += `<rect x="505" y="90" width="70" height="50" rx="8" fill="#e6fcf5" stroke="#0ca678"/><text x="540" y="112" font-size="11" text-anchor="middle">Kühler,</text><text x="540" y="126" font-size="11" text-anchor="middle">Abscheider</text>`;
      s += `<path d="M540 140 V205" stroke="#74c0fc" stroke-width="6"/><text x="560" y="210" font-size="11" fill="#1c7ed6">NH₃ (flüssig)</text>`;
      s += `<text x="345" y="198" font-size="11" text-anchor="middle" fill="#495057">Kreisgas: unverbrauchtes N₂ und H₂</text>`;
      $("#hb-flow").innerHTML = s;
    }
    $("#hb-T").addEventListener("input", (e) => { st.T = Number(e.target.value); plot(); });
    $("#hb-p").addEventListener("input", (e) => { st.p = Math.pow(10, Number(e.target.value)); plot(); });
    $("#hb-cat").addEventListener("change", (e) => { st.cat = e.target.checked; plot(); });
    st.p = 200;
    const anim = loop((dt) => { st.t += dt; flow(); });
    if (!prefersReduced) anim.play();
    plot(); flow();
    return () => anim.pause();
  };

  // ----------------------- Thermitschweißen -----------------------
  A.thermite = function (box) {
    box.innerHTML = `<div class="anim-stage"><svg viewBox="0 0 600 330" id="th-svg"></svg></div>`;
    const svg = box.querySelector("#th-svg");
    const steps = [
      { title: "Thermitgemisch", text: "Im Tiegel liegt ein Gemisch aus Eisen(III)-oxid und Aluminiumgrieß (Massenverhältnis etwa 3 : 1). Darunter: zwei Schienenenden mit einer Lücke, umgeben von einer feuerfesten Form." },
      { title: "Zündung", text: "Die Reaktion hat eine hohe Aktivierungsenergie und startet nicht von allein. Gezündet wird mit einem Zündstab oder brennenden Magnesiumband." },
      { title: "Redoxreaktion", text: "Fe₂O₃ + 2 Al → Al₂O₃ + 2 Fe, ΔH ≈ −850 kJ/mol. Aluminium (0 → +3) ist das stärkere Reduktionsmittel und reduziert Eisen (+3 → 0). Es wird so heiß (≈ 2400 °C), dass das Eisen schmilzt.", ms: 3000 },
      { title: "Trennung im Tiegel", text: "Flüssiges Eisen ist viel dichter (≈ 7 g/cm³) und sinkt nach unten. Die leichte Aluminiumoxid-Schlacke schwimmt oben." },
      { title: "Abstich und Schweißen", text: "Das flüssige Eisen fließt in die Form und füllt die Lücke. Dabei schmelzen die Schienenenden an und verbinden sich (aluminothermisches Schweißen, Goldschmidt 1895).", ms: 3000 },
      { title: "Abkühlen und Schleifen", text: "Nach dem Erstarren werden Form und Schlacke entfernt und der Überstand abgeschliffen. Ergebnis: ein lückenlos verschweißtes Gleis, ganz ohne Strom." }
    ].map((s) => Object.assign({ ms: 2400 }, s));
    const hot = (t) => { // glühende Farbe
      const c = [[255, 244, 200], [255, 160, 40], [200, 60, 20], [110, 110, 120]];
      const f = Math.max(0, Math.min(2.999, t * 3)), i = Math.floor(f), r = f - i;
      const m = (k) => Math.round(c[i][k] + (c[i + 1][k] - c[i][k]) * r);
      return `rgb(${m(0)},${m(1)},${m(2)})`;
    };
    function draw(i, t) {
      const e = ease(t);
      let s = `<defs><radialGradient id="th-glow"><stop offset="0" stop-color="#fff3bf" stop-opacity="0.95"/><stop offset="0.5" stop-color="#ff922b" stop-opacity="0.5"/><stop offset="1" stop-color="#ff922b" stop-opacity="0"/></radialGradient></defs>`;
      // Schienen
      s += `<rect x="30" y="250" width="240" height="26" fill="#868e96"/><rect x="330" y="250" width="240" height="26" fill="#868e96"/><rect x="30" y="276" width="540" height="12" fill="#5c4033" opacity="0.5"/>`;
      s += `<text x="150" y="304" font-size="12" text-anchor="middle" fill="#495057">Schiene</text><text x="450" y="304" font-size="12" text-anchor="middle" fill="#495057">Schiene</text>`;
      // Form um die Lücke
      s += `<path d="M250 240 H350 V292 H250 Z" fill="none" stroke="#c0a080" stroke-width="6"/>`;
      // Füllung der Lücke
      let gap = 0, gapCol = hot(0.2);
      if (i === 4) gap = e;
      if (i >= 5) { gap = 1; gapCol = hot(0.33 + e * 0.67); }
      if (i === 4) gapCol = hot(0.2);
      if (gap > 0) s += `<rect x="270" y="${276 - 26 * gap}" width="60" height="${26 * gap}" fill="${gapCol}"/>`;
      if (i >= 5 && t > 0.6) s += `<rect x="262" y="246" width="76" height="4" fill="#868e96" opacity="${(t - 0.6) * 2.5}"/>`;
      // Tiegel
      const tx = 300, ty = 40;
      s += `<path d="M${tx - 90} ${ty} L${tx + 90} ${ty} L${tx + 40} ${ty + 150} L${tx - 40} ${ty + 150} Z" fill="#dee2e6" stroke="#495057" stroke-width="3"/>`;
      s += `<path d="M${tx - 8} ${ty + 150} V${ty + 168} H${tx + 8} V${ty + 150}" fill="#adb5bd" stroke="#495057" stroke-width="2"/>`;
      // Inhalt
      const fillTop = ty + 50;
      if (i <= 1) {
        s += `<path d="M${tx - 73} ${fillTop} L${tx + 73} ${fillTop} L${tx + 38} ${ty + 145} L${tx - 38} ${ty + 145} Z" fill="#a0522d"/>`;
        for (let k = 0; k < 60; k++) { const x = tx - 60 + ((k * 37) % 120), y = fillTop + 8 + ((k * 23) % 80); if (Math.abs(x - tx) < 70 - (y - fillTop) * 0.36) s += `<circle cx="${x}" cy="${y}" r="2" fill="#ced4da"/>`; }
        s += `<text x="${tx + 110}" y="${ty + 70}" font-size="12" fill="#a0522d">Fe₂O₃ (rotbraun)</text><text x="${tx + 110}" y="${ty + 86}" font-size="12" fill="#868e96">+ Al-Grieß</text>`;
      }
      if (i === 1) {
        s += `<path d="M${tx + 20} ${fillTop - 50} q10 20 -10 50" fill="none" stroke="#adb5bd" stroke-width="4"/>`;
        s += `<circle cx="${tx + 20}" cy="${fillTop - 52}" r="${8 + 6 * Math.abs(Math.sin(t * 20))}" fill="url(#th-glow)"/><circle cx="${tx + 20}" cy="${fillTop - 52}" r="4" fill="#fff"/>`;
        s += `<text x="${tx + 40}" y="${fillTop - 50}" font-size="12" fill="#495057">Mg-Band brennt</text>`;
      }
      if (i === 2) {
        const glow = e;
        s += `<path d="M${tx - 73} ${fillTop} L${tx + 73} ${fillTop} L${tx + 38} ${ty + 145} L${tx - 38} ${ty + 145} Z" fill="${hot(0.33 - glow * 0.33)}"/>`;
        s += `<circle cx="${tx}" cy="${fillTop + 10}" r="${60 + 60 * glow}" fill="url(#th-glow)" opacity="${glow}"/>`;
        for (let k = 0; k < 18; k++) {
          const a = (k / 18) * Math.PI - Math.PI, r = 30 + ((t * 300 + k * 47) % 140);
          s += `<circle cx="${tx + Math.cos(a) * r}" cy="${fillTop + Math.sin(a) * r * 0.8}" r="2.4" fill="#ffd43b" opacity="${glow * (1 - r / 180)}"/>`;
        }
        s += `<text x="${tx}" y="${ty - 10}" font-size="14" font-weight="700" fill="#e8590c" text-anchor="middle" opacity="${glow}">≈ 2400 °C</text>`;
      }
      if (i === 3 || i === 4) {
        const drain = i === 4 ? e : 0;
        const ironTop = ty + 100 + 45 * drain;
        s += `<path d="M${tx - 73} ${fillTop + 18 * drain} L${tx + 73} ${fillTop + 18 * drain} L${tx + 58} ${ironTop} L${tx - 58} ${ironTop} Z" fill="#e9ecef" stroke="#adb5bd"/>`;
        s += `<text x="${tx + 110}" y="${fillTop + 25}" font-size="12" fill="#495057">Al₂O₃-Schlacke</text>`;
        if (drain < 0.98) {
          const w = (y) => 40 + (ty + 150 - y) * 0.33;
          s += `<path d="M${tx - w(ironTop)} ${ironTop} L${tx + w(ironTop)} ${ironTop} L${tx + 40} ${ty + 148} L${tx - 40} ${ty + 148} Z" fill="${hot(0.22)}"/>`;
          s += `<text x="${tx + 110}" y="${ironTop + 25}" font-size="12" fill="#d9480f">flüssiges Eisen</text>`;
        }
        if (i === 3) {
          // Tropfen sinken
          for (let k = 0; k < 6; k++) { const yy = fillTop + 10 + ((t * 90 + k * 15) % 50); s += `<circle cx="${tx - 40 + k * 16}" cy="${yy}" r="3" fill="${hot(0.22)}"/>`; }
        }
        if (i === 4 && t < 0.95) s += `<rect x="${tx - 5}" y="${ty + 168}" width="10" height="${250 - (ty + 168) + 26 * (1 - gap)}" fill="${hot(0.2)}"/>`;
      }
      if (i >= 5) {
        s += `<path d="M${tx - 73} ${fillTop + 18} L${tx + 73} ${fillTop + 18} L${tx + 40} ${ty + 145} L${tx - 40} ${ty + 145} Z" fill="#e9ecef" stroke="#adb5bd"/>`;
      }
      // Gleichung
      s += `<text x="20" y="28" font-size="14" font-weight="700" fill="#495057">Fe₂O₃ + 2 Al → Al₂O₃ + 2 Fe</text>`;
      svg.innerHTML = s;
    }
    const player = stepper(box, steps, draw);
    return player.stop;
  };

  // ----------------------- Linde-Verfahren -----------------------
  A.linde = function (box) {
    box.innerHTML = `<div class="anim-stage"><svg viewBox="0 0 640 340" id="li-svg"></svg></div>`;
    const svg = box.querySelector("#li-svg");
    const steps = [
      { title: "Luft reinigen", text: "Angesaugte Luft wird gefiltert, Wasser und CO₂ werden entfernt. Sie würden sonst später als Eis und Trockeneis die Leitungen verstopfen.", hl: "in" },
      { title: "Verdichten", text: "Der Kompressor verdichtet die Luft auf etwa 200 bar. Dabei erwärmt sie sich stark.", hl: "comp" },
      { title: "Kühlen", text: "Ein Wasserkühler bringt die verdichtete Luft zurück auf etwa Raumtemperatur.", hl: "cool" },
      { title: "Gegenstrom-Wärmetauscher", text: "Die Hochdruckluft strömt nach unten und wird dabei vom zurückströmenden kalten Gas vorgekühlt.", hl: "hx" },
      { title: "Drosselventil: Joule-Thomson-Effekt", text: "Die Luft entspannt sich auf etwa 1 bar. Reale Gase kühlen sich dabei ab, weil die Moleküle Arbeit gegen ihre gegenseitige Anziehung leisten müssen (Joule-Thomson-Effekt, unterhalb der Inversionstemperatur).", hl: "valve" },
      { title: "Kreislauf: es wird immer kälter", text: "Das abgekühlte Gas strömt zurück durch den Wärmetauscher und kühlt die nachfolgende Luft vor. Mit jedem Durchgang ist die Luft vor der Drossel kälter.", hl: "loop", ms: 5000 },
      { title: "Verflüssigung", text: "Bei etwa −194 °C wird ein Teil der Luft nach dem Entspannen flüssig und sammelt sich im Abscheider. Der gasförmige Rest geht zurück in den Kreislauf.", hl: "sep" },
      { title: "Fraktionierte Destillation", text: "Flüssige Luft wird in einer Rektifikationskolonne getrennt: Stickstoff (Sdp. −196 °C) siedet zuerst und steigt nach oben, dann Argon (−186 °C), Sauerstoff (−183 °C) reichert sich unten flüssig an.", hl: "dist", ms: 3000 }
    ].map((s) => Object.assign({ ms: 2400 }, s));
    function draw(i, t) {
      const s0 = steps[i];
      const e = ease(t);
      const H = (k) => (s0.hl === k ? ' stroke="#e8590c" stroke-width="3"' : ' stroke="#495057" stroke-width="1.5"');
      let tempValve = 20;
      if (i >= 4) tempValve = -25;
      if (i === 5) tempValve = -25 - 165 * e;
      if (i >= 6) tempValve = -194;
      let s = "";
      // Leitungen
      s += `<path d="M20 70 H90" stroke="#adb5bd" stroke-width="8"/><text x="20" y="58" font-size="11" fill="#495057">Luft</text>`;
      s += `<path d="M150 70 H220 M280 70 H350 V110" fill="none" stroke="#ff8787" stroke-width="8"/>`;
      // Wärmetauscher (zwei Rohre nebeneinander)
      s += `<rect x="330" y="110" width="80" height="140" rx="8" fill="#f8f9fa"${H("hx")}/>`;
      const hotTube = i >= 5 ? `rgb(${Math.round(255 - 180 * Math.min(1, i === 5 ? e : 1))},${Math.round(135 + 40 * (i === 5 ? e : 1))},${Math.round(135 + 120 * (i === 5 ? e : 1))})` : "#ff8787";
      s += `<path d="M350 110 V250" stroke="${hotTube}" stroke-width="8"/><path d="M390 250 V110" stroke="#74c0fc" stroke-width="8" opacity="${i >= 4 ? 1 : 0.3}"/>`;
      s += `<text x="322" y="175" font-size="11" text-anchor="end">Gegenstrom-</text><text x="322" y="189" font-size="11" text-anchor="end">Wärmetauscher</text>`;
      // Drossel und Abscheider
      s += `<path d="M350 250 V275" stroke="${hotTube}" stroke-width="8"/>`;
      s += `<g transform="translate(350 285)"><polygon points="-14,-10 14,10 14,-10 -14,10" fill="#fff"${H("valve")}/></g><text x="300" y="290" font-size="11" text-anchor="end">Drossel</text>`;
      s += `<rect x="335" y="298" width="70" height="36" rx="6" fill="#f8f9fa"${H("sep")}/>`;
      const liq = i >= 6 ? (i === 6 ? e : 1) : 0;
      if (liq) s += `<rect x="337" y="${332 - 22 * liq}" width="66" height="${22 * liq}" rx="4" fill="#a5d8ff"/>`;
      s += `<path d="M390 298 V250" stroke="#74c0fc" stroke-width="8" opacity="${i >= 4 ? 1 : 0.3}"/>`;
      // Rücklauf zum Verdichter
      s += `<path d="M390 110 V90 H120 V78" fill="none" stroke="#74c0fc" stroke-width="6" opacity="${i >= 5 ? 1 : 0.25}"/>`;
      // Geräte
      s += `<circle cx="120" cy="70" r="30" fill="#e7f5ff"${H("comp")}/><text x="120" y="66" font-size="11" text-anchor="middle">Ver-</text><text x="120" y="79" font-size="11" text-anchor="middle">dichter</text>`;
      s += `<rect x="220" y="45" width="60" height="50" rx="8" fill="#e6fcf5"${H("cool")}/><text x="250" y="66" font-size="11" text-anchor="middle">Kühler</text><text x="250" y="80" font-size="10" text-anchor="middle">(Wasser)</text>`;
      s += `<rect x="60" y="48" width="20" height="44" fill="#fff"${H("in")}/><text x="70" y="110" font-size="10" text-anchor="middle">Filter</text>`;
      // Temperaturen
      const p = (x, y, txt, col = "#495057") => `<text x="${x}" y="${y}" font-size="12" font-weight="700" fill="${col}">${txt}</text>`;
      if (i >= 1) s += p(160, 40, i === 1 ? `≈ ${Math.round(20 + 280 * e)} °C, 200 bar` : "200 bar", "#c92a2a");
      if (i >= 2) s += p(290, 40, "≈ 20 °C", "#2b8a3e");
      if (i >= 4) s += `<text x="300" y="308" font-size="12" font-weight="700" fill="#1c7ed6" text-anchor="end">${tempValve < 0 ? "−" : ""}${Math.abs(Math.round(tempValve))} °C, 1 bar</text>`;
      if (i === 4) s += `<g opacity="${e}">${[0, 1, 2].map((k) => `<circle cx="${370 + k * 10}" cy="${280 + (k % 2) * 8}" r="3" fill="#1c7ed6"/>`).join("")}</g>`;
      if (i === 5) s += p(420, 200, `Durchgang ${1 + Math.floor(e * 7)}`, "#495057");
      if (i >= 6) s += `<text x="328" y="328" font-size="12" font-weight="700" fill="#1c7ed6" text-anchor="end">flüssige Luft</text>`;
      // Kolonne
      if (i >= 7) {
        s += `<rect x="490" y="60" width="60" height="245" rx="10" fill="#f8f9fa"${H("dist")}/>`;
        for (let k = 0; k < 6; k++) s += `<line x1="494" x2="546" y1="${95 + k * 35}" y2="${95 + k * 35}" stroke="#ced4da"/>`;
        s += `<path d="M405 316 H470 V290 H490" fill="none" stroke="#a5d8ff" stroke-width="6"/>`;
        s += `<rect x="492" y="${303 - 70 * e}" width="56" height="${70 * e}" fill="#74c0fc" opacity="0.7"/>`;
        for (let k = 0; k < 8; k++) { const yy = 290 - ((t * 260 + k * 30) % 220); s += `<circle cx="${502 + (k * 13) % 40}" cy="${yy}" r="3.5" fill="#4dabf7" opacity="${e}"/>`; }
        s += `<path d="M550 75 H585" stroke="#4dabf7" stroke-width="5"/><text x="590" y="72" font-size="12" font-weight="700" fill="#1c7ed6">N₂</text><text x="590" y="86" font-size="10" fill="#1c7ed6">−196 °C</text>`;
        s += `<path d="M550 180 H585" stroke="#adb5bd" stroke-width="4"/><text x="590" y="177" font-size="12" font-weight="700" fill="#495057">Ar</text><text x="590" y="191" font-size="10" fill="#495057">−186 °C</text>`;
        s += `<path d="M550 290 H585" stroke="#228be6" stroke-width="5"/><text x="590" y="287" font-size="12" font-weight="700" fill="#1864ab">O₂ (fl.)</text><text x="590" y="301" font-size="10" fill="#1864ab">−183 °C</text>`;
      }
      // Fließpunkte
      const dot = (x, y, c) => `<circle cx="${x}" cy="${y}" r="4" fill="${c}"/>`;
      const ph = (t * 3) % 1;
      if (i <= 2) s += dot(20 + 300 * ph, 70, "#868e96");
      if (i === 3 || i === 4) s += dot(350, 110 + 165 * ph, "#e03131");
      if (i >= 5) { s += dot(350, 110 + 165 * ph, "#e03131"); s += dot(390, 298 - 200 * ph, "#1c7ed6"); }
      svg.innerHTML = s;
    }
    const player = stepper(box, steps, draw);
    return player.stop;
  };

  // ----------------------- Graphit und Diamant -----------------------
  function diamondAtoms() {
    // Ausschnitt um ein Atom: Nachbarn bis zur 3. Schale, alle über Bindungen verbunden
    const fcc = [[0, 0, 0], [0, 0.5, 0.5], [0.5, 0, 0.5], [0.5, 0.5, 0]];
    const pts = [];
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) for (let k = -2; k <= 2; k++) {
      fcc.forEach((f) => [[0, 0, 0], [0.25, 0.25, 0.25]].forEach((b) => {
        const p = [f[0] + b[0] + i, f[1] + b[1] + j, f[2] + b[2] + k];
        if (Math.hypot(p[0] - 0.125, p[1] - 0.125, p[2] - 0.125) < 0.86) pts.push(p);
      }));
    }
    const atoms = pts.map((p) => p.map((v) => (v - 0.125) * 1.9));
    const bonds = [];
    const d0 = Math.sqrt(3) / 4 * 1.9;
    atoms.forEach((a, i) => atoms.forEach((b, j) => { if (j > i && Math.abs(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) - d0) < 0.02) bonds.push([i, j]); }));
    // Atome ohne Bindung weglassen
    const used = new Set(bonds.flat());
    const keep = atoms.map((_, i) => used.has(i));
    const idx = []; let n = 0; keep.forEach((k, i) => { idx[i] = k ? n++ : -1; });
    return { atoms: atoms.filter((_, i) => keep[i]), bonds: bonds.map(([a, b]) => [idx[a], idx[b]]) };
  }

  function graphiteAtoms() {
    // Bienenwaben-Ausschnitt, Schichten ABA, Abstand 335 pm bei C–C 142 pm
    const a = 0.42, sp = a * 335 / 142;
    const atoms = [], bonds = [], layerOf = [];
    const a1 = [1.5 * a, Math.sqrt(3) / 2 * a], a2 = [1.5 * a, -Math.sqrt(3) / 2 * a];
    for (let L = 0; L < 3; L++) {
      const shift = L === 1 ? a : 0; // Schicht B ist verschoben
      const start = atoms.length;
      for (let i = -5; i <= 5; i++) for (let j = -5; j <= 5; j++) {
        [0, a].forEach((bx) => {
          const x = i * a1[0] + j * a2[0] + bx + shift - a / 2, z = i * a1[1] + j * a2[1];
          if (Math.hypot(x, z) < 0.98) { atoms.push([x, (1 - L) * sp, z]); layerOf.push(L); }
        });
      }
      for (let p = start; p < atoms.length; p++) for (let q = p + 1; q < atoms.length; q++) {
        const d = Math.hypot(atoms[p][0] - atoms[q][0], atoms[p][2] - atoms[q][2]);
        if (Math.abs(d - a) < 0.02) bonds.push([p, q]);
      }
    }
    return { atoms, bonds, layerOf, sp };
  }

  A.carbon = function (box) {
    const st = { ay: 0.6, ax: 0.35, auto: true, form: "diamond", t: 0 };
    const D = diamondAtoms(), G = graphiteAtoms();
    box.innerHTML = `
      <div class="toggle" role="group" aria-label="Modifikation"><button data-f="diamond" class="on">Diamant</button><button data-f="graphite">Graphit</button></div>
      <div class="anim-stage"><svg viewBox="0 0 600 360" id="cb-svg"></svg></div>
      <p class="muted small">Ziehen zum Drehen.</p>
      <div class="table-wrap"><table class="compare">
        <thead><tr><th></th><th>Diamant</th><th>Graphit</th></tr></thead>
        <tbody>
          <tr><td>Hybridisierung</td><td>sp³, tetraedrisch (109,5°)</td><td>sp², trigonal-planar (120°)</td></tr>
          <tr><td>Struktur</td><td>dreidimensionales Netz aus Einfachbindungen</td><td>Schichten aus Sechsringen, delokalisierte π-Elektronen</td></tr>
          <tr><td>C–C-Abstand</td><td>154 pm</td><td>142 pm in der Schicht, 335 pm zwischen den Schichten</td></tr>
          <tr><td>Zusammenhalt</td><td>nur kovalente Bindungen</td><td>kovalent in der Schicht, zwischen den Schichten nur Van-der-Waals-Kräfte</td></tr>
          <tr><td>Härte</td><td>härtester natürlicher Stoff (Mohs 10)</td><td>weich, Schichten gleiten (Mohs 1–2), Bleistift, Schmiermittel</td></tr>
          <tr><td>Elektrische Leitfähigkeit</td><td>Isolator (alle Elektronen in σ-Bindungen)</td><td>leitet entlang der Schichten (π-Elektronen)</td></tr>
          <tr><td>Wärmeleitfähigkeit</td><td>sehr hoch</td><td>gut, entlang der Schichten</td></tr>
          <tr><td>Dichte</td><td>3,51 g/cm³</td><td>2,26 g/cm³</td></tr>
          <tr><td>Aussehen</td><td>farblos, durchsichtig, stark lichtbrechend</td><td>schwarz-grau, metallisch glänzend, undurchsichtig</td></tr>
          <tr><td>Stabilität</td><td>bei Normalbedingungen metastabil, entsteht bei hohem Druck</td><td>thermodynamisch stabile Form bei Normalbedingungen</td></tr>
        </tbody></table></div>`;
    const svg = box.querySelector("#cb-svg");
    function draw() {
      const M = st.form === "diamond" ? D : G;
      const S = st.form === "diamond" ? 105 : 112, cx = 300, cy = st.form === "diamond" ? 180 : 200;
      const P = M.atoms.map((p) => { const r = rot3(p, st.ay, st.ax); return [cx + r[0] * S, cy - r[1] * S, r[2]]; });
      let s = "";
      const items = [];
      M.bonds.forEach(([a, b]) => items.push({ z: (P[a][2] + P[b][2]) / 2 - 0.01, svg: `<line x1="${P[a][0].toFixed(1)}" y1="${P[a][1].toFixed(1)}" x2="${P[b][0].toFixed(1)}" y2="${P[b][1].toFixed(1)}" stroke="#495057" stroke-width="${(4 + P[a][2] * 1.2).toFixed(1)}" stroke-linecap="round" opacity="${(0.55 + 0.3 * ((P[a][2] + 1.5) / 3)).toFixed(2)}"/>` }));
      if (st.form === "graphite") {
        // Van-der-Waals-Abstand andeuten
        const cA = rot3([-1.25, G.sp, -1.0], st.ay, st.ax), cB = rot3([-1.25, 0, -1.0], st.ay, st.ax);
        s += `<line x1="${cx + cA[0] * S}" y1="${cy - cA[1] * S}" x2="${cx + cB[0] * S}" y2="${cy - cB[1] * S}" stroke="#ae3ec9" stroke-width="2" stroke-dasharray="4 4"/><text x="${cx + cA[0] * S - 8}" y="${(cy - (cA[1] + cB[1]) / 2 * S).toFixed(1)}" font-size="12" fill="#ae3ec9" text-anchor="end">335 pm</text>`;
      }
      P.forEach((p, i) => {
        const r = 9 + p[2] * 2.2;
        const col = st.form === "graphite" ? ["#495057", "#0c8599", "#495057"][G.layerOf[i]] : "#5c7cfa";
        items.push({ z: p[2], svg: `<circle cx="${p[0].toFixed(1)}" cy="${p[1].toFixed(1)}" r="${Math.max(4, r).toFixed(1)}" fill="${col}" stroke="#fff" stroke-width="1.5"/>` });
      });
      if (st.form === "graphite" && !prefersReduced) {
        // wandernde π-Elektronen innerhalb einer Schicht
        for (let k = 0; k < 6; k++) {
          const L = k % 3;
          const ids = G.layerOf.map((l, i) => (l === L ? i : -1)).filter((i) => i >= 0);
          const a = ids[Math.floor((st.t / 400 + k * 7) % ids.length)];
          const p = P[a];
          items.push({ z: p[2] + 0.02, svg: `<circle cx="${p[0].toFixed(1)}" cy="${(p[1] - 10).toFixed(1)}" r="4" fill="#fab005" stroke="#e67700"/>` });
        }
      }
      items.sort((a, b) => a.z - b.z).forEach((it) => { s += it.svg; });
      s += `<text x="16" y="28" font-size="16" font-weight="800" fill="#495057">${st.form === "diamond" ? "Diamant: jedes C hat 4 Nachbarn (sp³)" : "Graphit: jedes C hat 3 Nachbarn (sp²), Schichten ABA"}</text>`;
      if (st.form === "graphite") s += `<text x="16" y="48" font-size="12" fill="#e67700">● delokalisierte π-Elektronen bewegen sich in der Schicht</text>`;
      svg.innerHTML = s;
    }
    box.querySelectorAll(".toggle button").forEach((b) => b.addEventListener("click", () => {
      st.form = b.dataset.f;
      st.ax = st.form === "graphite" ? 0.42 : 0.35;
      box.querySelectorAll(".toggle button").forEach((x) => x.classList.toggle("on", x === b));
      draw();
    }));
    orbit(svg, st, draw);
    const spin = loop((dt) => { st.t += dt; if (st.auto && !prefersReduced) st.ay += dt * 0.0004; draw(); });
    spin.play();
    draw();
    return () => spin.pause();
  };


})();
