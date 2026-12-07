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
    if (!topicsIndex) topicsIndex = await loadJson("data/topics.json");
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

  function visualHtml(itemId, field, size = "large") {
    return `<div class="structure" data-size="${size}" data-field="${esc(field)}" data-item="${esc(itemId)}"></div>`;
  }

  function drawVisuals(root) {
    root.querySelectorAll(".structure[data-item]").forEach((box) => {
      const topic = currentTopic;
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
    const all = topic.items.map((i) => valueOf(topic, i, qt.answer));
    let values;
    if (qt.allOptions) {
      values = [...new Set(all)].sort();
      return values;
    }
    const wanted = (qt.optionCount || 4) - 1;
    let others = [];
    if (qt.preferSame) {
      const same = topic.items.filter((i) => i[qt.preferSame] === item[qt.preferSame]).map((i) => valueOf(topic, i, qt.answer));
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
      show: null,
      options: shuffle(q.options),
      answer: q.answer,
      optionsField: null,
      labelFor: null,
      explanation: q.explanation || ""
    };
  }

  function buildPool(topic, typeIds) {
    const pool = [];
    for (const qt of topic.questionTypes || []) {
      if (!typeIds.includes(qt.id)) continue;
      for (const item of topic.items) pool.push(() => questionFromType(topic, qt, item));
    }
    for (const spec of topic.tasks || []) {
      if (typeIds.includes(spec.id) && window.Tasks) pool.push(...Tasks.makers(topic, spec));
    }
    if (typeIds.includes("__static") && topic.questions) {
      for (const q of topic.questions) pool.push(() => staticQuestion(q));
    }
    return pool;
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
    const anims = loaded.reduce((n, t) => n + (t && t.animations ? t.animations.length : 0), 0);
    app.innerHTML = `
      <section class="hero">
        ${HERO_ART}
        <h1>Übungen fürs Pharmaziestudium</h1>
        <p>Wähle ein Thema, stell dir die Fragetypen zusammen und leg los. Mit Strukturformeln, Zellskizzen, Animationen und Rechenaufgaben.</p>
        <div class="hero-stats">
          <div><b>${topics.length}</b>Themen</div>
          <div><b>${total}</b>Aufgaben</div>
          <div><b>${anims}</b>Animationen</div>
        </div>
      </section>
      <div class="topic-grid stagger">
        ${topics.map((t, i) => {
          const topic = loaded[i];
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
        }).join("")}
      </div>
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
    const tasks = (topic.tasks || []).map((t) => ({ id: t.id, label: t.label }));
    const checked = (tid) => !saved || saved.types.includes(tid);
    const count = saved ? saved.count : "10";

    app.innerHTML = `
      <a class="back" href="#/">← Alle Themen</a>
      <div class="topic-head">
        <span class="topic-icon" aria-hidden="true">${esc(entry.icon || "📘")}</span>
        <h1>${esc(topic.title)}</h1>
      </div>
      <p class="lead">${esc(topic.description || "")}</p>
      ${(topic.animations || []).length ? `
        <h2>Animationen</h2>
        <div class="anim-list stagger">
          ${topic.animations.map((a) => `
            <a class="card anim-card" href="#/t/${esc(id)}/anim/${esc(a.id)}">
              <span class="play" aria-hidden="true">▶</span>
              <span><h3>${esc(a.title)}</h3><p class="muted">${esc(a.description || "")}</p></span>
            </a>`).join("")}
        </div>` : ""}
      <h2>Quiz</h2>
      <form id="setup">
        <fieldset>
          <legend>Was möchtest du üben?</legend>
          <div class="small-links">
            <button type="button" data-all="1">alle</button><button type="button" data-all="0">keine</button>
          </div>
          ${types.length ? `<div class="group-title">Fragen</div><div class="check-grid">${types.map((t) => `
            <label class="check"><input type="checkbox" name="type" value="${esc(t.id)}" ${checked(t.id) ? "checked" : ""}> ${esc(t.label)}</label>
          `).join("")}</div>` : ""}
          ${tasks.length ? `<div class="group-title">Interaktive Aufgaben</div><div class="check-grid">${tasks.map((t) => `
            <label class="check"><input type="checkbox" name="type" value="${esc(t.id)}" ${checked(t.id) ? "checked" : ""}> ${esc(t.label)}</label>
          `).join("")}</div>` : ""}
        </fieldset>
        <fieldset>
          <legend>Wie viele?</legend>
          <div class="check-grid">${["10", "20", "40", "all"].map((n) => `
            <label class="check"><input type="radio" name="count" value="${n}" ${count === n ? "checked" : ""}> ${n === "all" ? "Alle" : n}</label>
          `).join("")}</div>
        </fieldset>
        <div class="actions">
          <button class="btn" type="submit">Quiz starten →</button>
          ${(topic.items || []).length ? `<a class="btn secondary" href="#/t/${esc(id)}/overview">Übersichtstabelle</a>` : ""}
        </div>
      </form>
    `;

    const form = document.getElementById("setup");
    form.querySelectorAll("[data-all]").forEach((b) => b.addEventListener("click", () => {
      form.querySelectorAll('input[name="type"]').forEach((c) => { c.checked = b.dataset.all === "1"; });
    }));
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const typeIds = [...form.querySelectorAll('input[name="type"]:checked')].map((c) => c.value);
      const countValue = form.querySelector('input[name="count"]:checked').value;
      if (!typeIds.length) { alertInline(form, "Bitte mindestens einen Fragetyp wählen."); return; }
      writeSettings(id, { types: typeIds, count: countValue });
      const pool = shuffle(buildPool(topic, typeIds));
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

  function startSession(topic, questions) {
    session = { topic, questions, index: 0, answers: [], streak: 0 };
    renderQuestion();
  }

  function optionLabel(q, value) {
    return q.labelFor ? q.labelFor[value] : value;
  }

  function renderQuestion() {
    const { topic, questions, index } = session;
    const q = questions[index];
    const pct = Math.round((index / questions.length) * 100);
    if (q.kind) return renderTask(q, topic, index, questions.length, pct);
    app.innerHTML = `
      ${quizTop(topic, `Frage ${index + 1} von ${questions.length}`, pct)}
      <div class="prompt">${esc(q.prompt)}</div>
      ${q.show && q.showField ? visualHtml(q.show, q.showField) : ""}
      ${q.show && !q.showField ? `<div class="card">${esc(q.show)}</div>` : ""}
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
      <a class="back" href="#/t/${esc(topic.id)}">← Abbrechen</a>
      <div class="quiz-top"><span>${label}</span><span class="streak ${session.streak >= 2 ? "on" : ""}" id="streak">🔥 ${session.streak} in Folge</span></div>
      <div class="progress"><span style="width:${session.index ? prev : 0}%"></span></div>`;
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
    updateStreak(ok);
    Tasks.reveal(q, el, ans);
    document.getElementById("check").remove();
    const last = session.index === session.questions.length - 1;
    const sc = Tasks.score(q, ans);
    document.getElementById("after").innerHTML = `
      <div class="feedback ${ok ? "good" : "bad"}">
        <strong>${ok ? pick(PRAISE) : `Noch nicht ganz${sc ? ` (${esc(sc)})` : ""}.${
          q.kind === "order" || q.kind === "numeric" || q.kind === "text" || q.kind === "balance" || q.kind === "mo" ? ` Richtig ist: ${esc(Tasks.correctText(q))}` : q.kind === "truefalse" ? " Die richtige Antwort ist jeweils umrandet." : q.kind === "cloze" ? " Die richtigen Wörter stehen grün neben den Lücken." : " Die richtigen Antworten stehen grün unter den Feldern."}`}</strong>
        ${q.explanation ? `<span>${esc(q.explanation)}</span>` : ""}
      </div>
      <div class="actions"><button class="btn" id="next">${last ? "Auswertung" : "Weiter"} (Enter)</button></div>
    `;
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
        <button class="btn" id="next">${last ? "Auswertung" : "Weiter"} (Enter)</button>
      </div>
    `;
    const next = document.getElementById("next");
    next.addEventListener("click", goNext);
    next.focus();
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
    writeBest(topic.id, pct);
    const R = 58, C = 2 * Math.PI * R;
    const verdict = pct === 100 ? "Alles richtig. Stark!" : pct >= 80 ? "Sehr gut!" : pct >= 50 ? "Gut, da geht noch was." : "Dranbleiben, Übung macht's.";
    app.innerHTML = `
      <a class="back" href="#/t/${esc(topic.id)}">← Zurück zu ${esc(topic.title)}</a>
      <h1>Auswertung</h1>
      <div class="result-head">
        <svg class="ring" viewBox="0 0 140 140" aria-label="${pct} Prozent richtig">
          <circle class="track" cx="70" cy="70" r="${R}"/>
          <circle class="value" cx="70" cy="70" r="${R}" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${C.toFixed(1)}"/>
          <text x="70" y="74" text-anchor="middle">${pct} %</text>
          <text class="sub" x="70" y="94" text-anchor="middle">${right} von ${answers.length}</text>
        </svg>
        <div class="result-text"><div class="big">${verdict}</div>
          <div class="muted">${wrong.length ? `${wrong.length} ${wrong.length === 1 ? "Frage" : "Fragen"} zum Wiederholen` : "Keine Fehler in dieser Runde."}</div></div>
      </div>
      <div class="actions">
        ${wrong.length ? `<button class="btn" id="retry-wrong">Fehler wiederholen (${wrong.length})</button>` : ""}
        <a class="btn secondary" href="#/t/${esc(topic.id)}">Neue Runde</a>
      </div>
      ${wrong.length ? `<h2>Falsch beantwortet</h2>` : ""}
      ${wrong.map((a) => `
        <div class="card review-item">
          <div><strong>${esc(a.q.prompt)}</strong></div>
          ${a.q.show && a.q.showField ? visualHtml(a.q.show, a.q.showField, "medium") : ""}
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
        startSession(topic, qs);
      });
    }
    session.done = true;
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
  }

  function viewNotFound() {
    app.innerHTML = `<h1>Nicht gefunden</h1><p><a href="#/">Zur Startseite</a></p>`;
  }

  // ---------- Routing & Tastatur ----------

  async function route() {
    session = null;
    if (stopAnimation) { stopAnimation(); stopAnimation = null; }
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    try {
      if (parts[0] === "t" && parts[1] && parts[2] === "overview") await viewOverview(parts[1]);
      else if (parts[0] === "t" && parts[1] && parts[2] === "anim" && parts[3]) await viewAnimation(parts[1], parts[3]);
      else if (parts[0] === "t" && parts[1]) await viewSetup(parts[1]);
      else await viewHome();
    } catch (err) {
      app.innerHTML = `<h1>Fehler beim Laden</h1><p class="muted">${esc(err.message)}</p>
        <p>Hinweis: Die Seite muss über einen Webserver laufen (z. B. GitHub Pages oder <code>python3 -m http.server</code>), nicht per Doppelklick als Datei.</p>`;
    }
    window.scrollTo(0, 0);
    enter();
    renderNav(parts[1]);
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
    nav.innerHTML = topics.map((t) => `<a href="#/t/${esc(t.id)}" ${t.id === activeId ? 'aria-current="page" style="color:var(--text);background:var(--bg-2)"' : ""}>${esc(t.icon || "")} ${esc(t.short || t.title)}</a>`).join("");
  }

  document.addEventListener("keydown", (e) => {
    if (!session || session.done || e.metaKey || e.ctrlKey || e.altKey) return;
    const answered = session.answers.length > session.index;
    const q = session.questions[session.index];
    if (!answered && (q.kind || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName))) return;
    if (!answered && /^[1-9]$/.test(e.key)) {
      const i = Number(e.key) - 1;
      if (i < session.questions[session.index].options.length) answer(i);
    } else if (answered && e.key === "Enter") {
      e.preventDefault();
      goNext();
    }
  });

  window.addEventListener("hashchange", route);
  route();
})();
