/* Pharma-Übungen: kleine Quiz-Engine ohne Build-Schritt.
 * Themen stehen in data/topics.json, die Fakten und Fragetypen pro Thema
 * in einer eigenen JSON-Datei (siehe README). */
(function () {
  "use strict";

  const app = document.getElementById("app");
  const topicCache = new Map();
  let topicsIndex = null;
  let session = null; // aktuelle Quizrunde

  // ---------- Hilfsfunktionen ----------

  function esc(value) {
    return String(value).replace(/[&<>"']/g, (c) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    }[c]));
  }

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  function fill(template, item) {
    return template.replace(/\{(\w+)\}/g, (_, key) => (key in item ? item[key] : `{${key}}`));
  }

  async function loadJson(path) {
    const res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    return res.json();
  }

  async function getTopics() {
    if (!topicsIndex) {
      topicsIndex = await loadJson("data/topics.json");
      if (window.Store && Store.setTopicAreas) Store.setTopicAreas(Object.fromEntries(topicsIndex.map((t) => [t.id, t.area || "bio"])));
    }
    return topicsIndex;
  }

  async function getTopic(id) {
    if (topicCache.has(id)) return topicCache.get(id);
    const entry = (await getTopics()).find((t) => t.id === id);
    if (!entry) return null;
    const topic = await loadJson(entry.file);
    topicCache.set(id, topic);
    return topic;
  }

  // ---------- Bilder (Strukturformeln, Zellskizzen …) ----------
  // Ein Thema legt in "visualFields" fest, welche Felder als Bild gezeichnet
  // werden und mit welchem Zeichner aus window.Visuals (z. B. "amino", "cell").
  // Bildfelder werden über die id des Eintrags angesprochen.
  let currentTopic = null;

  function visualFields(topic) {
    if (topic.visualFields) return topic.visualFields;
    return Object.fromEntries((topic.structureFields || []).map((f) => [f, "amino"]));
  }

  function isVisual(topic, field) {
    return field in visualFields(topic);
  }

  function visualHtml(itemId, field, size = "large", topicId = "") {
    return `<div class="structure" data-size="${size}" data-field="${esc(field)}" data-item="${esc(itemId)}"${topicId ? ` data-topic="${esc(topicId)}"` : ""}></div>`;
  }

  function drawVisuals(root) {
    root.querySelectorAll(".structure[data-item]").forEach((box) => {
      const topic = (box.dataset.topic && topicCache.get(box.dataset.topic)) || currentTopic;
      const item = topic && (topic.items || []).find((i) => i.id === box.dataset.item);
      const field = box.dataset.field;
      const drawer = topic && window.Visuals && window.Visuals[visualFields(topic)[field]];
      if (!item || !drawer) {
        box.textContent = "(Bild fehlt)";
        return;
      }
      const scale = { large: 1.45, medium: 1.05, small: 0.7 }[box.dataset.size] || 1;
      box.innerHTML = drawer.render(item[field], scale);
      if (drawer.after) drawer.after(box.firstElementChild);
    });
  }

  // ---------- Fragen erzeugen ----------

  function valueOf(topic, item, field) {
    return isVisual(topic, field) ? item.id : item[field];
  }

  function buildOptions(topic, qt, item) {
    const correct = valueOf(topic, item, qt.answer);
    // onlyWith: nur Einträge, die das Feld haben (z. B. Polarität nur für neutrale Moleküle)
    // distinctBy: keine Ablenker von Einträgen mit gleichem Wert in diesem Feld
    // (z. B. Winkel von NH₃ und PCl₃ sind beide „richtig“ für AX₃E)
    const items = topic.items.filter((i) => (!qt.onlyWith || i[qt.onlyWith] != null) &&
      (i === item || !qt.distinctBy || i[qt.distinctBy] !== item[qt.distinctBy]));
    const all = items.map((i) => valueOf(topic, i, qt.answer));
    let values;
    if (qt.allOptions) {
      values = [...new Set(all)].sort();
      return values;
    }
    const wanted = (qt.optionCount || 4) - 1;
    let others = [];
    if (qt.preferSame) {
      const same = items.filter((i) => i[qt.preferSame] === item[qt.preferSame]).map((i) => valueOf(topic, i, qt.answer));
      others = shuffle([...new Set(same.filter((v) => v !== correct))]);
    }
    const rest = shuffle([...new Set(all.filter((v) => v !== correct && !others.includes(v)))]);
    others = others.concat(rest);
    values = others.slice(0, wanted);
    values.push(correct);
    return shuffle(values);
  }

  function explainItem(topic, item) {
    if (topic.explain) return fill(topic.explain, item);
    if (!item.three) return item.note ? `${item.name}: ${item.note}` : item.name;
    const parts = [`${item.name} (${item.three} / ${item.one})`];
    if (item.class) parts.push(item.class);
    if (item.essential) parts.push(item.essential);
    let text = parts.join(" · ");
    if (item.note) text += `. ${item.note}`;
    return text;
  }

  function questionFromType(topic, qt, item) {
    return {
      prompt: fill(qt.prompt, item),
      show: qt.show ? valueOf(topic, item, qt.show) : null,
      showField: qt.show && isVisual(topic, qt.show) ? qt.show : null,
      options: buildOptions(topic, qt, item),
      answer: valueOf(topic, item, qt.answer),
      optionsField: isVisual(topic, qt.answer) ? qt.answer : null,
      // Bei Strukturen als Antwort zeigen wir in der Auswertung den Namen,
      // dafür merken wir uns, welche Struktur zu welchem Namen gehört.
      labelFor: isVisual(topic, qt.answer)
        ? Object.fromEntries(topic.items.map((i) => [i.id, i.name]))
        : null,
      explanation: explainItem(topic, item)
    };
  }

  function staticQuestion(q) {
    return {
      prompt: q.prompt,
      // Aussagenkombination: nummerierte Aussagen, Antworten in fester Reihenfolge
      show: q.statements ? q.statements.map((s, i) => `(${i + 1}) ${s}`).join("\n") : null,
      options: q.fixedOrder ? q.options.slice() : shuffle(q.options),
      answer: q.answer,
      optionsField: null,
      labelFor: null,
      explanation: q.explanation || ""
    };
  }

  // Jede Frage bekommt einen Schlüssel, aus dem sie sich später wieder
  // erzeugen lässt (Fehlerkiste), und ihr Unterthema (Fortschritt).
  //   qt|Thema|Fragetyp|Eintrag   task|Thema|Aufgabe|Nr.   st|Thema|Nr.
  function tagged(make, topic, key, sub) {
    const f = () => Object.assign(make(), { key, topicId: topic.id, sub });
    f.key = key; // Schlüssel ohne die Frage zu erzeugen (Wiederholungsplan)
    return f;
  }

  function buildPool(topic, typeIds) {
    const pool = [];
    for (const qt of topic.questionTypes || []) {
      if (!typeIds.includes(qt.id)) continue;
      for (const item of topic.items) if (!qt.onlyWith || item[qt.onlyWith] != null) pool.push(tagged(() => questionFromType(topic, qt, item), topic, `qt|${topic.id}|${qt.id}|${item.id}`, qt.id));
    }
    const skipPaper = noCalc();
    for (const spec of topic.tasks || []) {
      if (skipPaper && Tasks.needsPaper(spec)) continue; // Modus „Ohne Rechnen“
      if (typeIds.includes(spec.id) && window.Tasks) {
        Tasks.makers(topic, spec).forEach((make, i) => pool.push(tagged(make, topic, `task|${topic.id}|${spec.id}|${i}`, spec.id)));
      }
    }
    if (typeIds.includes("__static") && topic.questions) {
      topic.questions.forEach((q, i) => pool.push(tagged(() => staticQuestion(q), topic, `st|${topic.id}|${i}`, "__static")));
    }
    return pool;
  }

  // ---------- Modus „Ohne Rechnen“ ----------
  // Lässt Rechenaufgaben weg, für die man Papier oder Taschenrechner bräuchte.
  function noCalc() { return !!(window.Store && Store.noCalc && Store.noCalc() && window.Tasks && Tasks.needsPaper); }
  function calcToggle() {
    return `<label class="calc-toggle"><input type="checkbox" class="switch" data-nocalc ${noCalc() ? "checked" : ""}>
      <span><b>🧮 Ohne Rechnen</b><small>Aufgaben, für die du Papier oder Taschenrechner brauchst, werden ausgelassen. Kopfrechnen mit kleinen Zahlen (Bindungsordnung, Oxidationszahlen …) bleibt.</small></span></label>`;
  }
  function bindCalcToggle(root, after) {
    root.querySelectorAll("[data-nocalc]").forEach((c) => c.addEventListener("change", () => {
      Store.setNoCalc(c.checked);
      if (after) after(c.checked);
    }));
  }
  // Gehört der Schlüssel zu einer Rechenaufgabe, die der Modus auslässt?
  async function isPaperKey(key) {
    if (!noCalc() || !key.startsWith("task|")) return false;
    const [, tid, specId] = key.split("|");
    const topic = await getTopic(tid).catch(() => null);
    const spec = topic && (topic.tasks || []).find((t) => t.id === specId);
    return !!spec && Tasks.needsPaper(spec);
  }

  function allTypeIds(topic) {
    const ids = (topic.questionTypes || []).map((q) => q.id).concat((topic.tasks || []).map((t) => t.id));
    if ((topic.questions || []).length) ids.push("__static");
    return ids;
  }

  function subLabel(topic, sub) {
    if (sub === "__static") return "Wissensfragen";
    const x = (topic.questionTypes || []).concat(topic.tasks || []).find((t) => t.id === sub);
    return x ? x.label : sub;
  }

  // Frage aus ihrem Schlüssel neu erzeugen (Rechenaufgaben mit neuen Zahlen)
  async function questionByKey(key) {
    const [kind, tid, a, b] = key.split("|");
    const topic = await getTopic(tid).catch(() => null);
    if (!topic) return null;
    let make = null;
    let sub = a;
    if (kind === "qt") {
      const qt = (topic.questionTypes || []).find((x) => x.id === a);
      const item = qt && (topic.items || []).find((i) => i.id === b);
      if (item) make = () => questionFromType(topic, qt, item);
    } else if (kind === "task") {
      const spec = (topic.tasks || []).find((t) => t.id === a);
      const list = spec && window.Tasks ? Tasks.makers(topic, spec) : [];
      make = list[Number(b)] || list[0] || null;
    } else if (kind === "st") {
      const q = (topic.questions || [])[Number(a)];
      if (q) make = () => staticQuestion(q);
      sub = "__static";
    }
    if (!make) return null;
    return Object.assign(make(), { key, topicId: tid, sub });
  }

  // ---------- Ansichten ----------

  // Grobe Zahl der Fragen eines Themas (für die Karten auf der Startseite)
  function countQuestions(topic) {
    let n = (topic.questionTypes || []).length * (topic.items || []).length + (topic.questions || []).length;
    for (const t of topic.tasks || []) n += t.sets ? t.sets.length : t.count || 5;
    return n;
  }

  const BEST_KEY = (id) => `quiz-best:${id}`;
  function readBest(id) {
    try { return JSON.parse(localStorage.getItem(BEST_KEY(id))) || null; } catch { return null; }
  }
  function writeBest(id, pct) {
    try {
      const old = readBest(id);
      if (!old || pct > old.pct) localStorage.setItem(BEST_KEY(id), JSON.stringify({ pct, at: Date.now() }));
    } catch { /* egal */ }
  }

  function setTopicColor(entry) {
    document.documentElement.style.setProperty("--topic", entry && entry.color ? entry.color : "var(--accent)");
  }

  async function topicEntry(id) {
    return (await getTopics()).find((t) => t.id === id) || {};
  }

  const HERO_ART = `<svg class="hero-art" viewBox="0 0 240 240" aria-hidden="true"><g class="spin" fill="none" stroke="#fff" stroke-width="3">
    <path d="M120 40l46 26v52l-46 26-46-26V66z"/><path d="M166 118l46 26v52l-46 26-46-26"/><path d="M74 118l-46 26v52l46 26 46-26"/>
    <circle cx="120" cy="40" r="7" fill="#fff"/><circle cx="212" cy="144" r="7" fill="#fff"/><circle cx="28" cy="144" r="7" fill="#fff"/><circle cx="120" cy="196" r="7" fill="#fff"/></g></svg>`;

  async function viewHome() {
    const topics = await getTopics();
    setTopicColor(null);
    const loaded = await Promise.all(topics.map((t) => getTopic(t.id).catch(() => null)));
    const total = loaded.reduce((n, t) => n + (t ? countQuestions(t) : 0), 0);
    if (window.Store) Store.setTopicCount(topics.length);
    const anims = loaded.reduce((n, t) => n + (t && t.animations ? t.animations.length : 0), 0);
    const nextArea = AREAS.find((a) => a.next);
    const srsBanner = window.SRS && nextArea ? await SRS.banner(nextArea.id).catch(() => "") : "";
    app.innerHTML = `
      <section class="hero">
        ${HERO_ART}
        <h1>Übungen fürs Pharmaziestudium</h1>
        <p>Wähle Chemie oder Biologie, dann ein Thema, und leg los. Mit Strukturformeln, Zellskizzen, Animationen und Rechenaufgaben.</p>
        <div class="hero-stats">
          <div><b>${topics.length}</b>Themen</div>
          <div><b>${total}</b>Aufgaben</div>
          <div><b>${anims}</b>Animationen</div>
        </div>
      </section>
      ${srsBanner}
      <div class="area-grid stagger">
        ${AREAS.map((a) => {
          const list = topics.filter((t) => (t.area || "bio") === a.id);
          const n = list.reduce((sum, t) => { const tp = loaded[topics.indexOf(t)]; return sum + (tp ? countQuestions(tp) : 0); }, 0);
          return `
          <a class="area-card${a.next ? " next" : ""}" href="#/bereich/${a.id}" style="--c:${a.color}">
            ${a.next ? `<span class="area-flag">Nächste Klausur</span>` : ""}
            <span class="area-icon" aria-hidden="true">${a.icon}</span>
            <span class="area-body"><b>${a.title}</b>
              <small>${list.map((t) => esc(t.short || t.title)).join(" · ")}</small>
              <span class="chips"><span class="chip">${list.length} Themen</span><span class="chip">${n} Aufgaben</span></span></span>
            <span class="area-arrow" aria-hidden="true">→</span>
          </a>`;
        }).join("")}
      </div>
      ${window.Extras ? Extras.todayStrip() : ""}
      <p class="more-tools"><a href="#/werkzeuge">🧰 Alle Werkzeuge: Karteikarten, Formeln, Periodensystem, Suche, Fortschritt <span aria-hidden="true">→</span></a></p>
    `;
  }

  // Fächer auf der Startseite; topics.json ordnet jedes Thema per "area" zu.
  const AREAS = [
    { id: "chemie", title: "Chemie", icon: "⚗️", color: "#c2255c", next: true },
    { id: "bio", title: "Biologie", icon: "🧬", color: "#2b8a3e" }
  ];

  function topicCard(t, topic) {
    const best = readBest(t.id);
    const nAnim = topic && topic.animations ? topic.animations.length : 0;
    return `
      <a class="topic-card" href="#/t/${esc(t.id)}" style="--c:${esc(t.color || "var(--accent)")}">
        <span class="topic-icon" aria-hidden="true">${esc(t.icon || "📘")}</span>
        <h3>${esc(t.title)}</h3>
        <p class="muted">${esc(t.description || "")}</p>
        <div class="chips">
          ${topic ? `<span class="chip">${countQuestions(topic)} Aufgaben</span>` : ""}
          ${nAnim ? `<span class="chip">▶ ${nAnim} Animation${nAnim > 1 ? "en" : ""}</span>` : ""}
        </div>
        ${best ? `<div class="best">Bestes Ergebnis: ${best.pct} %<div class="bar"><span style="width:${best.pct}%"></span></div></div>` : ""}
      </a>`;
  }

  async function viewArea(areaId) {
    const area = AREAS.find((a) => a.id === areaId);
    if (!area) return viewNotFound();
    const topics = (await getTopics()).filter((t) => (t.area || "bio") === areaId);
    document.documentElement.style.setProperty("--topic", area.color);
    const loaded = await Promise.all(topics.map((t) => getTopic(t.id).catch(() => null)));
    const other = AREAS.find((a) => a.id !== areaId);
    const srsBanner = window.SRS ? await SRS.banner(areaId).catch(() => "") : "";
    app.innerHTML = `
      <a class="back" href="#/">← Startseite</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">${area.icon}</span><h1>${area.title}</h1></div>
      ${srsBanner}
      <h2 class="section-title">Themen</h2>
      <div class="topic-grid stagger">${topics.map((t, i) => topicCard(t, loaded[i])).join("")}</div>
      <h2 class="section-title">Üben und Nachschlagen</h2>
      ${areaId === "chemie" ? `
        <div class="trainer-grid stagger">
          <a class="trainer-card" href="#/gleichungen" style="--c:#c2255c"><span class="tool-icon" aria-hidden="true">⚖️</span><span><b>Gleichungen ausgleichen</b><small>Reaktions- und Redoxgleichungen Schritt für Schritt: Oxidationszahlen, Teilgleichungen, Elektronenausgleich</small></span></a>
          <a class="trainer-card" href="#/nomenklatur" style="--c:#0c8599"><span class="tool-icon" aria-hidden="true">🏷️</span><span><b>Nomenklatur-Trainer</b><small>Name aus der Formel ableiten und umgekehrt: Salze, Säuren, Molekülverbindungen, Komplexe, Trivialnamen</small></span></a>
        </div>` : ""}
      <div class="tool-grid compact stagger">
        <a class="tool-card" href="#/klausur"><span class="tool-icon" aria-hidden="true">📝</span><span><b>Klausur-Simulation</b><small>Gemischt, mit Timer und Note</small></span></a>
        <a class="tool-card" href="#/karten"><span class="tool-icon" aria-hidden="true">🃏</span><span><b>Karteikarten</b><small>Begriffe und Wissensfragen</small></span></a>
        <a class="tool-card" href="#/formeln"><span class="tool-icon" aria-hidden="true">📐</span><span><b>Spickzettel</b><small>Formeln pro Thema</small></span></a>
        ${areaId === "chemie" ? `<a class="tool-card" href="#/pse"><span class="tool-icon" aria-hidden="true">🧱</span><span><b>Periodensystem</b><small>Mit Infos und Quiz</small></span></a>` : ""}
      </div>
      <p class="muted small area-switch">Zur <a href="#/bereich/${other.id}">${other.icon} ${other.title}</a> wechseln</p>
    `;
  }

  const SETTINGS_KEY = (id) => `quiz-settings:${id}`;

  function readSettings(id) {
    try { return JSON.parse(localStorage.getItem(SETTINGS_KEY(id))) || null; } catch { return null; }
  }
  function writeSettings(id, value) {
    try { localStorage.setItem(SETTINGS_KEY(id), JSON.stringify(value)); } catch { /* egal */ }
  }

  async function viewSetup(id) {
    const topic = await getTopic(id);
    currentTopic = topic;
    if (!topic) return viewNotFound();
    const entry = await topicEntry(id);
    setTopicColor(entry);
    const saved = readSettings(id);
    const types = (topic.questionTypes || []).map((qt) => ({ id: qt.id, label: qt.label }));
    if (topic.questions && topic.questions.length) types.push({ id: "__static", label: `Wissensfragen (${topic.questions.length})` });
    const tasks = (topic.tasks || []).map((t) => ({ id: t.id, label: t.label, paper: window.Tasks && Tasks.needsPaper && Tasks.needsPaper(t) }));
    const hidePaper = noCalc();
    const checked = (tid) => !saved || saved.types.includes(tid);
    const count = saved ? saved.count : "10";
    const prog = window.Store ? Store.progress(id) : {};
    const meter = (tid) => {
      const m = window.Store ? Store.mastery(prog[tid]) : null;
      if (m == null) return "";
      const lvl = m >= 80 ? "good" : m >= 50 ? "mid" : "low";
      return `<span class="mini ${lvl}" title="Letzte ${prog[tid].last.length} Antworten: ${m} % richtig"><i style="width:${m}%"></i></span>`;
    };
    const weak = allTypeIds(topic).filter((tid) => { const m = window.Store ? Store.mastery(prog[tid]) : null; return m != null && m < 70; });

    app.innerHTML = `
      <a class="back" href="#/bereich/${esc(entry.area || "bio")}">← ${(AREAS.find((a) => a.id === (entry.area || "bio")) || { title: "Alle Themen" }).title}</a>
      <div class="topic-head">
        <span class="topic-icon" aria-hidden="true">${esc(entry.icon || "📘")}</span>
        <h1>${esc(topic.title)}</h1>
      </div>
      <p class="lead">${esc(topic.description || "")}</p>
      <form id="setup" class="setup">
        <fieldset class="setup-count">
          <legend>Wie viele Fragen?</legend>
          <div class="check-grid">${["10", "20", "40", "all"].map((n) => `
            <label class="check"><input type="radio" name="count" value="${n}" ${count === n ? "checked" : ""}> ${n === "all" ? "Alle" : n}</label>
          `).join("")}</div>
        </fieldset>
        <details class="types-box"${saved && saved.types.length < allTypeIds(topic).length ? " open" : ""}>
          <summary><span><b>Fragetypen</b><small id="types-sum"></small></span><span class="chev" aria-hidden="true">▾</span></summary>
          <div class="types-body">
            <div class="small-links">
              <button type="button" data-all="1">alle</button><button type="button" data-all="0">keine</button>
            </div>
            ${types.length ? `<div class="group-title">Fragen</div><div class="check-grid">${types.map((t) => `
              <label class="check"><input type="checkbox" name="type" value="${esc(t.id)}" ${checked(t.id) ? "checked" : ""}> ${esc(t.label)}${meter(t.id)}</label>
            `).join("")}</div>` : ""}
            ${tasks.length ? `<div class="group-title">Interaktive Aufgaben</div><div class="check-grid">${tasks.map((t) => `
              <label class="check${t.paper && hidePaper ? " off" : ""}"${t.paper && hidePaper ? ` title="Ausgelassen: „Ohne Rechnen“ ist an"` : ""}><input type="checkbox" name="type" value="${esc(t.id)}" ${checked(t.id) ? "checked" : ""}${t.paper && hidePaper ? " disabled" : ""}> ${t.paper ? "🧮 " : ""}${esc(t.label)}${meter(t.id)}</label>
            `).join("")}</div>` : ""}
            ${Object.keys(prog).length ? `<p class="muted small legend-line">Der Balken zeigt, wie viel von deinen letzten 10 Antworten pro Fragetyp richtig war.</p>` : ""}
          </div>
        </details>
        ${tasks.some((t) => t.paper) ? calcToggle() : ""}
        <div class="actions">
          <button class="btn" type="submit">Quiz starten →</button>
          ${weak.length ? `<button class="btn secondary" type="button" id="weak">🎯 Schwächen üben (${weak.length} ${weak.length === 1 ? "Typ" : "Typen"})</button>` : ""}
        </div>
      </form>
      ${(topic.animations || []).length ? `
        <h2>Animationen</h2>
        <div class="anim-list stagger">
          ${topic.animations.map((a) => `
            <a class="card anim-card" href="#/t/${esc(id)}/anim/${esc(a.id)}">
              <span class="play" aria-hidden="true">▶</span>
              <span><h3>${esc(a.title)}</h3><p class="muted">${esc(a.description || "")}</p></span>
            </a>`).join("")}
        </div>` : ""}
      <div class="tool-row">
        <a class="tool-link" href="#/karten/${esc(id)}">🃏 Karteikarten</a>
        <a class="tool-link" href="#/formeln/${esc(id)}">📐 Spickzettel</a>
        ${(topic.items || []).length ? `<a class="tool-link" href="#/t/${esc(id)}/overview">📋 Übersichtstabelle</a>` : ""}
      </div>
    `;
    const weakBtn = document.getElementById("weak");
    if (weakBtn) weakBtn.addEventListener("click", () => {
      const pool = shuffle(buildPool(topic, weak));
      startSession(topic, pool.slice(0, 15).map((make) => make()));
    });

    const form = document.getElementById("setup");
    const sumTypes = () => {
      const all = form.querySelectorAll('input[name="type"]:not(:disabled)');
      const on = form.querySelectorAll('input[name="type"]:checked:not(:disabled)').length;
      form.querySelector("#types-sum").textContent = on === all.length ? `alle ${all.length} ausgewählt` : `${on} von ${all.length} ausgewählt`;
    };
    form.querySelectorAll("[data-all]").forEach((b) => b.addEventListener("click", () => {
      form.querySelectorAll('input[name="type"]').forEach((c) => { c.checked = b.dataset.all === "1"; });
      sumTypes();
    }));
    form.addEventListener("change", sumTypes);
    sumTypes();
    bindCalcToggle(form, () => viewSetup(id));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const typeIds = [...form.querySelectorAll('input[name="type"]:checked:not(:disabled)')].map((c) => c.value);
      const countValue = form.querySelector('input[name="count"]:checked').value;
      if (!typeIds.length) { form.querySelector(".types-box").open = true; alertInline(form, "Bitte mindestens einen Fragetyp wählen."); return; }
      writeSettings(id, { types: [...form.querySelectorAll('input[name="type"]:checked')].map((c) => c.value), count: countValue });
      const pool = shuffle(buildPool(topic, typeIds));
      if (!pool.length) { alertInline(form, "Für diese Auswahl gibt es keine Aufgaben ohne Rechnen. Schalte „Ohne Rechnen“ aus oder wähle andere Fragetypen."); return; }
      const n = countValue === "all" ? pool.length : Math.min(Number(countValue), pool.length);
      startSession(topic, pool.slice(0, n).map((make) => make()));
    });
  }

  function alertInline(form, text) {
    let box = form.querySelector(".feedback");
    if (!box) {
      box = document.createElement("div");
      box.className = "feedback bad";
      form.appendChild(box);
    }
    box.textContent = text;
  }

  // opts: { mode: "topic" | "review" | "mixed", back, backLabel }
  // Bei gemischten Runden ist topic ein Platzhalter mit id/title.
  function startSession(topic, questions, opts = {}) {
    if (!questions.length) return;
    session = { topic, questions, index: 0, answers: [], streak: 0, mode: opts.mode || "topic",
      back: opts.back || `#/t/${topic.id}`, backLabel: opts.backLabel || topic.title };
    renderQuestion();
  }

  function useQuestionTopic(q) {
    if (q && q.topicId && topicCache.has(q.topicId)) currentTopic = topicCache.get(q.topicId);
  }

  function optionLabel(q, value) {
    return q.labelFor ? q.labelFor[value] : value;
  }

  function renderQuestion() {
    const { topic, questions, index } = session;
    const q = questions[index];
    useQuestionTopic(q);
    const pct = Math.round((index / questions.length) * 100);
    if (q.kind) return renderTask(q, topic, index, questions.length, pct);
    app.innerHTML = `
      ${quizTop(topic, `Frage ${index + 1} von ${questions.length}`, pct)}
      <div class="prompt">${esc(q.prompt)}</div>
      ${q.show && q.showField ? visualHtml(q.show, q.showField) : ""}
      ${q.show && !q.showField ? `<div class="card" style="white-space:pre-line">${esc(q.show)}</div>` : ""}
      <div class="options ${q.optionsField ? "structures" : ""}">
        ${q.options.map((opt, i) => `
          <button class="option" data-i="${i}">
            <span class="key">${i + 1}</span>
            ${q.optionsField ? visualHtml(opt, q.optionsField, "medium") : `<span>${esc(opt)}</span>`}
          </button>`).join("")}
      </div>
      <div id="after"></div>
    `;
    drawVisuals(app);
    app.querySelectorAll(".option").forEach((btn) => {
      btn.addEventListener("click", () => answer(Number(btn.dataset.i)));
    });
  }

  // Kopf mit Zurück-Link, Zähler, Serie und Fortschrittsbalken.
  // Der Balken startet beim alten Stand und wächst dann animiert.
  function quizTop(topic, label, pct) {
    const prev = Math.round((Math.max(0, session.index - 1) / session.questions.length) * 100);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const bar = app.querySelector(".progress > span");
      if (bar) bar.style.width = `${pct}%`;
    }));
    return `
      <a class="back" href="${esc(session.back)}">← Abbrechen</a>
      <div class="quiz-top"><span>${label}${session.mode !== "topic" && q0TopicName() ? ` · <span class="q-topic">${esc(q0TopicName())}</span>` : ""}${(session.questions[session.index] || {}).srsNew ? ` <span class="chip srs-new">neu</span>` : ""}</span><span class="streak ${session.streak >= 2 ? "on" : ""}" id="streak">🔥 ${session.streak} in Folge</span></div>
      <div class="progress"><span style="width:${session.index ? prev : 0}%"></span></div>`;
  }

  function q0TopicName() {
    const q = session.questions[session.index];
    const t = q && q.topicId && topicsIndex && topicsIndex.find((x) => x.id === q.topicId);
    return t ? `${t.icon || ""} ${t.short || t.title}` : "";
  }

  function updateStreak(ok) {
    session.streak = ok ? session.streak + 1 : 0;
    const el = document.getElementById("streak");
    if (!el) return;
    el.textContent = `🔥 ${session.streak} in Folge`;
    el.classList.toggle("on", session.streak >= 2);
    if (ok && session.streak >= 2) { el.classList.remove("bump"); void el.offsetWidth; el.classList.add("bump"); }
  }

  // Interaktive Aufgabe (Reihenfolge, Zuordnen, Beschriften, Rechnen)
  function renderTask(q, topic, index, total, pct) {
    app.innerHTML = `
      ${quizTop(topic, `Aufgabe ${index + 1} von ${total}`, pct)}
      <div class="prompt">${esc(q.prompt)}</div>
      <div id="task"></div>
      <div class="actions"><button class="btn" id="check">Prüfen</button></div>
      <div id="after"></div>
    `;
    const el = document.getElementById("task");
    const submit = () => checkTask(q, el, getAnswer);
    const getAnswer = Tasks.render(q, el, { visualHtml, drawVisuals, submit });
    document.getElementById("check").addEventListener("click", submit);
  }

  function checkTask(q, el, getAnswer) {
    if (session.answers.length > session.index) return; // schon geprüft
    const ans = getAnswer();
    const ok = Tasks.check(q, ans);
    session.answers.push({ q, ok, chosenText: Tasks.answerText(q, ans), correctText: Tasks.correctText(q) });
    if (window.Store) Store.record(q, ok);
    updateStreak(ok);
    Tasks.reveal(q, el, ans);
    document.getElementById("check").remove();
    const last = session.index === session.questions.length - 1;
    const sc = Tasks.score(q, ans);
    document.getElementById("after").innerHTML = `
      <div class="feedback ${ok ? "good" : "bad"}">
        <strong>${ok ? pick(PRAISE) : `Noch nicht ganz${sc ? ` (${esc(sc)})` : ""}.${
          q.kind === "order" || q.kind === "numeric" || q.kind === "text" || q.kind === "balance" || q.kind === "mo" || q.kind === "ao" ? ` Richtig ist: ${esc(Tasks.correctText(q))}` : q.kind === "truefalse" ? " Die richtige Antwort ist jeweils umrandet." : q.kind === "cloze" ? " Die richtigen Wörter stehen grün neben den Lücken." : " Die richtigen Antworten stehen grün unter den Feldern."}`}</strong>
        ${q.explanation ? `<span>${esc(q.explanation)}</span>` : ""}
      </div>
      <div class="actions"><button class="btn" id="next">${last ? "Auswertung" : "Weiter"} <span class="kbd-hint">(Enter)</span></button>${unsureButton(q, ok)}</div>
    `;
    bindUnsure(q);
    const next = document.getElementById("next");
    next.addEventListener("click", goNext);
    next.focus();
  }

  function answer(i) {
    const q = session.questions[session.index];
    if (session.answers.length > session.index) return; // schon beantwortet
    const chosen = q.options[i];
    const ok = chosen === q.answer;
    session.answers.push({ q, chosen, ok });
    if (window.Store) Store.record(q, ok);
    updateStreak(ok);

    app.querySelectorAll(".option").forEach((btn) => {
      const value = q.options[Number(btn.dataset.i)];
      btn.disabled = true;
      if (value === q.answer) btn.classList.add("correct");
      else if (Number(btn.dataset.i) === i) btn.classList.add("wrong");
    });

    const last = session.index === session.questions.length - 1;
    const after = document.getElementById("after");
    after.innerHTML = `
      <div class="feedback ${ok ? "good" : "bad"}">
        <strong>${ok ? pick(PRAISE) : `Leider falsch. Richtig ist: ${esc(optionLabel(q, q.answer))}`}</strong>
        ${q.explanation ? `<span>${esc(q.explanation)}</span>` : ""}
      </div>
      <div class="actions">
        <button class="btn" id="next">${last ? "Auswertung" : "Weiter"} <span class="kbd-hint">(Enter)</span></button>${unsureButton(q, ok)}
      </div>
    `;
    bindUnsure(q);
    const next = document.getElementById("next");
    next.addEventListener("click", goNext);
    next.focus();
  }

  // Richtig, aber geraten? Dann kommt die Frage morgen wieder (Wiederholungsplan).
  function unsureButton(q, ok) {
    return ok && q.key && window.Store && Store.unsure ? `<button class="btn secondary unsure-btn" id="unsure" title="Richtig, aber nicht sicher: die Frage kommt morgen wieder">🤔 War geraten <kbd class="kbd-hint">U</kbd></button>` : "";
  }
  function bindUnsure(q) {
    const b = document.getElementById("unsure");
    if (!b) return;
    b.addEventListener("click", () => {
      if (b.disabled) return;
      Store.unsure(q);
      const a = session && session.answers[session.index];
      if (a) a.unsure = true;
      b.disabled = true;
      b.classList.add("done");
      b.innerHTML = "🤔 Kommt morgen wieder";
      if (window.Extras) Extras.refreshHeader();
      const next = document.getElementById("next");
      if (next) next.focus();
    });
  }

  const PRAISE = ["Richtig!", "Genau!", "Sehr gut!", "Stimmt!", "Perfekt!"];
  const pick = (list) => list[Math.floor(Math.random() * list.length)];

  function goNext() {
    if (!session) return;
    if (session.index < session.questions.length - 1) {
      session.index += 1;
      renderQuestion();
      enter();
      window.scrollTo({ top: 0, behavior: "smooth" });
    } else {
      renderResults();
      enter();
      window.scrollTo({ top: 0, behavior: "smooth" });
    }
  }

  function renderResults() {
    const { topic, answers } = session;
    const right = answers.filter((a) => a.ok).length;
    const wrong = answers.filter((a) => !a.ok);
    const pct = Math.round((right / answers.length) * 100);
    if (session.mode === "topic") writeBest(topic.id, pct);
    if (window.Store) Store.roundDone(pct, answers.length);
    const nUnsure = answers.filter((a) => a.unsure).length;
    const unsureNote = nUnsure ? ` ${nUnsure} als geraten markiert, ${nUnsure === 1 ? "sie kommt" : "sie kommen"} morgen wieder.` : "";
    const boxNote = (session.mode === "review" || session.mode === "daily"
      ? `${right - nUnsure} ${right - nUnsure === 1 ? "Frage rückt" : "Fragen rücken"} im Plan weiter${wrong.length ? `, ${wrong.length} ${wrong.length === 1 ? "geht" : "gehen"} zurück in Fach 1` : ""}.`
      : wrong.length ? "Falsche Antworten kommen in deinen Wiederholungsplan." : "") + unsureNote;
    const R = 58, C = 2 * Math.PI * R;
    const verdict = pct === 100 ? "Alles richtig. Stark!" : pct >= 80 ? "Sehr gut!" : pct >= 50 ? "Gut, da geht noch was." : "Dranbleiben, Übung macht's.";
    app.innerHTML = `
      <a class="back" href="${esc(session.back)}">← Zurück zu ${esc(session.backLabel)}</a>
      <h1>Auswertung</h1>
      <div class="result-head">
        <svg class="ring" viewBox="0 0 140 140" aria-label="${pct} Prozent richtig">
          <circle class="track" cx="70" cy="70" r="${R}"/>
          <circle class="value" cx="70" cy="70" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}"/>
          <text x="70" y="74" text-anchor="middle">${pct} %</text>
          <text class="sub" x="70" y="94" text-anchor="middle">${right} von ${answers.length}</text>
        </svg>
        <div class="result-text"><div class="big">${verdict}</div>
          <div class="muted">${wrong.length ? `${wrong.length} ${wrong.length === 1 ? "Frage" : "Fragen"} zum Wiederholen` : "Keine Fehler in dieser Runde."}</div>
          ${boxNote ? `<div class="muted small">📥 ${esc(boxNote)}</div>` : ""}</div>
      </div>
      <div class="actions">
        ${wrong.length ? `<button class="btn" id="retry-wrong">Fehler wiederholen (${wrong.length})</button>` : ""}
        <a class="btn secondary" href="${esc(session.back)}">${session.mode === "topic" ? "Neue Runde" : "Zurück"}</a>
        ${session.mode !== "review" && session.mode !== "daily" && window.Store && Store.boxDue().length ? `<a class="btn secondary" href="#/wiederholen">🔁 Wiederholen (${Store.boxDue().length} fällig)</a>` : ""}
      </div>
      ${wrong.length ? `<h2>Falsch beantwortet</h2>` : ""}
      ${wrong.map((a) => `
        <div class="card review-item">
          <div><strong>${esc(a.q.prompt)}</strong></div>
          ${a.q.show && a.q.showField ? visualHtml(a.q.show, a.q.showField, "medium", a.q.topicId) : ""}
          ${a.q.show && !a.q.showField ? `<div class="muted" style="white-space:pre-line">${esc(a.q.show)}</div>` : ""}
          <div class="your">Deine Antwort: ${esc(a.chosenText != null ? a.chosenText : optionLabel(a.q, a.chosen))}</div>
          <div class="right">Richtig: ${esc(a.correctText != null ? a.correctText : optionLabel(a.q, a.q.answer))}</div>
          ${a.q.explanation ? `<div class="muted">${esc(a.q.explanation)}</div>` : ""}
        </div>`).join("")}
    `;
    drawVisuals(app);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const ring = app.querySelector(".ring .value");
      if (ring) ring.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(1);
    }));
    if (pct >= 80) confetti();
    const retry = document.getElementById("retry-wrong");
    if (retry) {
      retry.addEventListener("click", () => {
        const qs = shuffle(wrong.map((a) => (a.q.options ? { ...a.q, options: shuffle(a.q.options) } : a.q)));
        startSession(topic, qs, { mode: session.mode === "topic" ? "topic" : "mixed", back: session.back, backLabel: session.backLabel });
      });
    }
    session.done = true;
  }

  // ---------- Klausur-Simulation ----------
  // Ohne Rückmeldung während der Klausur, mit Timer, Fragenübersicht und
  // Beispiel-Notenschlüssel (Bestehensgrenze 60 %).
  let examTimer = null;
  let examTask = null; // { get, touched } der gerade angezeigten Aufgabe

  function stopExamTimer() {
    if (examTimer) { clearInterval(examTimer); examTimer = null; }
  }

  function fmtTime(ms) {
    const s = Math.max(0, Math.round(ms / 1000));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    return `${h ? `${h}:${String(m).padStart(2, "0")}` : m}:${String(s % 60).padStart(2, "0")}`;
  }

  async function viewExamSetup() {
    const topics = await getTopics();
    setTopicColor(null);
    const loaded = await Promise.all(topics.map((t) => getTopic(t.id).catch(() => null)));
    const saved = (() => { try { return JSON.parse(localStorage.getItem("ps-exam-settings")) || null; } catch { return null; } })();
    const nextArea = (AREAS.find((a) => a.next) || {}).id;
    const on = (tid) => (saved ? saved.topics.includes(tid) : !nextArea || (topics.find((t) => t.id === tid) || {}).area === nextArea);
    const val = (k, d) => (saved && saved[k] != null ? String(saved[k]) : d);
    const history = window.Store ? Store.exams() : [];
    app.innerHTML = `
      <a class="back" href="#/">← Startseite</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">📝</span><h1>Klausur-Simulation</h1></div>
      <p class="lead">Gemischte Fragen aus mehreren Themen, mit Zeitlimit und ohne Rückmeldung zwischendurch. Am Ende gibt es eine Note und eine Auswertung pro Thema. Falsche Antworten kommen in den Wiederholungsplan (🔁 Wiederholen).</p>
      <form id="exam-setup">
        <fieldset>
          <legend>Themen</legend>
          <div class="check-grid">${topics.map((t, i) => loaded[i] ? `
            <label class="check"><input type="checkbox" name="topic" value="${esc(t.id)}" ${on(t.id) ? "checked" : ""}> ${esc(t.icon || "")} ${esc(t.title)}</label>` : "").join("")}</div>
        </fieldset>
        <fieldset>
          <legend>Fragen</legend>
          <div class="check-grid">${["20", "30", "45", "60"].map((n) => `
            <label class="check"><input type="radio" name="count" value="${n}" ${val("count", "30") === n ? "checked" : ""}> ${n}</label>`).join("")}</div>
          <div class="group-title">Art</div>
          <div class="check-grid">
            <label class="check"><input type="radio" name="kind" value="mc" ${val("kind", "mc") === "mc" ? "checked" : ""}> Nur Multiple Choice</label>
            <label class="check"><input type="radio" name="kind" value="mixed" ${val("kind", "mc") === "mixed" ? "checked" : ""}> Mit Rechen- und Zuordnungsaufgaben</label>
          </div>
          ${calcToggle()}
        </fieldset>
        <fieldset>
          <legend>Zeit</legend>
          <div class="check-grid">
            <label class="check"><input type="radio" name="time" value="1" ${val("time", "1.5") === "1" ? "checked" : ""}> knapp (1 min pro Frage)</label>
            <label class="check"><input type="radio" name="time" value="1.5" ${val("time", "1.5") === "1.5" ? "checked" : ""}> normal (1,5 min pro Frage)</label>
            <label class="check"><input type="radio" name="time" value="0" ${val("time", "1.5") === "0" ? "checked" : ""}> ohne Zeitlimit</label>
          </div>
        </fieldset>
        <div class="actions"><button class="btn" type="submit">Klausur starten →</button></div>
      </form>
      ${history.length ? `
        <h2>Bisherige Klausuren</h2>
        <div class="table-wrap"><table>
          <thead><tr><th>Datum</th><th>Fragen</th><th>Ergebnis</th><th>Note</th><th>Zeit</th></tr></thead>
          <tbody>${history.slice(0, 10).map((h) => `<tr>
            <td>${new Date(h.at).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })}</td>
            <td>${h.n}</td><td>${h.pct} %</td>
            <td><span class="grade-pill g${h.grade}">${h.grade}</span></td>
            <td>${fmtTime(h.seconds * 1000)}</td></tr>`).join("")}</tbody>
        </table></div>` : ""}
    `;
    const form = document.getElementById("exam-setup");
    bindCalcToggle(form);
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const chosen = [...form.querySelectorAll('input[name="topic"]:checked')].map((c) => c.value);
      if (!chosen.length) { alertInline(form, "Bitte mindestens ein Thema wählen."); return; }
      const count = Number(form.querySelector('input[name="count"]:checked').value);
      const kind = form.querySelector('input[name="kind"]:checked').value;
      const time = Number(form.querySelector('input[name="time"]:checked').value);
      try { localStorage.setItem("ps-exam-settings", JSON.stringify({ topics: chosen, count, kind, time })); } catch { /* egal */ }
      // Pro Thema mischen und reihum ziehen, damit alle Themen vorkommen
      const pools = chosen.map((tid) => {
        const topic = topicCache.get(tid);
        let ids = allTypeIds(topic);
        if (kind === "mc") ids = ids.filter((x) => x === "__static" || (topic.questionTypes || []).some((q) => q.id === x));
        return shuffle(buildPool(topic, ids));
      }).filter((p) => p.length);
      const picked = [];
      while (picked.length < count && pools.some((p) => p.length)) {
        for (const p of shuffle(pools)) if (p.length && picked.length < count) picked.push(p.pop());
      }
      if (!picked.length) { alertInline(form, "Für diese Auswahl gibt es keine passenden Fragen."); return; }
      startExam(shuffle(picked).map((make) => make()), { minutes: time ? Math.round(picked.length * time) : 0, topics: chosen, kind });
    });
  }

  function startExam(questions, cfg) {
    stopExamTimer();
    session = {
      exam: { cfg, started: Date.now(), deadline: cfg.minutes ? Date.now() + cfg.minutes * 60000 : null, saved: [] },
      topic: { id: "exam", title: "Klausur-Simulation" }, questions, index: 0, answers: [], streak: 0,
      mode: "exam", back: "#/klausur", backLabel: "Klausur-Simulation"
    };
    if (session.exam.deadline) examTimer = setInterval(tickExam, 1000);
    renderExamQuestion();
  }

  function tickExam() {
    if (!session || !session.exam || session.done) { stopExamTimer(); return; }
    const left = session.exam.deadline - Date.now();
    const el = document.getElementById("exam-clock");
    if (el) {
      el.textContent = `⏱ ${fmtTime(left)}`;
      el.classList.toggle("low", left < 3 * 60000);
    }
    if (left <= 0) submitExam(true);
  }

  function saveExamTask() {
    if (!session || !session.exam || !examTask || !examTask.touched) return;
    try { session.exam.saved[session.index] = { ans: examTask.get() }; } catch { /* unvollständig */ }
  }

  function renderExamQuestion() {
    const { questions, index, exam } = session;
    const q = questions[index];
    useQuestionTopic(q);
    examTask = null;
    const saved = exam.saved[index];
    const last = index === questions.length - 1;
    app.innerHTML = `
      <div class="exam-bar">
        <span>📝 Frage ${index + 1} von ${questions.length}${q0TopicName() ? ` · <span class="q-topic">${esc(q0TopicName())}</span>` : ""}</span>
        <span id="exam-clock" class="exam-clock">${exam.deadline ? `⏱ ${fmtTime(exam.deadline - Date.now())}` : "⏱ ohne Limit"}</span>
      </div>
      <div class="exam-grid" aria-label="Fragenübersicht">${questions.map((_, i) => `<button type="button" class="eg${i === index ? " cur" : ""}${exam.saved[i] ? " done" : ""}" data-go="${i}" aria-label="Frage ${i + 1}">${i + 1}</button>`).join("")}</div>
      <div class="prompt">${esc(q.prompt)}</div>
      ${q.kind ? `${saved ? `<p class="muted small">✓ Antwort gespeichert. Wenn du hier etwas änderst, gilt die neue Antwort.</p>` : ""}<div id="task"></div>` : `
        ${q.show && q.showField ? visualHtml(q.show, q.showField) : ""}
        ${q.show && !q.showField ? `<div class="card">${esc(q.show)}</div>` : ""}
        <div class="options ${q.optionsField ? "structures" : ""}">
          ${q.options.map((opt, i) => `
            <button class="option${saved && saved.choice === i ? " selected" : ""}" data-i="${i}">
              <span class="key">${i + 1}</span>
              ${q.optionsField ? visualHtml(opt, q.optionsField, "medium") : `<span>${esc(opt)}</span>`}
            </button>`).join("")}
        </div>`}
      <div class="actions exam-actions">
        <button class="btn secondary" id="ex-prev" ${index === 0 ? "disabled" : ""}>← Zurück</button>
        <button class="btn" id="ex-next">${last ? "Zur Abgabe" : "Weiter →"}</button>
        <button class="btn secondary ex-submit" id="ex-submit">Abgeben</button>
      </div>
    `;
    drawVisuals(app);
    if (q.kind) {
      const el = document.getElementById("task");
      const get = Tasks.render(q, el, { visualHtml, drawVisuals, submit: () => goExam(index + 1) });
      examTask = { get, touched: false };
      const touch = () => { if (examTask) examTask.touched = true; };
      ["input", "change", "click", "drop", "keydown"].forEach((ev) => el.addEventListener(ev, touch));
    } else {
      app.querySelectorAll(".option").forEach((btn) => btn.addEventListener("click", () => chooseExam(Number(btn.dataset.i))));
    }
    app.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => goExam(Number(b.dataset.go))));
    document.getElementById("ex-prev").addEventListener("click", () => goExam(index - 1));
    document.getElementById("ex-next").addEventListener("click", () => goExam(index + 1));
    document.getElementById("ex-submit").addEventListener("click", () => { saveExamTask(); renderExamSubmit(); });
  }

  function chooseExam(i) {
    const q = session.questions[session.index];
    if (q.kind || i >= q.options.length) return;
    session.exam.saved[session.index] = { choice: i };
    app.querySelectorAll(".option").forEach((b) => b.classList.toggle("selected", Number(b.dataset.i) === i));
    const cell = app.querySelector(`.eg[data-go="${session.index}"]`);
    if (cell) cell.classList.add("done");
  }

  function goExam(i) {
    saveExamTask();
    if (i < 0) return;
    if (i >= session.questions.length) { renderExamSubmit(); return; }
    session.index = i;
    renderExamQuestion();
    enter();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function renderExamSubmit() {
    const { questions, exam } = session;
    session.index = questions.length; // keine Frage aktiv
    examTask = null;
    const open = questions.map((_, i) => i).filter((i) => !exam.saved[i]);
    app.innerHTML = `
      <div class="exam-bar"><span>📝 Abgabe</span><span id="exam-clock" class="exam-clock">${exam.deadline ? `⏱ ${fmtTime(exam.deadline - Date.now())}` : ""}</span></div>
      <h1>Klausur abgeben?</h1>
      <p>${questions.length - open.length} von ${questions.length} Fragen beantwortet.${open.length ? " Unbeantwortete Fragen zählen als falsch." : ""}</p>
      ${open.length ? `<div class="exam-grid">${open.map((i) => `<button type="button" class="eg" data-go="${i}">${i + 1}</button>`).join("")}</div>` : ""}
      <div class="actions">
        <button class="btn" id="ex-final">Jetzt abgeben</button>
        <button class="btn secondary" data-go="${open.length ? open[0] : 0}">${open.length ? "Offene Fragen bearbeiten" : "Noch einmal durchsehen"}</button>
      </div>
    `;
    app.querySelectorAll("[data-go]").forEach((b) => b.addEventListener("click", () => goExam(Number(b.dataset.go))));
    document.getElementById("ex-final").addEventListener("click", () => submitExam(false));
  }

  function submitExam(timeout) {
    if (!session || !session.exam || session.done) return;
    saveExamTask();
    stopExamTimer();
    const { questions, exam } = session;
    const seconds = Math.round((Date.now() - exam.started) / 1000);
    const answers = questions.map((q, i) => {
      const sv = exam.saved[i];
      let ok = false;
      let chosenText = "– nicht beantwortet –";
      let correctText;
      if (q.kind) {
        correctText = Tasks.correctText(q);
        if (sv) { try { ok = Tasks.check(q, sv.ans); chosenText = Tasks.answerText(q, sv.ans); } catch { ok = false; } }
      } else {
        correctText = optionLabel(q, q.answer);
        if (sv) { ok = q.options[sv.choice] === q.answer; chosenText = optionLabel(q, q.options[sv.choice]); }
      }
      if (window.Store && sv) Store.record(q, ok); // Unbeantwortete nicht in die Fehlerkiste
      return { q, ok, chosenText, correctText, answered: !!sv };
    });
    const right = answers.filter((a) => a.ok).length;
    const pct = Math.round((right / answers.length) * 100);
    const g = window.Store ? Store.grade(pct) : { note: "–", word: "" };
    if (window.Store) Store.examDone({ at: Date.now(), pct, grade: g.note, n: answers.length, topics: exam.cfg.topics, seconds });
    session.answers = answers;
    session.done = true;
    renderExamResults(answers, right, pct, g, seconds, timeout);
    enter();
    window.scrollTo({ top: 0 });
  }

  function renderExamResults(answers, right, pct, g, seconds, timeout) {
    const byTopic = {};
    for (const a of answers) {
      const t = byTopic[a.q.topicId] || (byTopic[a.q.topicId] = { r: 0, n: 0 });
      t.n++; if (a.ok) t.r++;
    }
    const wrong = answers.filter((a) => !a.ok);
    const R = 58, C = 2 * Math.PI * R;
    const rows = [[1, "sehr gut", "ab 90 %"], [2, "gut", "ab 80 %"], [3, "befriedigend", "ab 70 %"], [4, "ausreichend", "ab 60 %"], [5, "nicht bestanden", "unter 60 %"]];
    app.innerHTML = `
      <a class="back" href="#/klausur">← Klausur-Simulation</a>
      <h1>Klausur-Ergebnis</h1>
      ${timeout ? `<div class="feedback bad"><strong>Die Zeit ist abgelaufen.</strong><span>Die Klausur wurde automatisch abgegeben.</span></div>` : ""}
      <div class="result-head">
        <svg class="ring" viewBox="0 0 140 140" aria-label="${pct} Prozent richtig">
          <circle class="track" cx="70" cy="70" r="${R}"/>
          <circle class="value" cx="70" cy="70" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}"/>
          <text x="70" y="74" text-anchor="middle">${pct} %</text>
          <text class="sub" x="70" y="94" text-anchor="middle">${right} von ${answers.length}</text>
        </svg>
        <div class="result-text">
          <div class="grade-big g${g.note}">Note ${g.note}</div>
          <div class="big">${esc(g.word)}</div>
          <div class="muted">Bearbeitungszeit ${fmtTime(seconds * 1000)}${session.exam.cfg.minutes ? ` von ${session.exam.cfg.minutes} min` : ""}</div>
        </div>
      </div>
      <div class="grade-scale">${rows.map(([n, w, r]) => `<div class="${n === g.note ? "on" : ""}"><b>${n}</b><span>${w}</span><small>${r}</small></div>`).join("")}</div>
      <p class="muted small">Beispiel-Notenschlüssel: bestanden ab 60 %, darüber in Vierteln bis 100 %. Deine Uni kann andere Grenzen verwenden. Die Simulation nutzt eigene Übungsfragen, keine offiziellen Prüfungsfragen.</p>
      <h2>Nach Thema</h2>
      <div class="topic-bars">${Object.entries(byTopic).map(([tid, t]) => {
        const e = (topicsIndex || []).find((x) => x.id === tid) || { title: tid };
        const p = Math.round((t.r / t.n) * 100);
        return `<div class="tb"><span>${esc(e.icon || "")} ${esc(e.title)}</span><div class="bar" style="--c:${esc(e.color || "var(--accent)")}"><i style="width:${p}%"></i></div><b>${t.r}/${t.n}</b></div>`;
      }).join("")}</div>
      <div class="actions">
        <a class="btn" href="#/klausur">Neue Klausur</a>
        ${wrong.some((a) => a.answered) ? `<a class="btn secondary" href="#/wiederholen">🔁 Wiederholen (${wrong.filter((a) => a.answered).length} neu im Plan)</a>` : ""}
      </div>
      ${wrong.length ? `<h2>Falsch oder offen (${wrong.length})</h2>` : ""}
      ${wrong.map((a) => `
        <div class="card review-item">
          <div><strong>${esc(a.q.prompt)}</strong></div>
          ${a.q.show && a.q.showField ? visualHtml(a.q.show, a.q.showField, "medium", a.q.topicId) : ""}
          ${a.q.show && !a.q.showField ? `<div class="muted" style="white-space:pre-line">${esc(a.q.show)}</div>` : ""}
          <div class="your">Deine Antwort: ${esc(a.chosenText)}</div>
          <div class="right">Richtig: ${esc(a.correctText)}</div>
          ${a.q.explanation ? `<div class="muted">${esc(a.q.explanation)}</div>` : ""}
        </div>`).join("")}
    `;
    drawVisuals(app);
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const ring = app.querySelector(".ring .value");
      if (ring) ring.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(1);
    }));
    if (g.note <= 2) confetti();
  }

  function confetti() {
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = document.createElement("div");
    box.className = "confetti";
    const colors = ["#3b5bdb", "#7048e8", "#ae3ec9", "#2b8a3e", "#f59f00", "#e8590c", "#1c7ed6"];
    for (let i = 0; i < 70; i++) {
      const c = document.createElement("i");
      c.style.left = `${Math.random() * 100}%`;
      c.style.background = colors[i % colors.length];
      c.style.animationDuration = `${1.8 + Math.random() * 1.6}s`;
      c.style.animationDelay = `${Math.random() * 0.4}s`;
      c.style.transform = `rotate(${Math.random() * 360}deg)`;
      box.appendChild(c);
    }
    document.body.appendChild(box);
    setTimeout(() => box.remove(), 4000);
  }

  async function viewOverview(id) {
    const topic = await getTopic(id);
    currentTopic = topic;
    if (!topic) return viewNotFound();
    setTopicColor(await topicEntry(id));
    const cols = Object.keys(topic.fields);
    app.innerHTML = `
      <a class="back" href="#/t/${esc(id)}">← ${esc(topic.title)}</a>
      <h1>Übersicht: ${esc(topic.title)}</h1>
      <div class="table-wrap">
        <table>
          <thead><tr>${cols.map((c) => `<th>${esc(topic.fields[c])}</th>`).join("")}</tr></thead>
          <tbody>
            ${topic.items.map((item) => `<tr>${cols.map((c) => `<td>${
              isVisual(topic, c) ? visualHtml(item.id, c, "small") : esc(item[c] ?? "")
            }</td>`).join("")}</tr>`).join("")}
          </tbody>
        </table>
      </div>
    `;
    drawVisuals(app);
  }

  // Laufende Animation; wird beim Seitenwechsel gestoppt.
  let stopAnimation = null;

  async function viewAnimation(id, animId) {
    const topic = await getTopic(id);
    currentTopic = topic;
    const anim = topic && (topic.animations || []).find((a) => a.id === animId);
    if (!anim) return viewNotFound();
    setTopicColor(await topicEntry(id));
    app.innerHTML = `
      <a class="back" href="#/t/${esc(id)}">← ${esc(topic.title)}</a>
      <h1>${esc(anim.title)}</h1>
      ${anim.description ? `<p class="muted">${esc(anim.description)}</p>` : ""}
      <div id="anim"></div>
    `;
    const start = window.Animations && window.Animations[anim.type];
    const box = document.getElementById("anim");
    if (!start) { box.innerHTML = `<div class="feedback bad"><strong>Animation „${esc(anim.type)}“ nicht gefunden.</strong><span>Wahrscheinlich hat dein Browser noch eine alte Version gespeichert. <a href="javascript:location.reload(true)">Neu laden</a> (oder Cmd+Shift+R) sollte helfen.</span></div>`; return; }
    stopAnimation = start(box, anim.options || {}, topic) || null;
    if (window.Store) Store.addToSet("anims", `${id}/${animId}`);
  }

  function viewNotFound() {
    app.innerHTML = `<h1>Nicht gefunden</h1><p><a href="#/">Zur Startseite</a></p>`;
  }

  // ---------- Routing & Tastatur ----------

  async function route() {
    session = null;
    stopExamTimer();
    if (stopAnimation) { stopAnimation(); stopAnimation = null; }
    if (window.Extras) Extras.leave();
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean).map((x) => { try { return decodeURIComponent(x); } catch { return x; } });
    const X = window.Extras;
    try {
      if (parts[0] === "klausur") await viewExamSetup();
      else if (parts[0] === "bereich") await viewArea(parts[1]);
      else if (parts[0] === "gleichungen" && window.Equations) { setTopicColor({ color: "#c2255c" }); Equations.view(app, parts[1], parts[2] != null ? Number(parts[2]) : null); }
      else if (parts[0] === "nomenklatur" && window.Nomen) { setTopicColor({ color: "#0c8599" }); await Nomen.view(app); }
      else if (X && parts[0] === "fehlerkiste") await X.review();
      else if (X && parts[0] === "werkzeuge") await X.tools();
      else if (parts[0] === "wiederholen" && window.SRS) await SRS.view(parts[1] || (AREAS.find((a) => a.next) || AREAS[0]).id);
      else if (X && parts[0] === "karten") await X.cards(parts[1]);
      else if (X && parts[0] === "formeln") await X.formulas(parts[1]);
      else if (X && parts[0] === "pse") await X.pse(parts[1]);
      else if (X && parts[0] === "suche") await X.search(parts[1] || "");
      else if (X && parts[0] === "fortschritt") await X.stats();
      else if (parts[0] === "t" && parts[1] && parts[2] === "overview") await viewOverview(parts[1]);
      else if (parts[0] === "t" && parts[1] && parts[2] === "anim" && parts[3]) await viewAnimation(parts[1], parts[3]);
      else if (parts[0] === "t" && parts[1]) await viewSetup(parts[1]);
      else await viewHome();
    } catch (err) {
      app.innerHTML = `<h1>Fehler beim Laden</h1><p class="muted">${esc(err.message)}</p>
        <p>Hinweis: Die Seite muss über einen Webserver laufen (z. B. GitHub Pages oder <code>python3 -m http.server</code>), nicht per Doppelklick als Datei.</p>`;
    }
    window.scrollTo(0, 0);
    enter();
    renderNav(parts[0] === "t" ? parts[1] : parts[0]);
    if (window.Extras) Extras.refreshHeader();
  }

  // Neue Ansicht sanft einblenden (auch bei Fragenwechsel)
  function enter() {
    app.classList.remove("view-enter");
    void app.offsetWidth;
    app.classList.add("view-enter");
  }

  async function renderNav(activeId) {
    const nav = document.getElementById("nav");
    if (!nav) return;
    const topics = await getTopics().catch(() => []);
    // Übersichtlich: Fächer statt aller Einzelthemen, danach die Werkzeuge
    const topicArea = (topics.find((t) => t.id === activeId) || {}).area;
    const chemTools = ["gleichungen", "nomenklatur"];
    const areaActive = (a) => (activeId === "bereich" && location.hash.includes(`/bereich/${a.id}`)) || (topicArea || (topics.some((t) => t.id === activeId) ? "bio" : "")) === a.id || (a.id === "chemie" && chemTools.includes(activeId));
    const tools = [["wiederholen", "🔁", "Wiederholen"], ["klausur", "📝", "Klausur"], ["werkzeuge", "🧰", "Werkzeuge"]];
    const toolIds = ["karten", "formeln", "pse", "suche", "fortschritt", "fehlerkiste"]; // gehören zu „Werkzeuge“
    if (toolIds.includes(activeId)) activeId = "werkzeuge";
    nav.innerHTML = `<a href="#/" ${!activeId ? 'aria-current="page"' : ""}><span aria-hidden="true">🏠</span> Start</a>`
      + AREAS.map((a) => `<a href="#/bereich/${a.id}" ${areaActive(a) ? 'aria-current="page"' : ""}><span aria-hidden="true">${a.icon}</span> ${a.title}</a>`).join("")
      + `<span class="nav-sep" aria-hidden="true"></span>`
      + tools.map(([r, i, l]) => `<a href="#/${r}" ${r === activeId ? 'aria-current="page"' : ""}><span aria-hidden="true">${i}</span> ${l}</a>`).join("");
    const cur = nav.querySelector('[aria-current="page"]');
    if (cur && cur.scrollIntoView && nav.scrollWidth > nav.clientWidth) nav.scrollLeft = cur.offsetLeft - nav.clientWidth / 2 + cur.offsetWidth / 2;
  }

  document.addEventListener("keydown", (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.key === "/" && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !(session && !session.done)) {
      e.preventDefault();
      location.hash = "#/suche";
      return;
    }
    if (session && session.exam && !session.done) {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || e.target.closest("#task")) return;
      const q = session.questions[session.index];
      if (!q) return;
      if (!q.kind && /^[1-9]$/.test(e.key)) chooseExam(Number(e.key) - 1);
      else if (e.key === "Enter" || e.key === "ArrowRight") { e.preventDefault(); goExam(session.index + 1); }
      else if (e.key === "ArrowLeft") goExam(session.index - 1);
      return;
    }
    if (!session || session.done) return;
    const answered = session.answers.length > session.index;
    const q = session.questions[session.index];
    if (!answered && (q.kind || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) return;
    if (!answered && /^[1-9]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (i < session.questions[session.index].options.length) answer(i);
    } else if (answered && e.key === "Enter") {
      e.preventDefault();
      goNext();
    } else if (answered && (e.key === "u" || e.key === "U") && !/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) {
      const b = document.getElementById("unsure");
      if (b) b.click();
    }
  });

  // Schnittstelle für js/extras.js (Fehlerkiste, Karteikarten, Suche …)
  window.App = {
    el: app, esc, shuffle, getTopics, getTopic, buildPool, allTypeIds, subLabel, questionByKey,
    startSession, visualHtml, areas: () => AREAS, calcToggle, bindCalcToggle, isPaperKey, noCalc, drawVisuals, setTopicColor, topicEntry, countQuestions, readBest, enter, confetti,
    setCurrentTopic: (t) => { currentTopic = t; },
    cachedTopic: (id) => topicCache.get(id)
  };

  window.addEventListener("hashchange", route);
  // Link auf die aktuelle Adresse (z. B. „Neue Runde“ nach einem Quiz) löst
  // kein hashchange aus, deshalb die Ansicht dann selbst neu aufbauen.
  document.addEventListener("click", (e) => {
    const a = e.target.closest && e.target.closest('a[href^="#"]');
    if (!a || e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey) return;
    if (a.getAttribute("href") === location.hash || (a.getAttribute("href") === "#/" && !location.hash)) {
      e.preventDefault();
      route();
    }
  });
  route();
})();
