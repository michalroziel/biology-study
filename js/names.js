/* Namensrätsel: Elementsymbole in Namen finden (Thema bioelements).
 * window.NameChem: Hilfen für die Aufgaben namespot, namehunt, namebio (js/tasks.js)
 * und die Animation nameExplorer („Namen-Zerleger“). Braucht js/periodic.js.
 * Gesucht wird nur innerhalb eines Wortes, Groß- und Kleinschreibung egal. */
(function () {
  "use strict";

  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  let symMap = null;
  function symbols() {
    if (!symMap) {
      symMap = new Map();
      (window.Periodic ? Periodic.ELEMENTS : []).forEach((e) => symMap.set(e.symbol.toLowerCase(), e));
    }
    return symMap;
  }
  // "fe" / "FE" / "Fe" → "Fe"
  const canon = (s) => (s ? s[0].toUpperCase() + s.slice(1).toLowerCase() : "");
  const element = (sym) => symbols().get(String(sym).toLowerCase()) || null;
  const isSymbol = (sym) => !!element(sym);

  // Buchstaben des Namens mit Wortnummer; Leerzeichen und Bindestriche trennen Wörter.
  function letters(name) {
    const out = [];
    let w = 0, prevLetter = false;
    for (const ch of String(name)) {
      const isL = /\p{L}/u.test(ch);
      if (isL) { if (!prevLetter && out.length) w++; out.push({ ch, word: w }); }
      prevLetter = isL;
    }
    return out;
  }

  // Alle Vorkommen von Elementsymbolen (1 oder 2 Buchstaben, innerhalb eines Wortes)
  function occurrences(name) {
    const L = letters(name), res = [];
    for (let i = 0; i < L.length; i++) {
      for (const len of [1, 2]) {
        if (i + len > L.length || L[i + len - 1].word !== L[i].word) continue;
        const s = L.slice(i, i + len).map((x) => x.ch).join("");
        if (/^[a-z]+$/i.test(s) && isSymbol(s)) res.push({ symbol: canon(s), start: i, len });
      }
    }
    return res;
  }
  // verschiedene Symbole in der Reihenfolge ihres ersten Auftretens
  function distinct(name) {
    return [...new Set(occurrences(name).map((o) => o.symbol))];
  }

  // Vollständige Zerlegung jedes Wortes in Symbole (oder null für das Wort)
  function split(name) {
    const L = letters(name);
    const words = [];
    L.forEach((x) => { (words[x.word] = words[x.word] || []).push(x.ch); });
    return words.map((chars) => {
      const w = chars.join("").toLowerCase(), n = w.length;
      const best = new Array(n + 1).fill(null);
      best[0] = [];
      for (let i = 0; i < n; i++) {
        if (!best[i]) continue;
        for (const len of [2, 1]) {
          const s = w.slice(i, i + len);
          if (i + len <= n && /^[a-z]+$/.test(s) && isSymbol(s)) {
            const cand = best[i].concat(canon(s));
            if (!best[i + len] || cand.length < best[i + len].length) best[i + len] = cand;
          }
        }
      }
      return { word: chars.join(""), parts: best[n] };
    });
  }

  const bioItem = (topic, sym) => (topic && topic.items || []).find((i) => i.symbol === canon(sym)) || null;

  window.NameChem = { letters, occurrences, distinct, split, element, isSymbol, canon, bioItem };

  // ---------- Animation: Namen-Zerleger ----------
  const A = (window.Animations = window.Animations || {});
  A.nameExplorer = function (box, opts, topic) {
    const names = (topic && topic.names) || ["Marie Curie"];
    const pickName = () => names[Math.floor(Math.random() * names.length)];
    box.innerHTML = `
      <div class="name-explorer">
        <div class="name-input-row">
          <input type="text" id="ne-in" autocomplete="off" spellcheck="false" placeholder="Name eintippen, z. B. aus der Klausur" aria-label="Name">
          <button type="button" class="btn secondary" id="ne-rand">🎲 Zufallsname</button>
        </div>
        <div class="spot-name" id="ne-letters" aria-live="polite"></div>
        <div class="ne-split small" id="ne-split"></div>
        <div class="ne-legend small muted">
          <span class="ne-chip cls-grund">Grundelement</span><span class="ne-chip cls-menge">Mengenelement</span><span class="ne-chip cls-spur">Spurenelement</span><span class="ne-chip cls-arznei">Arznei/Diagnostik</span><span class="ne-chip cls-gift">giftig</span><span class="ne-chip">ohne Bedeutung</span>
        </div>
        <div class="ne-chips" id="ne-chips"></div>
        <div class="feedback" id="ne-info"><strong>Tippe auf ein Symbol.</strong><span>Es wird im Namen markiert, darunter steht, was das Element im Körper macht.</span></div>
      </div>`;
    const $ = (s) => box.querySelector(s);
    const inp = $("#ne-in");
    let sel = null;

    function draw() {
      const name = inp.value;
      const L = letters(name), occ = occurrences(name);
      const marked = new Set();
      if (sel) occ.filter((o) => o.symbol === sel).forEach((o) => { for (let k = 0; k < o.len; k++) marked.add(o.start + k); });
      $("#ne-letters").innerHTML = L.length ? lettersHtml(L, (i) => (marked.has(i) ? "on" : "")) : `<span class="muted small">Noch kein Name.</span>`;
      const sp = split(name);
      $("#ne-split").innerHTML = L.length ? `<b>Vollständig zerlegt:</b> ${sp.map((w) => (w.parts ? w.parts.join("·") : `<span class="bad-text">${esc(w.word)} geht nicht ganz auf</span>`)).join("  ")}` : "";
      const syms = distinct(name);
      $("#ne-chips").innerHTML = syms.map((s) => {
        const it = bioItem(topic, s);
        return `<button type="button" class="ne-chip ${clsClass(it)} ${s === sel ? "on" : ""}" data-s="${esc(s)}"><b>${esc(s)}</b> ${esc(element(s).name)}</button>`;
      }).join("") || (L.length ? `<span class="muted small">Keine Symbole gefunden.</span>` : "");
      const info = $("#ne-info");
      if (!sel || !syms.includes(sel)) {
        const bio = syms.filter((s) => bioItem(topic, s));
        info.innerHTML = L.length ? `<strong>${syms.length} Symbole, davon ${bio.length} mit biologischer Bedeutung.</strong><span>${bio.map((s) => `${s} (${esc(element(s).name)})`).join(", ") || "–"}</span>` : `<strong>Tippe einen Namen ein.</strong>`;
        return;
      }
      const e = element(sel), it = bioItem(topic, sel);
      info.innerHTML = it
        ? `<strong>${esc(e.symbol)} = ${esc(e.name)} · ${esc(it.cls)}</strong><span>${esc(it.role)}.</span>${it.deficiency ? `<span><b>Mangel:</b> ${esc(it.deficiency)}</span>` : ""}${it.toxicity ? `<span><b>Vergiftung/Überschuss:</b> ${esc(it.toxicity)}</span>` : ""}<span class="muted">${esc(it.note || "")}</span>`
        : `<strong>${esc(e.symbol)} = ${esc(e.name)}</strong><span>Keine nennenswerte biologische Bedeutung.</span>`;
    }
    $("#ne-chips").addEventListener("click", (ev) => {
      const b = ev.target.closest("[data-s]");
      if (!b) return;
      sel = sel === b.dataset.s ? null : b.dataset.s;
      draw();
    });
    inp.addEventListener("input", () => { sel = null; draw(); });
    $("#ne-rand").addEventListener("click", () => { inp.value = pickName(); sel = null; draw(); });
    inp.value = pickName();
    draw();
    return null;
  };

  // Buchstabenreihe; Wortgrenzen als Lücke
  function lettersHtml(L, cls, attrs) {
    return L.map((x, i) => `${i && x.word !== L[i - 1].word ? '<span class="spot-gap"></span>' : ""}<span class="spot-l ${cls(i)}" data-i="${i}" ${attrs ? attrs(i) : ""}>${esc(x.ch)}</span>`).join("");
  }
  function clsClass(it) {
    if (!it) return "";
    const c = it.cls || "";
    if (c.startsWith("Grund")) return "cls-grund";
    if (c.startsWith("Mengen")) return "cls-menge";
    if (c.includes("Spuren")) return "cls-spur";
    if (c.startsWith("Arznei")) return "cls-arznei";
    return "cls-gift";
  }
  window.NameChem.lettersHtml = lettersHtml;
  window.NameChem.clsClass = clsClass;
})();
