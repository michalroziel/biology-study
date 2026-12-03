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
      { key: "denat", name: "Denaturierung", temp: 95, text: "Bei ca. 95 °C lösen sich die Wasserstoffbrücken: Der DNA-Doppelstrang trennt sich in zwei Einzelstränge." },
      { key: "anneal", name: "Annealing (Primer-Anlagerung)", temp: 55, text: "Bei ca. 50–65 °C lagern sich die beiden Primer komplementär an das 3′-Ende ihres Einzelstrangs an." },
      { key: "elong", name: "Elongation", temp: 72, text: "Bei 72 °C verlängert die hitzestabile Taq-Polymerase die Primer in 5′→3′-Richtung mit dNTPs." }
    ];
    const DUR = opts.phaseMs || 2600;
    const MAXC = opts.maxCycles || 30;
    const st = { cycle: 0, phase: -1, t: 1 }; // phase -1 = Ausgangszustand

    box.innerHTML = `
      <div class="anim-stage"><svg viewBox="0 0 600 300" id="pcr-svg"></svg></div>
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

    const X0 = 100, X1 = 500, PL = 60; // Strang von X0 bis X1, Primerlänge PL
    const line = (x1, y1, x2, y2, cls, extra = "") => `<line class="${cls}" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" ${extra}/>`;
    const rungs = (xa, xb, y1, y2, op) => {
      let s = "";
      for (let x = xa + 6; x < xb - 2; x += 14) s += line(x, y1, x, y2, "rung", `opacity="${op}"`);
      return s;
    };
    const label = (x, y, t, anchor = "middle") => `<text x="${x}" y="${y}" font-size="12" fill="#555" text-anchor="${anchor}">${t}</text>`;

    function draw() {
      const { phase, t } = st;
      const k = phase === -1 ? 0 : 1; // getrennt?
      const sep = phase === 0 ? t : k;
      const yTop = 92 - 40 * sep, yBot = 108 + 40 * sep;
      let s = `<defs><marker id="arr" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" fill="#888"/></marker></defs>`;
      s += `<style>
        .tpl1{stroke:#1c64c4;stroke-width:5;stroke-linecap:round}
        .tpl2{stroke:#c4321c;stroke-width:5;stroke-linecap:round}
        .pF{stroke:#2b9348;stroke-width:5;stroke-linecap:round}
        .pR{stroke:#e8890c;stroke-width:5;stroke-linecap:round}
        .rung{stroke:#9aa;stroke-width:1.5}
        .axis{stroke:#999;stroke-width:1}
      </style>`;
      // Rungs (Basenpaare) zwischen den Templates, solange gepaart
      if (phase <= 0) s += rungs(X0, X1, yTop + 3, yBot - 3, phase === -1 ? 1 : 1 - t);
      s += line(X0, yTop, X1, yTop, "tpl1") + line(X0, yBot, X1, yBot, "tpl2");
      s += label(X0 - 14, yTop + 4, "5′", "end") + label(X1 + 14, yTop + 4, "3′", "start");
      s += label(X0 - 14, yBot + 4, "3′", "end") + label(X1 + 14, yBot + 4, "5′", "start");

      if (phase >= 1) {
        const a = phase === 1 ? t : 1;
        const yF = yBot - 12 + (1 - a) * 40, yR = yTop + 12 - (1 - a) * 40;
        // Vorwärtsprimer am 3′-Ende des unteren Strangs (links), Rückwärtsprimer am 3′-Ende des oberen (rechts)
        let grow = phase === 2 ? t : 0;
        const fEnd = X0 + PL + (X1 - X0 - PL) * grow;
        const rEnd = X1 - PL - (X1 - X0 - PL) * grow;
        if (phase === 2) {
          s += rungs(X0, fEnd, yF + 3, yBot - 3, 1) + rungs(rEnd, X1, yTop + 3, yR - 3, 1);
        }
        s += line(X0, yF, fEnd, yF, "pF", `opacity="${a}"`) + line(rEnd, yR, X1, yR, "pR", `opacity="${a}"`);
        if (phase === 1) {
          s += label(X0 + PL / 2, yF + 22, "Primer (vorwärts)") + label(X1 - PL / 2, yR - 14, "Primer (rückwärts)");
        }
        if (phase === 2 && t < 1) {
          s += `<ellipse cx="${fEnd}" cy="${yF}" rx="16" ry="11" fill="#7b61c4" opacity="0.85"/>` + `<text x="${fEnd}" y="${yF + 4}" font-size="10" fill="#fff" text-anchor="middle">Taq</text>`;
          s += `<ellipse cx="${rEnd}" cy="${yR}" rx="16" ry="11" fill="#7b61c4" opacity="0.85"/>` + `<text x="${rEnd}" y="${yR + 4}" font-size="10" fill="#fff" text-anchor="middle">Taq</text>`;
          s += line(fEnd + 22, yF, fEnd + 40, yF, "axis", 'marker-end="url(#arr)"') + line(rEnd - 22, yR, rEnd - 40, yR, "axis", 'marker-end="url(#arr)"');
        }
        if (phase === 2 && t >= 1) s += label(300, 186, "Aus einem Doppelstrang sind zwei geworden.");
      } else if (phase === -1) {
        s += label(300, 150, "Doppelsträngige Ausgangs-DNA (Template)");
      }

      // Temperaturkurve eines Zyklus
      const gx0 = 70, gx1 = 560, gy = (T) => 290 - (T - 40) * 1.2;
      const seg = (gx1 - gx0) / 3;
      let pts = [];
      PHASES.forEach((p, i) => { pts.push([gx0 + i * seg, gy(p.temp)], [gx0 + (i + 1) * seg, gy(p.temp)]); });
      s += line(gx0, 290, gx1, 290, "axis") + line(gx0, 290, gx0, 205, "axis");
      s += `<polyline points="${pts.map((p) => p.join(",")).join(" ")}" fill="none" stroke="#c4321c" stroke-width="2"/>`;
      PHASES.forEach((p, i) => { s += label(gx0 + (i + 0.5) * seg, gy(p.temp) - 6, `${p.temp} °C`); });
      s += label(gx0 - 6, 212, "T", "end");
      if (phase >= 0) {
        const cx = gx0 + (phase + t) * seg;
        s += `<circle cx="${cx}" cy="${gy(PHASES[phase].temp)}" r="6" fill="#1c64c4"/>`;
      }
      svg.innerHTML = s;

      // Infobereich
      const p = PHASES[phase];
      $("#pcr-step-name").textContent = phase === -1 ? "Start" : `${p.name}`;
      $("#pcr-text").textContent = phase === -1
        ? "Ein Zyklus besteht aus drei Temperaturschritten. Starte die Animation oder gehe schrittweise vor."
        : p.text;
      $("#pcr-cycle").textContent = st.cycle;
      $("#pcr-temp").textContent = phase === -1 ? "–" : `${p.temp} °C`;
      const done = phase === 2 && t >= 1 ? st.cycle : st.cycle - 1;
      const copies = Math.pow(2, Math.max(0, done));
      $("#pcr-copies").textContent = copies >= 1e6 ? `≈ ${fmt(Math.round(copies / 1e6))} Mio.` : fmt(copies);
    }

    function advancePhase() {
      if (st.phase === 2 || st.phase === -1) {
        if (st.cycle >= MAXC) { anim.pause(); setPlayLabel(); return false; }
        st.cycle += 1; st.phase = 0;
      } else {
        st.phase += 1;
      }
      st.t = 0;
      return true;
    }

    const anim = loop((dt) => {
      st.t += dt / DUR;
      if (st.t >= 1) {
        st.t = 1;
        draw();
        // kurze Pause am Ende jedes Schritts, dann weiter
        st.hold = (st.hold || 0) + dt;
        if (st.hold < 500) return;
        st.hold = 0;
        if (!advancePhase()) return;
      }
      draw();
    });

    const setPlayLabel = () => { $("#pcr-play").textContent = anim.running ? "⏸ Pause" : "▶ Start"; };
    $("#pcr-play").addEventListener("click", () => { anim.running ? anim.pause() : anim.play(); setPlayLabel(); });
    $("#pcr-step").addEventListener("click", () => {
      anim.pause(); setPlayLabel();
      if (st.t < 1) st.t = 1; else advancePhase();
      if (prefersReduced) st.t = 1;
      draw();
      if (st.t < 1) { // Schritt einmal abspielen
        const one = loop((dt) => { st.t = Math.min(1, st.t + dt / DUR); draw(); if (st.t >= 1) one.pause(); });
        one.play();
      }
    });
    $("#pcr-reset").addEventListener("click", () => { anim.pause(); Object.assign(st, { cycle: 0, phase: -1, t: 1, hold: 0 }); setPlayLabel(); draw(); });
    $("#pcr-speed").addEventListener("change", (e) => { anim.speed = Number(e.target.value); });
    draw();
    return () => anim.pause();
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
    let t = 0, stained = true, revealed = false;

    box.innerHTML = `
      <div class="anim-stage"><svg viewBox="0 0 600 400" id="gel-svg"></svg></div>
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

    const GX0 = 110, GX1 = 520, GY0 = 50, GY1 = 370, WELL = 62, TRAVEL = 285;
    const laneW = (GX1 - GX0) / Math.max(1, lanes.length);
    const laneX = (i) => GX0 + laneW * (i + 0.5);

    function draw() {
      const dark = opts.mode === "agarose";
      let s = `<rect x="${GX0}" y="${GY0}" width="${GX1 - GX0}" height="${GY1 - GY0}" rx="6" fill="${dark ? "#1d2633" : "#eef2f7"}" stroke="#8892a0"/>`;
      // Elektroden
      s += `<text x="${(GX0 + GX1) / 2}" y="30" font-size="15" text-anchor="middle" fill="#333">− Kathode</text>`;
      s += `<text x="${(GX0 + GX1) / 2}" y="392" font-size="15" text-anchor="middle" fill="#c4321c">+ Anode</text>`;
      s += `<line x1="560" y1="80" x2="560" y2="340" stroke="#888" stroke-width="2" marker-end="url(#ga)"/>`;
      s += `<text x="572" y="215" font-size="12" fill="#666" transform="rotate(90 572 215)" text-anchor="middle">Laufrichtung</text>`;
      s += `<defs><marker id="ga" viewBox="0 0 10 10" refX="5" refY="5" markerWidth="7" markerHeight="7" orient="auto"><path d="M0,0 L10,5 L0,10 z" fill="#888"/></marker></defs>`;
      let lastLabelY = -Infinity;
      lanes.forEach((lane, i) => {
        const x = laneX(i), w = laneW * 0.62;
        s += `<rect x="${x - w / 2}" y="${WELL - 8}" width="${w}" height="8" fill="${dark ? "#0b1018" : "#c9d1dc"}" stroke="#8892a0" stroke-width="0.8"/>`;
        s += `<text x="${x}" y="${GY0 - 2}" font-size="13" text-anchor="middle" fill="#333" dy="-2">${esc(lane.short || i + 1)}</text>`;
        // Farbstofffront läuft mit
        const dy = WELL + 4 + t * TRAVEL * 1.0;
        if (t > 0) s += `<rect x="${x - w / 2}" y="${dy - 2}" width="${w}" height="4" fill="#4c6ef5" opacity="0.35"/>`;
        if (!stained) return;
        (lane.bands || []).forEach((b) => {
          const size = typeof b === "number" ? b : b.size;
          const amount = typeof b === "number" ? 1 : b.amount || 1;
          const y = WELL + 2 + t * TRAVEL * mobility(size);
          const col = dark ? `rgba(255,170,60,${Math.min(1, 0.45 + 0.35 * amount)})` : `rgba(25,55,140,${Math.min(1, 0.4 + 0.35 * amount)})`;
          s += `<rect x="${x - w / 2}" y="${y}" width="${w}" height="${3 + amount * 1.5}" rx="1.5" fill="${col}"/>`;
          if (lane.marker && t > 0.15 && y - lastLabelY >= 14) {
            lastLabelY = y;
            s += `<text x="${GX0 - 8}" y="${y + 5}" font-size="14" text-anchor="end" fill="#333">${fmt(size)} ${unit}</text>`;
          }
        });
      });
      svg.innerHTML = s;
      $("#gel-text").textContent = t === 0
        ? (opts.startText || "Proben sind in die Taschen geladen. Schalte den Strom ein.")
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

    const anim = loop((dt) => {
      t = Math.min(1, t + dt / RUN_MS);
      draw();
      if (t >= 1) { anim.pause(); setLabel(); }
    });
    const setLabel = () => { $("#gel-play").textContent = anim.running ? "⏸ Strom aus" : t >= 1 ? "✓ Fertig" : "▶ Strom an"; };
    $("#gel-play").addEventListener("click", () => {
      if (t >= 1) return;
      if (prefersReduced) { t = 1; draw(); setLabel(); return; }
      anim.running ? anim.pause() : anim.play(); setLabel();
    });
    $("#gel-reset").addEventListener("click", () => { anim.pause(); t = 0; revealed = false; legend(); setLabel(); draw(); });
    $("#gel-pct").addEventListener("change", (e) => { pct = Number(e.target.value); draw(); });
    $("#gel-stain").addEventListener("change", (e) => { stained = e.target.checked; draw(); });
    legend();
    draw();
    return () => anim.pause();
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

})();
