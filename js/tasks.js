/* Interaktive Aufgaben für das Quiz. Ein Thema listet sie in seiner JSON-Datei
 * unter "tasks". Jede Aufgabe hat einen "type":
 *
 *   order  Schritte in die richtige Reihenfolge bringen      (sets mit steps)
 *   match  Paare zuordnen bzw. in Gruppen einsortieren        (sets oder fromItems)
 *   label  nummerierte Teile einer Zellskizze benennen        (diagram, n)
 *   calc   Rechenaufgabe mit Zufallswerten                    (generator)
 *
 * Tasks.makers(topic, spec) liefert Funktionen, die je eine Frage erzeugen.
 * Tasks.render / check / answerText / correctText werden von app.js genutzt. */
(function () {
  "use strict";

  // ---------- Hilfen ----------
  function esc(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const randInt = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
  const de = (n, digits = 2) => Number(n).toLocaleString("de-DE", { maximumFractionDigits: digits });

  // Zahl aus deutscher oder englischer Schreibweise lesen: "1.024", "1024", "0,25", "2,5e3"
  function parseNumber(raw) {
    let s = String(raw || "").trim().replace(/\s/g, "").replace(/[·×x]10\^?/i, "e");
    if (!s) return NaN;
    if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
    else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
    return Number(s);
  }

  // ---------- Aufgaben erzeugen ----------
  const T = {};

  T.order = (topic, spec) => (spec.sets || []).map((set) => () => {
    let start = shuffle(set.steps);
    while (start.length > 1 && start.every((s, i) => s === set.steps[i])) start = shuffle(set.steps);
    return { kind: "order", prompt: set.prompt || spec.prompt || "Bringe die Schritte in die richtige Reihenfolge.", correct: set.steps, start, explanation: set.explanation || "" };
  });

  function matchFromItems(topic, spec) {
    const f = spec.fromItems;
    let pool = (topic.items || []).filter((i) => i[f.left] != null && i[f.right] != null);
    if (f.groupBy) {
      const g = pick([...new Set(pool.map((i) => i[f.groupBy]))]);
      pool = pool.filter((i) => i[f.groupBy] === g);
    }
    // keine doppelten rechten Werte, außer beim Einsortieren in Gruppen
    const chosen = [];
    for (const it of shuffle(pool)) {
      if (chosen.length >= (f.n || 4)) break;
      if (!f.allChoices && chosen.some((c) => c[f.right] === it[f.right])) continue;
      chosen.push(it);
    }
    const visual = spec.leftVisual ? f.left : null;
    const lefts = chosen.map((it, k) => (visual ? { visual: { itemId: it.id, field: visual }, text: `Bild ${k + 1}` } : { text: String(it[f.left]) }));
    const correct = chosen.map((it) => String(it[f.right]));
    const choices = f.allChoices
      ? [...new Set((topic.items || []).map((i) => String(i[f.right])))].sort()
      : shuffle(correct);
    return { kind: "match", prompt: spec.prompt, lefts, correct, choices, explanation: spec.explanation || "" };
  }

  T.match = (topic, spec) => {
    if (spec.fromItems) return Array.from({ length: spec.count || 5 }, () => () => matchFromItems(topic, spec));
    return (spec.sets || []).map((set) => () => {
      const pairs = shuffle(set.pairs);
      return {
        kind: "match",
        prompt: set.prompt || spec.prompt,
        lefts: pairs.map((p) => ({ text: p[0] })),
        correct: pairs.map((p) => p[1]),
        choices: set.choices || shuffle(pairs.map((p) => p[1])),
        explanation: set.explanation || ""
      };
    });
  };

  T.label = (topic, spec) => Array.from({ length: spec.count || 4 }, () => () => {
    const field = spec.field || "cell";
    const diagram = spec.diagram || pick(["tier", "pflanze"]);
    const nameOf = (part) => {
      const its = (topic.items || []).filter((i) => i[field] && i[field].part === part);
      return (its.find((i) => i[field].diagram === diagram) || its[0] || { name: part }).name;
    };
    const parts = shuffle(CellDiagram.partsOf(diagram)).slice(0, spec.n || 4);
    const correct = parts.map(nameOf);
    const extra = shuffle(CellDiagram.partsOf(diagram).filter((p) => !parts.includes(p))).slice(0, 2).map(nameOf);
    return {
      kind: "label",
      prompt: spec.prompt || `Benenne die markierten Bestandteile der ${diagram === "pflanze" ? "Pflanzen" : "Tier"}zelle.`,
      diagram, parts, correct,
      choices: shuffle(correct.concat(extra)),
      explanation: ""
    };
  });

  // ---------- Rechenaufgaben ----------
  const CALC = {};

  CALC.pcrCopies = () => {
    const c0 = pick([1, 1, 2, 5, 10, 50, 100]);
    const n = randInt(3, 12);
    const v = c0 * Math.pow(2, n);
    return {
      prompt: `In einem PCR-Ansatz ${c0 === 1 ? "liegt 1 Kopie" : `liegen ${de(c0)} Kopien`} der Ziel-DNA vor. Wie viele Kopien sind es theoretisch nach ${n} Zyklen?`,
      answer: v, tolerance: { rel: 0.001 }, unit: "Kopien",
      explanation: `N = N₀ · 2ⁿ = ${de(c0)} · 2^${n} = ${de(v)}`
    };
  };

  CALC.dilution = () => {
    const c1 = pick([1, 2, 5, 10, 20, 50]);
    const v2 = pick([100, 200, 250, 500, 1000]);
    let c2 = pick([0.1, 0.2, 0.25, 0.5, 1, 2]);
    if (c2 >= c1) c2 = c1 / 10;
    const unit = pick(["mg/ml", "mM", "µg/µl"]);
    const v1 = (c2 * v2) / c1;
    return {
      prompt: `Du hast eine Stammlösung mit ${de(c1)} ${unit}. Wie viel µl davon brauchst du für ${de(v2)} µl einer Lösung mit ${de(c2)} ${unit}?`,
      answer: v1, tolerance: { rel: 0.01 }, unit: "µl",
      explanation: `c₁ · V₁ = c₂ · V₂ → V₁ = ${de(c2)} · ${de(v2)} / ${de(c1)} = ${de(v1)} µl (Rest mit Puffer auffüllen: ${de(v2 - v1)} µl)`
    };
  };

  CALC.tmWallace = () => {
    const len = randInt(16, 22);
    let seq = "";
    for (let i = 0; i < len; i++) seq += pick("ACGT".split(""));
    const at = (seq.match(/[AT]/g) || []).length, gc = len - at;
    const tm = 2 * at + 4 * gc;
    return {
      prompt: `Berechne die Schmelztemperatur des Primers mit der Wallace-Regel: 5′-${seq}-3′`,
      answer: tm, tolerance: { abs: 0.5 }, unit: "°C",
      explanation: `Tm = 2 · (A+T) + 4 · (G+C) = 2 · ${at} + 4 · ${gc} = ${tm} °C. Die Regel ist eine Faustformel für kurze Primer (ca. 14–20 nt).`
    };
  };

  CALC.a260 = () => {
    const a = randInt(10, 90) / 100;
    const d = pick([1, 10, 20, 50, 100]);
    const kind = pick([["doppelsträngige DNA", 50], ["RNA", 40]]);
    const c = a * kind[1] * d;
    return {
      prompt: `Eine Probe ${kind[0]} wird ${d === 1 ? "unverdünnt" : `1:${d} verdünnt`} gemessen und hat eine Absorption von A₂₆₀ = ${de(a)}. Wie hoch ist die Konzentration der unverdünnten Probe in µg/ml?`,
      answer: c, tolerance: { rel: 0.01 }, unit: "µg/ml",
      explanation: `A₂₆₀ = 1 entspricht ${kind[1]} µg/ml ${kind[0]}. c = ${de(a)} · ${kind[1]} µg/ml${d === 1 ? "" : ` · ${d}`} = ${de(c)} µg/ml`
    };
  };

  CALC.molarity = () => {
    const s = pick([["NaCl", 58.44], ["KCl", 74.55], ["Glucose", 180.16], ["Tris", 121.14], ["EDTA-Dinatriumsalz-Dihydrat", 372.24]]);
    const c = pick([0.05, 0.1, 0.15, 0.25, 0.5, 1]);
    const v = pick([100, 250, 500, 1000]);
    const m = c * (v / 1000) * s[1];
    return {
      prompt: `Wie viel Gramm ${s[0]} (M = ${de(s[1])} g/mol) brauchst du für ${de(v)} ml einer ${de(c)}-molaren Lösung?`,
      answer: m, tolerance: { rel: 0.01 }, unit: "g",
      explanation: `m = c · V · M = ${de(c)} mol/l · ${de(v / 1000, 3)} l · ${de(s[1])} g/mol = ${de(m, 3)} g`
    };
  };

  CALC.proteinMass = () => {
    const n = randInt(15, 90) * 10;
    const m = (n * 110) / 1000;
    return {
      prompt: `Ein Protein besteht aus ${de(n)} Aminosäuren. Schätze seine Masse in kDa (mittlere Masse einer Aminosäure im Protein ≈ 110 Da).`,
      answer: m, tolerance: { rel: 0.03 }, unit: "kDa",
      explanation: `${de(n)} · 110 Da = ${de(n * 110)} Da ≈ ${de(m, 1)} kDa`
    };
  };

  // Gel mit Marker und unbekannter Bande als SVG
  function gelSvg(marker, sample, unit, lo, hi, dark) {
    const mob = (s) => 0.06 + 0.9 * Math.max(0, Math.min(1, (Math.log10(hi) - Math.log10(s)) / (Math.log10(hi) - Math.log10(lo))));
    const Y0 = 30, TR = 250;
    let s = `<svg class="gel-static" viewBox="0 0 320 310" xmlns="http://www.w3.org/2000/svg">`;
    s += `<rect x="100" y="20" width="200" height="280" rx="5" fill="${dark ? "#1d2633" : "#eef2f7"}" stroke="#8892a0"/>`;
    s += `<text x="150" y="14" font-size="13" text-anchor="middle">M</text><text x="250" y="14" font-size="13" text-anchor="middle">Probe</text>`;
    const col = dark ? "#ffaa3c" : "#19378c";
    marker.forEach((m) => {
      const y = Y0 + TR * mob(m);
      s += `<rect x="122" y="${y}" width="56" height="4" rx="1.5" fill="${col}"/>`;
      s += `<text x="92" y="${y + 5}" font-size="12" text-anchor="end">${de(m)} ${unit}</text>`;
    });
    s += `<rect x="222" y="${Y0 + TR * mob(sample)}" width="56" height="5" rx="1.5" fill="${col}"/>`;
    return s + "</svg>";
  }

  CALC.gelSize = () => {
    const marker = [10000, 6000, 4000, 3000, 2000, 1500, 1000, 750, 500, 250];
    const sample = pick([350, 600, 800, 1200, 1800, 2500, 3500, 5000, 7000]);
    return {
      prompt: "Lies am Agarosegel ab: Wie groß ist das DNA-Fragment der Probe ungefähr (in bp)?",
      figure: gelSvg(marker, sample, "bp", 400, 12000, true),
      answer: sample, tolerance: { rel: 0.2 }, unit: "bp",
      explanation: `Die Bande liegt bei etwa ${de(sample)} bp. Abweichungen bis 20 % zählen als richtig. Die Laufstrecke hängt ungefähr linear vom Logarithmus der Größe ab.`
    };
  };

  CALC.sdsMass = () => {
    const marker = [250, 150, 100, 75, 50, 37, 25, 20, 15, 10];
    const sample = pick([18, 22, 30, 42, 55, 66, 85, 120]);
    return {
      prompt: "Lies am SDS-Gel ab: Welche Masse hat das Protein der Probe ungefähr (in kDa)?",
      figure: gelSvg(marker, sample, "kDa", 10, 200, false),
      answer: sample, tolerance: { rel: 0.2 }, unit: "kDa",
      explanation: `Die Bande liegt bei etwa ${de(sample)} kDa. Abweichungen bis 20 % zählen als richtig.`
    };
  };

  T.calc = (topic, spec) => Array.from({ length: spec.count || 5 }, () => () => {
    const gen = CALC[spec.generator];
    if (!gen) throw new Error(`Unbekannter Rechenaufgaben-Typ: ${spec.generator}`);
    return Object.assign({ kind: "numeric" }, gen());
  });

  function makers(topic, spec) {
    const f = T[spec.type];
    return f ? f(topic, spec) : [];
  }

  // ---------- Darstellung ----------
  function selectHtml(choices, i) {
    return `<select class="task-select" data-i="${i}"><option value="">– wählen –</option>${choices.map((c) => `<option>${esc(c)}</option>`).join("")}</select>`;
  }

  function render(q, el, ctx) {
    if (q.kind === "order") {
      el.innerHTML = `<p class="muted small">Ziehen oder mit den Pfeilen verschieben.</p><ol class="order-list">${q.start.map((s) => `
        <li draggable="true"><span class="grip">⠿</span><span class="txt">${esc(s)}</span>
          <span class="moves"><button type="button" data-m="-1" aria-label="nach oben">↑</button><button type="button" data-m="1" aria-label="nach unten">↓</button></span></li>`).join("")}</ol>`;
      const list = el.querySelector(".order-list");
      list.addEventListener("click", (e) => {
        const b = e.target.closest("button[data-m]");
        if (!b || list.classList.contains("locked")) return;
        const li = b.closest("li");
        if (b.dataset.m === "-1" && li.previousElementSibling) list.insertBefore(li, li.previousElementSibling);
        if (b.dataset.m === "1" && li.nextElementSibling) list.insertBefore(li.nextElementSibling, li);
      });
      let dragged = null;
      list.addEventListener("dragstart", (e) => { dragged = e.target.closest("li"); dragged.classList.add("dragging"); });
      list.addEventListener("dragend", () => { if (dragged) dragged.classList.remove("dragging"); dragged = null; });
      list.addEventListener("dragover", (e) => {
        e.preventDefault();
        const over = e.target.closest("li");
        if (!dragged || !over || over === dragged || list.classList.contains("locked")) return;
        const r = over.getBoundingClientRect();
        list.insertBefore(dragged, e.clientY > r.top + r.height / 2 ? over.nextElementSibling : over);
      });
      return () => [...list.querySelectorAll(".txt")].map((x) => x.textContent);
    }

    if (q.kind === "match") {
      el.innerHTML = `<div class="match-rows ${q.lefts.some((l) => l.visual) ? "visual" : ""}">${q.lefts.map((l, i) => `
        <div class="match-row" data-i="${i}">
          <div class="left">${l.visual ? ctx.visualHtml(l.visual.itemId, l.visual.field, "small") : esc(l.text)}</div>
          <div class="right">${selectHtml(q.choices, i)}</div>
        </div>`).join("")}</div>`;
      ctx.drawVisuals(el);
      return () => [...el.querySelectorAll(".task-select")].map((s) => s.value);
    }

    if (q.kind === "label") {
      el.innerHTML = `<div class="structure" id="label-cell"></div>
        <div class="match-rows">${q.parts.map((_, i) => `
          <div class="match-row" data-i="${i}"><div class="left"><span class="pin-no">${i + 1}</span></div><div class="right">${selectHtml(q.choices, i)}</div></div>`).join("")}</div>`;
      const box = el.querySelector("#label-cell");
      box.innerHTML = CellDiagram.render({ diagram: q.diagram }, 1.45);
      CellDiagram.addPins(box.firstElementChild, q.diagram, q.parts);
      return () => [...el.querySelectorAll(".task-select")].map((s) => s.value);
    }

    if (q.kind === "numeric") {
      el.innerHTML = `${q.figure ? `<div class="anim-stage gel-figure">${q.figure}</div>` : ""}
        <div class="numeric"><input type="text" inputmode="decimal" id="num-in" autocomplete="off" placeholder="Ergebnis"> <span>${esc(q.unit || "")}</span></div>`;
      const inp = el.querySelector("#num-in");
      setTimeout(() => inp.focus(), 0);
      inp.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); ctx.submit(); }
      });
      return () => inp.value;
    }
    return () => null;
  }

  function check(q, ans) {
    if (q.kind === "order") return ans.every((s, i) => s === q.correct[i]);
    if (q.kind === "match" || q.kind === "label") return ans.every((s, i) => s === q.correct[i]);
    if (q.kind === "numeric") {
      const v = parseNumber(ans);
      if (!isFinite(v)) return false;
      const tol = q.tolerance || {};
      const allowed = Math.max(tol.abs || 0, (tol.rel || 0) * Math.abs(q.answer));
      return Math.abs(v - q.answer) <= allowed + 1e-9;
    }
    return false;
  }

  // Nach dem Prüfen: Zeilen grün/rot markieren, Eingaben sperren
  function reveal(q, el, ans) {
    if (q.kind === "order") {
      const list = el.querySelector(".order-list");
      list.classList.add("locked");
      [...list.children].forEach((li, i) => {
        li.draggable = false;
        li.classList.add(ans[i] === q.correct[i] ? "ok" : "bad");
      });
      return;
    }
    if (q.kind === "match" || q.kind === "label") {
      el.querySelectorAll(".match-row").forEach((row, i) => {
        const sel = row.querySelector("select");
        sel.disabled = true;
        const ok = ans[i] === q.correct[i];
        row.classList.add(ok ? "ok" : "bad");
        if (!ok) row.querySelector(".right").insertAdjacentHTML("beforeend", `<div class="fix">→ ${esc(q.correct[i])}</div>`);
      });
      return;
    }
    if (q.kind === "numeric") {
      const inp = el.querySelector("#num-in");
      inp.disabled = true;
      inp.classList.add(check(q, ans) ? "ok" : "bad");
    }
  }

  function answerText(q, ans) {
    if (q.kind === "order") return ans.join(" → ");
    if (q.kind === "match") return q.lefts.map((l, i) => `${l.text} = ${ans[i] || "–"}`).join("; ");
    if (q.kind === "label") return ans.map((a, i) => `${i + 1} = ${a || "–"}`).join("; ");
    if (q.kind === "numeric") return `${ans || "–"} ${q.unit || ""}`.trim();
    return String(ans);
  }

  function correctText(q) {
    if (q.kind === "order") return q.correct.join(" → ");
    if (q.kind === "match") return q.lefts.map((l, i) => `${l.text} = ${q.correct[i]}`).join("; ");
    if (q.kind === "label") return q.correct.map((c, i) => `${i + 1} = ${c}`).join("; ");
    if (q.kind === "numeric") return `${de(q.answer, 3)} ${q.unit || ""}`.trim();
    return "";
  }

  function score(q, ans) {
    if (q.kind === "match" || q.kind === "label" || q.kind === "order") {
      const right = ans.filter((s, i) => s === q.correct[i]).length;
      return `${right} von ${q.correct.length} richtig`;
    }
    return "";
  }

  window.Tasks = { makers, render, check, reveal, answerText, correctText, score, parseNumber };
})();
