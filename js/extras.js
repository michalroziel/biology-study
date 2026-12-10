/* Lernwerkzeuge rund um das Quiz: Fehlerkiste, Karteikarten, Formelsammlung,
 * Periodensystem, Suche, Fortschritt mit Abzeichen, Kopfzeile und Dark Mode.
 * Nutzt window.App (aus app.js) und window.Store (aus store.js). */
(function () {
  "use strict";

  const A = () => window.App;
  const esc = (v) => A().esc(v);
  let cleanup = [];

  function leave() {
    cleanup.forEach((fn) => { try { fn(); } catch { /* egal */ } });
    cleanup = [];
  }
  function onKey(fn) {
    document.addEventListener("keydown", fn);
    cleanup.push(() => document.removeEventListener("keydown", fn));
  }

  const fmtDate = (t) => new Date(t).toLocaleDateString("de-DE", { weekday: "short", day: "2-digit", month: "2-digit" });
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  // ---------- Kopfzeile: Tagesziel, Fehlerkiste, Design ----------
  function ringSvg(value, max, size = 22) {
    const r = size / 2 - 3, c = 2 * Math.PI * r, p = Math.min(1, max ? value / max : 0);
    return `<svg class="mini-ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}" aria-hidden="true">
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="t"/>
      <circle cx="${size / 2}" cy="${size / 2}" r="${r}" class="v${p >= 1 ? " full" : ""}" stroke-dasharray="${c.toFixed(1)}" stroke-dashoffset="${(c * (1 - p)).toFixed(1)}"/></svg>`;
  }

  function refreshHeader() {
    const S = window.Store;
    if (!S) return;
    const pill = document.getElementById("goal-pill");
    if (pill) {
      const t = S.today(), g = S.goal();
      pill.innerHTML = `${ringSvg(t, g)}<span>${Math.min(t, 999)}/${g}</span>`;
      pill.title = `Tagesziel: ${t} von ${g} Antworten heute${S.streak() ? ` · ${S.streak()} Tage in Folge` : ""}`;
      pill.classList.toggle("done", t >= g);
    }
    const due = S.boxDue().length;
    const cnt = document.getElementById("box-count");
    if (cnt) { cnt.textContent = due > 99 ? "99+" : String(due); cnt.hidden = !due; }
    const tb = document.getElementById("theme-btn");
    if (tb) {
      const dark = S.theme() === "dark";
      tb.innerHTML = dark ? ICON.sun : ICON.moon;
      tb.title = dark ? "Helles Design" : "Dunkles Design";
      tb.setAttribute("aria-label", tb.title);
    }
  }

  const ICON = {
    moon: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/></svg>`,
    sun: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>`
  };

  function initHeader() {
    const tb = document.getElementById("theme-btn");
    if (tb) tb.addEventListener("click", () => {
      Store.setTheme(Store.theme() === "dark" ? "light" : "dark");
      refreshHeader();
    });
    if (window.Store) {
      Store.onBadge(toastBadge);
      // Nach jeder Antwort die Kopfzeile aktualisieren
      const rec = Store.record;
      Store.record = function (q, ok) { rec(q, ok); refreshHeader(); };
    }
    refreshHeader();
  }

  // ---------- Hinweise (Toasts) ----------
  function toast(html) {
    let box = document.querySelector(".toasts");
    if (!box) { box = document.createElement("div"); box.className = "toasts"; document.body.appendChild(box); }
    const t = document.createElement("div");
    t.className = "toast";
    t.innerHTML = html;
    box.appendChild(t);
    setTimeout(() => t.classList.add("out"), 3800);
    setTimeout(() => t.remove(), 4300);
  }
  function toastBadge(b) {
    toast(`<span class="toast-icon">${b.icon}</span><span><b>Neues Abzeichen: ${esc(b.title)}</b><br><small>${esc(b.desc)}</small></span>`);
  }

  // ---------- Startseite ----------
  function todayStrip() {
    const S = window.Store;
    if (!S) return "";
    const t = S.today(), g = S.goal(), st = S.streak(), due = S.boxDue().length, total = S.boxEntries().length;
    return `<div class="today stagger">
      <a class="today-card" href="#/fortschritt">${ringSvg(t, g, 46)}<span><b>${t} / ${g}</b><small>${t >= g ? "Tagesziel geschafft 🎉" : "Antworten heute"}</small></span></a>
      <a class="today-card" href="#/fortschritt"><span class="today-icon">🔥</span><span><b>${plural(st, "Tag", "Tage")}</b><small>${st ? "in Folge geübt" : "Heute anfangen?"}</small></span></a>
      <a class="today-card" href="#/klausur"><span class="today-icon">📝</span><span><b>Klausur</b><small>Simulation mit Note</small></span></a>
    </div>`;
  }

  const TOOLS = [
    ["#/klausur", "📝", "Klausur-Simulation", "Gemischte Fragen mit Timer und Note"],
    ["#/wiederholen", "🔁", "Wiederholen", "Fällige und neue Fragen, mit Klausurtermin"],
    ["#/karten", "🃏", "Karteikarten", "Begriffe, Elemente und Wissensfragen"],
    ["#/formeln", "📐", "Formelsammlung", "Spickzettel pro Thema, zum Ausdrucken"],
    ["#/pse", "🧱", "Periodensystem", "Interaktiv, mit Infos und Quiz"],
    ["#/gleichungen", "⚖️", "Gleichungen", "Reaktions- und Redoxgleichungen ausgleichen"],
    ["#/nomenklatur", "🏷️", "Nomenklatur", "Name aus Formel und umgekehrt"],
    ["#/suche", "🔍", "Suche", "Alle Fragen, Begriffe und Formeln durchsuchen"],
    ["#/fortschritt", "📈", "Fortschritt", "Schwächen, Lerntage, Abzeichen, Sicherung"],
    ["#/fehlerkiste", "📋", "Alle Wiederholungsfragen", "Liste aller Fragen im Plan, nach Thema"]
  ];
  // Eine Seite für alle Werkzeuge (statt vieler Menüpunkte)
  async function tools() {
    A().setTopicColor(null);
    A().el.innerHTML = `
      <a class="back" href="#/">← Startseite</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">🧰</span><h1>Werkzeuge</h1></div>
      <div class="tool-grid stagger">${TOOLS.map(([h, i, t, d]) => `
        <a class="tool-card" href="${h}"><span class="tool-icon" aria-hidden="true">${i}</span><span><b>${t}</b><small>${d}</small></span></a>`).join("")}</div>
      <h2 class="section-title">Einstellungen</h2>
      ${A().calcToggle ? A().calcToggle() : ""}`;
    if (A().bindCalcToggle) A().bindCalcToggle(A().el);
  }
  function toolGrid() {
    return `<h2 class="section-title">Lernwerkzeuge</h2><div class="tool-grid stagger">${TOOLS.map(([h, i, t, d]) => `
      <a class="tool-card" href="${h}"><span class="tool-icon" aria-hidden="true">${i}</span><span><b>${t}</b><small>${d}</small></span></a>`).join("")}</div>`;
  }

  // ---------- Fehlerkiste ----------
  async function review() {
    const S = window.Store;
    A().setTopicColor(null);
    const topics = await A().getTopics();
    const all = S.boxEntries();
    const now = Date.now();
    const due = all.filter((e) => e.due <= now);
    const perBox = [1, 2, 3, 4, 5].map((b) => all.filter((e) => e.box === b).length);
    const when = ["", "sofort", "nach 1 Tag", "nach 3 Tagen", "nach 7 Tagen", "nach 14 Tagen"];
    const byTopic = {};
    all.sort((a, b) => a.due - b.due).forEach((e) => { (byTopic[e.topic] = byTopic[e.topic] || []).push(e); });
    const app = A().el;
    app.innerHTML = `
      <a class="back" href="#/wiederholen">← Wiederholen</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">📋</span><h1>Alle Wiederholungsfragen</h1></div>
      <p class="lead">Alle Fächer zusammen. Falsch beantwortete Fragen starten in Fach 1, richtige rücken weiter und kommen später wieder. Wer Fach 5 schafft, gilt als gelernt. Hier kannst du einzelne Fragen auch herausnehmen.</p>
      <div class="leitner">${perBox.map((n, i) => `
        <div class="lb${n ? "" : " empty"}"><b>${n}</b><span>Fach ${i + 1}</span><small>${when[i + 1]}</small></div>`).join("")}</div>
      <div class="actions">
        <button class="btn" id="go-due" ${due.length ? "" : "disabled"}>Fällige üben (${due.length})</button>
        <button class="btn secondary" id="go-all" ${all.length ? "" : "disabled"}>Alle üben (${all.length})</button>
      </div>
      <div id="box-msg"></div>
      ${all.length ? Object.entries(byTopic).map(([tid, list]) => {
        const t = topics.find((x) => x.id === tid) || { title: tid };
        return `<h2>${esc(t.icon || "")} ${esc(t.title)} <span class="muted small">(${list.length})</span></h2>
          <div class="box-list">${list.map((e) => `
            <div class="box-item" data-key="${esc(e.key)}">
              <span class="box-fach f${e.box}" title="Fach ${e.box}">${e.box}</span>
              <span class="box-text">${esc(e.prompt)}<small>${e.due <= now ? "fällig" : `fällig ab ${fmtDate(e.due)}`}${e.wrong > 1 ? ` · ${e.wrong}× falsch` : ""}</small></span>
              <button class="icon-btn small" data-del="${esc(e.key)}" title="Aus der Kiste nehmen" aria-label="Aus der Kiste nehmen">✕</button>
            </div>`).join("")}</div>`;
      }).join("") : `<div class="empty-state"><div class="big-emoji">🎉</div><p>Die Kiste ist leer. Falsch beantwortete Fragen aus Quiz und Klausur landen automatisch hier.</p><a class="btn secondary" href="#/klausur">Klausur-Simulation starten</a></div>`}
    `;
    app.querySelectorAll("[data-del]").forEach((b) => b.addEventListener("click", () => {
      S.boxRemove(b.dataset.del);
      const row = b.closest(".box-item");
      row.classList.add("gone");
      setTimeout(() => review(), 250);
      refreshHeader();
    }));
    const start = async (list) => {
      const paper = await Promise.all(list.map((e) => A().isPaperKey(e.key)));
      const keys = A().shuffle(list.filter((e, i) => !paper[i]).map((e) => e.key)).slice(0, 40);
      if (!keys.length) { document.getElementById("box-msg").innerHTML = `<div class="feedback good"><strong>Hier liegen nur Rechenaufgaben, und „Ohne Rechnen“ ist an.</strong></div>`; return; }
      const qs = (await Promise.all(keys.map((k) => A().questionByKey(k).catch(() => null))));
      keys.forEach((k, i) => { if (!qs[i]) S.boxRemove(k); }); // Frage gibt es nicht mehr
      const ok = qs.filter(Boolean);
      if (!ok.length) { document.getElementById("box-msg").innerHTML = `<div class="feedback bad"><strong>Diese Fragen gibt es nicht mehr.</strong></div>`; return; }
      A().startSession({ id: "box", title: "Wiederholen" }, ok, { mode: "review", back: "#/fehlerkiste", backLabel: "Alle Wiederholungsfragen" });
    };
    document.getElementById("go-due").addEventListener("click", () => start(due));
    document.getElementById("go-all").addEventListener("click", () => start(all));
  }

  // ---------- Karteikarten ----------
  const CARD_KEY = "ps-cards";
  const cardState = () => { try { return JSON.parse(localStorage.getItem(CARD_KEY)) || {}; } catch { return {}; } };
  function saveCard(key, known) {
    const st = cardState();
    const e = st[key] || { k: 0, n: 0 };
    e.n++; if (known) e.k++;
    e.l = known ? 1 : 0;
    st[key] = e;
    try { localStorage.setItem(CARD_KEY, JSON.stringify(st)); } catch { /* egal */ }
  }

  function itemCards(topic) {
    if (!(topic.items || []).length || !topic.fields) return [];
    const vf = topic.visualFields || Object.fromEntries((topic.structureFields || []).map((f) => [f, "amino"]));
    const fields = Object.keys(topic.fields).filter((f) => f !== "name");
    return topic.items.map((item) => ({
      key: `i|${topic.id}|${item.id}`, group: "items", topicId: topic.id,
      front: `<div class="card-big">${esc(item.name)}</div>`,
      back: `<div class="card-title">${esc(item.name)}</div>
        ${fields.filter((f) => f in vf).map((f) => A().visualHtml(item.id, f, "medium", topic.id)).join("")}
        <dl class="card-dl">${fields.filter((f) => !(f in vf) && item[f] != null && item[f] !== "").map((f) => `<dt>${esc(topic.fields[f])}</dt><dd>${esc(item[f])}</dd>`).join("")}</dl>
        ${item.note && !fields.includes("note") ? `<p class="card-note">${esc(item.note)}</p>` : ""}`
    }));
  }
  function questionCards(topic) {
    return (topic.questions || []).map((q, i) => ({
      key: `q|${topic.id}|${i}`, group: "questions", topicId: topic.id,
      front: `<div class="card-q">${esc(q.prompt)}</div>`,
      back: `<div class="card-title">${esc(q.answer)}</div>${q.explanation ? `<p class="card-note">${esc(q.explanation)}</p>` : ""}`
    }));
  }
  function elementCards() {
    const P = window.Periodic;
    return P.ELEMENTS.filter((e) => e.important).map((e) => ({
      key: `e|${e.symbol}`, group: "elements", topicId: null,
      front: `<div class="card-big el-sym cat-${e.cat}">${esc(e.symbol)}</div><div class="muted">Wie heißt das Element? Was weißt du darüber?</div>`,
      back: `<div class="card-title">${esc(e.name)} <span class="muted">(${esc(e.symbol)}, Z = ${e.z})</span></div>
        <dl class="card-dl"><dt>Gruppe</dt><dd>${esc(e.catName)}</dd><dt>Atommasse</dt><dd>${esc(e.mass)} u</dd>${e.ox ? `<dt>Oxidationsstufen</dt><dd>${esc(e.ox)}</dd>` : ""}${e.en ? `<dt>EN</dt><dd>${esc(e.en)}</dd>` : ""}</dl>
        <p class="card-note">${esc(e.note || "")}</p>`
    }));
  }

  async function cards(deckId) {
    const app = A().el;
    const topics = await A().getTopics();
    if (!deckId) {
      A().setTopicColor(null);
      const loaded = await Promise.all(topics.map((t) => A().getTopic(t.id).catch(() => null)));
      const st = cardState();
      const knownIn = (prefix) => Object.entries(st).filter(([k, v]) => k.startsWith(prefix) && v.l === 1).length;
      const decks = topics.map((t, i) => {
        const topic = loaded[i];
        if (!topic) return "";
        const n = itemCards(topic).length + questionCards(topic).length;
        if (!n) return "";
        const known = knownIn(`i|${t.id}|`) + knownIn(`q|${t.id}|`);
        return deckTile(`#/karten/${t.id}`, t.icon, t.title, n, known, t.color);
      });
      const nEl = elementCards().length;
      app.innerHTML = `
        <a class="back" href="#/">← Startseite</a>
        <div class="topic-head"><span class="topic-icon" aria-hidden="true">🃏</span><h1>Karteikarten</h1></div>
        <p class="lead">Karte ansehen, im Kopf beantworten, umdrehen und ehrlich bewerten. Karten, die du nicht wusstest, kommen in derselben Runde noch einmal.</p>
        <div class="deck-grid stagger">${decks.join("")}${deckTile("#/karten/elemente", "🧱", "Wichtige Elemente", nEl, knownIn("e|"), "#495057")}</div>`;
      return;
    }
    let deck, title, back, color;
    if (deckId === "elemente") {
      deck = elementCards(); title = "Wichtige Elemente"; back = "#/karten"; color = null;
    } else {
      const topic = await A().getTopic(deckId);
      if (!topic) { app.innerHTML = `<h1>Nicht gefunden</h1>`; return; }
      const entry = await A().topicEntry(deckId);
      A().setTopicColor(entry);
      A().setCurrentTopic(topic);
      deck = itemCards(topic).concat(questionCards(topic)); title = topic.title; back = `#/t/${deckId}`; color = entry;
    }
    if (!color) A().setTopicColor(null);
    const groups = [...new Set(deck.map((c) => c.group))];
    // Direkt loslegen: nicht gewusste Karten zuerst. Filter stehen über der Karte.
    const start = (opt) => {
      const st = cardState();
      const isUnknown = (c) => !st[c.key] || st[c.key].l !== 1;
      let list = deck.filter((c) => opt.group === "all" || c.group === opt.group);
      if (opt.unknown) list = list.filter(isUnknown);
      list = A().shuffle(list.filter(isUnknown)).concat(A().shuffle(list.filter((c) => !isUnknown(c))));
      runCards(list, title, back, { groups, opt, deck, isUnknown, restart: start });
    };
    start({ group: "all", unknown: false });
  }

  function deckTile(href, icon, title, n, known, color) {
    const p = n ? Math.round((known / n) * 100) : 0;
    return `<a class="deck" href="${esc(href)}" style="--c:${esc(color || "var(--accent)")}">
      <span class="deck-stack" aria-hidden="true"><i></i><i></i><span>${esc(icon || "📘")}</span></span>
      <b>${esc(title)}</b><small>${n} Karten · ${known} gewusst</small>
      <div class="bar"><span style="width:${p}%"></span></div></a>`;
  }

  const G_NAME = { items: "Begriffe", questions: "Wissensfragen", elements: "Elemente" };
  let cardKeyOff = null;
  function runCards(queue, title, back, f) {
    const app = A().el;
    const total = queue.length;
    if (cardKeyOff) { cardKeyOff(); cardKeyOff = null; }
    const filterBar = () => !f ? "" : `
        <div class="deck-filter">
          ${f.groups.length > 1 ? `<span class="seg" role="group" aria-label="Kartenart">${["all", ...f.groups].map((g) => `<button type="button" class="${f.opt.group === g ? "on" : ""}" data-g="${g}">${g === "all" ? "Alle" : G_NAME[g]}</button>`).join("")}</span>` : ""}
          <label class="check"><input type="checkbox" id="only-unknown" ${f.opt.unknown ? "checked" : ""}> Nur nicht gewusste (${f.deck.filter((c) => (f.opt.group === "all" || c.group === f.opt.group) && f.isUnknown(c)).length})</label>
        </div>`;
    const bindFilter = () => {
      if (!f) return;
      app.querySelectorAll("[data-g]").forEach((b) => b.addEventListener("click", () => f.restart({ ...f.opt, group: b.dataset.g })));
      const u = document.getElementById("only-unknown");
      if (u) u.addEventListener("change", () => f.restart({ ...f.opt, unknown: u.checked }));
    };
    if (!total) {
      app.innerHTML = `<a class="back" href="${esc(back)}">← ${esc(title)}</a><h1>Karteikarten: ${esc(title)}</h1>${filterBar()}
        <div class="empty-state"><div class="big-emoji">🎉</div><p>${f && f.deck.length ? "Keine Karten übrig: alles gewusst." : "Zu diesem Thema gibt es keine Karteikarten."}</p></div>`;
      bindFilter();
      return;
    }
    let done = 0, firstTry = 0;
    const seen = new Set();
    let flipped = false;
    const show = () => {
      if (!queue.length) return finish();
      const c = queue[0];
      flipped = false;
      app.innerHTML = `
        <a class="back" href="${esc(back)}">← Beenden</a>
        ${done === 0 && queue.length === total ? filterBar() : ""}
        <div class="quiz-top"><span>Karte ${Math.min(done + 1, total)} von ${total}${queue.length > total - done ? ` · ${queue.length - (total - done)} Wiederholung${queue.length - (total - done) > 1 ? "en" : ""}` : ""}</span><span>${firstTry} gewusst</span></div>
        <div class="progress"><span style="width:${Math.round((done / total) * 100)}%"></span></div>
        <div class="flash" id="flash" tabindex="0" role="button" aria-label="Karte umdrehen">
          <div class="flash-face front" id="face">${c.front}<div class="flip-hint">Antippen zum Umdrehen</div></div>
        </div>
        <div class="flash-bar">
          <div class="actions flash-actions" id="turn"><button class="btn" id="turn-btn">🔄 Umdrehen <kbd class="kbd-hint">Leertaste</kbd></button></div>
          <div class="actions flash-actions" id="rate" hidden>
            <button class="btn secondary bad-btn" id="again">😕 Nochmal <kbd class="kbd-hint">1</kbd></button>
            <button class="btn good-btn" id="known">✅ Gewusst <kbd class="kbd-hint">2</kbd></button>
          </div>
        </div>`;
      A().drawVisuals(app);
      bindFilter();
      const flash = document.getElementById("flash");
      flash.addEventListener("click", (e) => { if (!e.target.closest("a, button, input")) flip(); });
      document.getElementById("turn-btn").addEventListener("click", flip);
      document.getElementById("again").addEventListener("click", () => rate(false));
      document.getElementById("known").addEventListener("click", () => rate(true));
    };
    // Umdrehen: Karte zur Seite kippen, Inhalt tauschen, zurückkippen
    const flip = () => {
      const f = document.getElementById("flash");
      const face = document.getElementById("face");
      if (!f || f.dataset.busy) return;
      flipped = !flipped;
      f.dataset.busy = "1";
      face.classList.add("turn-out");
      document.getElementById("rate").hidden = false;
      document.getElementById("turn").hidden = true;
      setTimeout(() => {
        const c = queue[0];
        face.className = `flash-face ${flipped ? "back" : "front"} turn-in`;
        face.innerHTML = flipped ? c.back : `${c.front}<div class="flip-hint">Antippen zum Umdrehen</div>`;
        if (flipped) A().drawVisuals(face);
        setTimeout(() => { face.classList.remove("turn-in"); delete f.dataset.busy; }, 160);
      }, 120);
    };
    const rate = (known) => {
      if (!flipped) return;
      const c = queue.shift();
      saveCard(c.key, known);
      if (window.Store) Store.bump("cards");
      const first = !seen.has(c.key);
      seen.add(c.key);
      if (known) { done++; if (first) firstTry++; } else queue.splice(Math.min(3, queue.length), 0, c);
      show();
      A().enter();
    };
    const finish = () => {
      const pct = Math.round((firstTry / total) * 100);
      app.innerHTML = `
        <a class="back" href="${esc(back)}">← ${esc(title)}</a>
        <h1>Stapel geschafft</h1>
        <div class="empty-state"><div class="big-emoji">${pct >= 80 ? "🏆" : pct >= 50 ? "💪" : "🌱"}</div>
          <p><b>${firstTry} von ${total}</b> Karten auf Anhieb gewusst (${pct} %).</p>
          <div class="actions center"><a class="btn" href="${esc(location.hash)}" id="again-deck">Noch eine Runde</a><a class="btn secondary" href="#/karten">Andere Karten</a></div></div>`;
      document.getElementById("again-deck").addEventListener("click", (e) => { e.preventDefault(); window.dispatchEvent(new HashChangeEvent("hashchange")); });
      if (pct >= 80) A().confetti();
    };
    const keys = (e) => {
      if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) || !document.getElementById("flash")) return;
      if (e.key === " " || e.key === "Enter") { e.preventDefault(); flip(); }
      else if (e.key === "1") rate(false);
      else if (e.key === "2") rate(true);
    };
    document.addEventListener("keydown", keys);
    cardKeyOff = () => document.removeEventListener("keydown", keys);
    cleanup.push(() => { if (cardKeyOff) { cardKeyOff(); cardKeyOff = null; } });
    show();
  }

  // ---------- Formelsammlung ----------
  let formulasCache = null;
  async function getFormulas() {
    if (!formulasCache) {
      const res = await fetch("data/formulas.json", { cache: "no-cache" });
      formulasCache = res.ok ? await res.json() : {};
    }
    return formulasCache;
  }

  async function formulas(topicId) {
    const app = A().el;
    const data = await getFormulas();
    const topics = await A().getTopics();
    const list = topicId ? topics.filter((t) => t.id === topicId) : topics.filter((t) => data[t.id]);
    if (topicId) A().setTopicColor(await A().topicEntry(topicId)); else A().setTopicColor(null);
    const loaded = await Promise.all(list.map((t) => A().getTopic(t.id).catch(() => null)));
    const section = (t, topic) => {
      const secs = data[t.id] || [];
      if (!secs.length) return `<p class="muted">Für dieses Thema gibt es noch keinen Spickzettel.</p>`;
      return secs.map((s) => {
        if (s.itemTable && topic) {
          return `<h3 class="f-h">${esc(s.title)}</h3><div class="table-wrap f-table"><table><thead><tr>${s.itemTable.map((f) => `<th>${esc(topic.fields[f] || f)}</th>`).join("")}</tr></thead>
            <tbody>${topic.items.map((it) => `<tr>${s.itemTable.map((f) => `<td>${esc(it[f] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
        }
        return `<h3 class="f-h">${esc(s.title)}</h3><div class="f-grid">${(s.items || []).map((f) => `
          <div class="f-card"><div class="f-name">${esc(f.name)}</div><div class="f-formula">${esc(f.formula)}</div>${f.note ? `<div class="f-note">${esc(f.note)}</div>` : ""}</div>`).join("")}</div>`;
      }).join("");
    };
    app.innerHTML = `
      <a class="back no-print" href="${topicId ? `#/t/${esc(topicId)}` : "#/"}">← ${topicId ? esc(list[0] ? list[0].title : "") : "Startseite"}</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">📐</span><h1>${topicId ? `Spickzettel: ${esc(list[0] ? list[0].title : topicId)}` : "Formelsammlung"}</h1></div>
      <div class="actions no-print">
        <button class="btn" id="print">🖨️ Drucken / als PDF</button>
        ${topicId ? `<a class="btn secondary" href="#/formeln">Alle Themen</a>` : ""}
      </div>
      ${!topicId ? `<nav class="f-toc no-print">${list.map((t) => `<a href="#/formeln/${esc(t.id)}">${esc(t.icon || "")} ${esc(t.short || t.title)}</a>`).join("")}</nav>` : ""}
      ${list.map((t, i) => `<section class="f-topic" style="--c:${esc(t.color || "var(--accent)")}">${topicId ? "" : `<h2>${esc(t.icon || "")} ${esc(t.title)}</h2>`}${section(t, loaded[i])}</section>`).join("")}
    `;
    document.getElementById("print").addEventListener("click", () => window.print());
  }

  // ---------- Periodensystem ----------
  async function pse(symbol) {
    const app = A().el;
    const P = window.Periodic;
    A().setTopicColor(null);
    let mode = "cat"; // cat | en
    let quiz = null;
    let filter = null;
    app.innerHTML = `
      <a class="back" href="#/">← Startseite</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">🧱</span><h1>Periodensystem</h1></div>
      <div class="pse-bar">
        <div class="seg" role="group" aria-label="Färbung">
          <button type="button" data-mode="cat" class="on">Elementgruppen</button>
          <button type="button" data-mode="en">Elektronegativität</button>
        </div>
        <button class="btn secondary small-btn" id="pse-quiz">🎯 Quiz: Wo steht …?</button>
      </div>
      <div id="pse-quizbox"></div>
      <div class="pse-wrap"><div class="pse" id="pse">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18].map((g) => `<div class="pse-g" style="grid-row:1;grid-column:${g + 1}">${g}</div>`).join("")}
        ${[1, 2, 3, 4, 5, 6, 7].map((p) => `<div class="pse-g" style="grid-row:${p + 1};grid-column:1">${p}</div>`).join("")}
        <div class="pse-ph cat-la" style="grid-row:7;grid-column:4">57–71</div>
        <div class="pse-ph cat-ac" style="grid-row:8;grid-column:4">89–103</div>
        ${P.ELEMENTS.map((e) => `<button type="button" class="el cat-${e.cat}${e.important ? " imp" : ""}" data-z="${e.z}" style="grid-row:${e.row + 1 + (e.row > 7 ? 0 : 0)};grid-column:${e.col + 1}" title="${esc(e.name)}">
          <small>${e.z}</small><b>${esc(e.symbol)}</b><span>${esc(e.name)}</span></button>`).join("")}
      </div></div>
      <div class="pse-legend">${Object.entries(P.CATEGORIES).map(([k, v]) => `<button type="button" class="lg cat-${k}" data-cat="${k}">${esc(v)}</button>`).join("")}
        <span class="lg-note">● wichtig fürs Studium</span></div>
      <div id="pse-detail" class="pse-detail"></div>
    `;
    const grid = document.getElementById("pse");
    const detail = document.getElementById("pse-detail");
    const enColor = (en) => {
      if (!en) return "";
      const v = (parseFloat(en.replace(",", ".")) - 0.7) / (4.0 - 0.7);
      return `hsl(${Math.round(220 - v * 220)} 70% ${document.documentElement.dataset.theme === "dark" || (!document.documentElement.dataset.theme && matchMedia("(prefers-color-scheme: dark)").matches) ? 32 : 78}%)`;
    };
    const paint = () => {
      grid.classList.toggle("en-mode", mode === "en");
      grid.querySelectorAll(".el").forEach((b) => {
        const e = P.byZ(Number(b.dataset.z));
        b.style.background = mode === "en" ? (enColor(e.en) || "var(--bg-2)") : "";
        b.classList.toggle("dim", !!filter && e.cat !== filter);
      });
      app.querySelectorAll(".lg").forEach((l) => l.classList.toggle("on", l.dataset.cat === filter));
    };
    const showDetail = (e) => {
      grid.querySelectorAll(".el.sel").forEach((b) => b.classList.remove("sel"));
      const b = grid.querySelector(`[data-z="${e.z}"]`);
      if (b) b.classList.add("sel");
      const cfg = P.config(e.z);
      detail.innerHTML = `<div class="card pse-card">
        <div class="pse-big cat-${e.cat}"><small>${e.z}</small><b>${esc(e.symbol)}</b><span>${esc(e.mass)}</span></div>
        <div class="pse-info">
          <h2>${esc(e.name)}</h2>
          <dl class="card-dl">
            <dt>Ordnungszahl</dt><dd>${e.z} (${e.z} Protonen)</dd>
            <dt>Atommasse</dt><dd>${esc(e.mass)} u</dd>
            <dt>Einordnung</dt><dd>${esc(e.catName)}, ${e.row > 7 ? `${e.period}. Periode` : `Gruppe ${e.group}, ${e.period}. Periode`}</dd>
            ${cfg ? `<dt>Elektronenkonfiguration</dt><dd>${esc(cfg)}</dd>` : ""}
            ${e.en ? `<dt>Elektronegativität</dt><dd>${esc(e.en)} (Pauling)</dd>` : ""}
            ${e.ox ? `<dt>Oxidationsstufen</dt><dd>${esc(e.ox)}</dd>` : ""}
          </dl>
          ${e.note ? `<p>${esc(e.note)}</p>` : ""}
        </div></div>`;
      history.replaceState(null, "", `#/pse/${e.symbol}`);
    };
    grid.addEventListener("click", (ev) => {
      const b = ev.target.closest(".el");
      if (!b) return;
      const e = P.byZ(Number(b.dataset.z));
      if (quiz) return answerQuiz(e, b);
      showDetail(e);
      if (window.innerWidth < 900) detail.scrollIntoView({ behavior: "smooth", block: "nearest" });
    });
    app.querySelectorAll("[data-mode]").forEach((b) => b.addEventListener("click", () => {
      mode = b.dataset.mode;
      app.querySelectorAll("[data-mode]").forEach((x) => x.classList.toggle("on", x === b));
      paint();
    }));
    app.querySelectorAll(".lg").forEach((l) => l.addEventListener("click", () => { filter = filter === l.dataset.cat ? null : l.dataset.cat; paint(); }));

    // Quiz: 10 Elemente im Raster finden
    const qbox = document.getElementById("pse-quizbox");
    const pool = P.ELEMENTS.filter((e) => e.important || e.z <= 36);
    const nextQuiz = () => {
      if (quiz.i >= 10) {
        const perfect = quiz.right === 10;
        if (perfect && window.Store) Store.flag("psePerfect");
        qbox.innerHTML = `<div class="feedback ${quiz.right >= 7 ? "good" : "bad"}"><strong>${quiz.right} von 10 gefunden.</strong><span>${perfect ? "Perfekt!" : "Noch eine Runde?"} <button class="linkish" id="pse-again">Neue Runde</button> · <button class="linkish" id="pse-stop">Quiz beenden</button></span></div>`;
        document.getElementById("pse-again").addEventListener("click", startQuiz);
        document.getElementById("pse-stop").addEventListener("click", stopQuiz);
        quiz.over = true;
        if (perfect) A().confetti();
        return;
      }
      quiz.target = quiz.list[quiz.i];
      qbox.innerHTML = `<div class="quizline"><span>Frage ${quiz.i + 1}/10 · ${quiz.right} richtig</span><b>Wo steht ${esc(quiz.target.name)}?</b><button class="linkish" id="pse-stop">beenden</button></div>`;
      document.getElementById("pse-stop").addEventListener("click", stopQuiz);
    };
    const startQuiz = () => {
      quiz = { list: A().shuffle(pool).slice(0, 10), i: 0, right: 0 };
      grid.classList.add("quiz");
      grid.querySelectorAll(".el").forEach((b) => b.classList.remove("ok", "no", "sel"));
      detail.innerHTML = "";
      nextQuiz();
      qbox.scrollIntoView({ behavior: "smooth", block: "nearest" });
    };
    const stopQuiz = () => {
      quiz = null;
      grid.classList.remove("quiz");
      grid.querySelectorAll(".el").forEach((b) => b.classList.remove("ok", "no"));
      qbox.innerHTML = "";
    };
    const answerQuiz = (e, b) => {
      if (quiz.over || quiz.lock) return;
      const ok = e.z === quiz.target.z;
      if (ok) quiz.right++;
      b.classList.add(ok ? "ok" : "no");
      const t = grid.querySelector(`[data-z="${quiz.target.z}"]`);
      if (!ok && t) t.classList.add("ok");
      quiz.lock = true;
      qbox.querySelector("b").textContent = ok ? `Richtig: ${quiz.target.name} (${quiz.target.symbol})` : `Das war ${e.name}. ${quiz.target.name} (${quiz.target.symbol}) ist grün markiert.`;
      setTimeout(() => {
        if (!qbox.isConnected || !quiz) return;
        grid.querySelectorAll(".el.ok, .el.no").forEach((x) => x.classList.remove("ok", "no"));
        quiz.lock = false; quiz.i++; nextQuiz();
      }, ok ? 700 : 1600);
    };
    document.getElementById("pse-quiz").addEventListener("click", startQuiz);
    paint();
    const pre = symbol && P.bySymbol(symbol);
    if (pre) showDetail(pre);
    else detail.innerHTML = `<p class="muted center">Tipp: Element anklicken für Details. Elemente mit Punkt sind fürs Pharmaziestudium besonders wichtig.</p>`;
  }

  // ---------- Suche ----------
  let index = null;
  const norm = (s) => String(s).normalize("NFKD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/ß/g, "ss");

  async function buildIndex() {
    if (index) return index;
    const topics = await A().getTopics();
    const loaded = await Promise.all(topics.map((t) => A().getTopic(t.id).catch(() => null)));
    const data = await getFormulas().catch(() => ({}));
    const list = [];
    const add = (o) => { o.n = norm(`${o.title} ${o.text || ""}`); list.push(o); };
    topics.forEach((t, i) => {
      const topic = loaded[i];
      if (!topic) return;
      const tl = `${t.icon || ""} ${t.short || t.title}`;
      add({ kind: "Thema", title: t.title, text: t.description || "", href: `#/t/${t.id}`, topic: tl });
      (topic.animations || []).forEach((a) => add({ kind: "Animation", title: a.title, text: a.description || "", href: `#/t/${t.id}/anim/${a.id}`, topic: tl }));
      (topic.items || []).forEach((it) => add({
        kind: "Begriff", title: it.name,
        text: Object.keys(topic.fields || {}).filter((f) => f !== "name" && typeof it[f] !== "object").map((f) => it[f]).concat(it.note || []).join(" · "),
        href: `#/t/${t.id}/overview`, topic: tl
      }));
      (topic.questions || []).forEach((q, k) => add({ kind: "Frage", title: q.prompt, text: `Antwort: ${q.answer}. ${q.explanation || ""}`, key: `st|${t.id}|${k}`, topic: tl }));
      (topic.tasks || []).forEach((spec) => {
        add({ kind: "Aufgabe", title: spec.label, text: "Interaktive Aufgabe im Quiz", href: `#/t/${t.id}`, topic: tl });
        (spec.statements || []).forEach((s) => add({ kind: "Aussage", title: s.s, text: `${s.a ? "Richtig" : "Falsch"}. ${s.why || ""}`, href: `#/t/${t.id}`, topic: tl }));
        (spec.sets || []).forEach((set) => {
          if (set.text) add({ kind: "Lückentext", title: set.text.replace(/\[\[(.+?)\]\]/g, "$1"), text: "", href: `#/t/${t.id}`, topic: tl });
          else if (set.steps) add({ kind: "Reihenfolge", title: set.prompt || spec.label, text: set.steps.join(" → "), href: `#/t/${t.id}`, topic: tl });
          else if (set.pairs) add({ kind: "Zuordnung", title: set.prompt || spec.label, text: set.pairs.map((p) => `${p[0]}: ${p[1]}`).join(" · "), href: `#/t/${t.id}`, topic: tl });
        });
      });
      (data[t.id] || []).forEach((s) => (s.items || []).forEach((f) => add({ kind: "Formel", title: f.name, text: `${f.formula} ${f.note || ""}`, href: `#/formeln/${t.id}`, topic: tl })));
    });
    window.Periodic.ELEMENTS.forEach((e) => add({ kind: "Element", title: `${e.name} (${e.symbol})`, text: e.note || e.catName, href: `#/pse/${e.symbol}`, topic: "🧱 PSE", exact: norm(e.symbol) }));
    index = list;
    return list;
  }

  function highlight(text, terms, max = 180) {
    const t = String(text);
    const nt = norm(t);
    let at = -1;
    for (const w of terms) { const i = nt.indexOf(w); if (i >= 0 && (at < 0 || i < at)) at = i; }
    let start = 0;
    if (t.length > max && at > 60) start = at - 50;
    let cut = t.slice(start, start + max);
    const pre = start > 0 ? "…" : "", post = start + max < t.length ? "…" : "";
    let html = esc(cut);
    // Markieren (auf normalisiertem Text, Positionen passen bei NFKD meist; sonst ohne Markierung)
    for (const w of terms) {
      if (w.length < 2) continue;
      const re = new RegExp(w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
      html = html.replace(re, (m) => `<mark>${m}</mark>`);
    }
    return pre + html + post;
  }

  async function search(initial) {
    const app = A().el;
    A().setTopicColor(null);
    app.innerHTML = `
      <div class="search-head">
        <input type="search" id="q" class="search-input" placeholder="Suche in Fragen, Begriffen, Formeln, Animationen, Elementen …" value="${esc(initial)}" autocomplete="off" aria-label="Suchbegriff">
      </div>
      <div id="results" class="results"><p class="muted">Lädt …</p></div>`;
    const input = document.getElementById("q");
    const out = document.getElementById("results");
    const list = await buildIndex();
    const run = () => {
      const raw = input.value.trim();
      history.replaceState(null, "", raw ? `#/suche/${encodeURIComponent(raw)}` : "#/suche");
      const terms = norm(raw).split(/\s+/).filter(Boolean);
      if (!terms.length) {
        out.innerHTML = `<p class="muted">Tippe einen Begriff, z. B. <button class="linkish" data-s="Nernst">Nernst</button>, <button class="linkish" data-s="Glutamin">Glutamin</button>, <button class="linkish" data-s="PCR">PCR</button> oder <button class="linkish" data-s="Königswasser">Königswasser</button>. Tipp: Die Taste <kbd>/</kbd> öffnet die Suche von überall.</p>`;
        out.querySelectorAll("[data-s]").forEach((b) => b.addEventListener("click", () => { input.value = b.dataset.s; run(); }));
        return;
      }
      const hits = list.filter((o) => terms.every((w) => o.n.includes(w)))
        .map((o) => ({ o, score: (o.exact && o.exact === terms.join(" ") ? 100 : 0) + (norm(o.title).includes(terms[0]) ? 10 : 0) + (o.kind === "Animation" || o.kind === "Thema" ? 3 : 0) }))
        .sort((a, b) => b.score - a.score).slice(0, 80);
      if (!hits.length) { out.innerHTML = `<p class="muted">Nichts gefunden für „${esc(raw)}“.</p>`; return; }
      out.innerHTML = `<p class="muted small">${hits.length === 80 ? "Mehr als 80" : hits.length} Treffer</p>` + hits.map(({ o }, i) => `
        <${o.key ? "button type=\"button\"" : `a href="${esc(o.href)}"`} class="hit" data-i="${i}" ${o.key ? `data-key="${esc(o.key)}"` : ""}>
          <span class="hit-kind k-${norm(o.kind)}">${esc(o.kind)}</span>
          <span class="hit-body"><b>${highlight(o.title, terms, 160)}</b>${o.text ? `<small>${highlight(o.text, terms)}</small>` : ""}</span>
          <span class="hit-topic">${esc(o.topic || "")}${o.key ? " · üben ▶" : ""}</span>
        </${o.key ? "button" : "a"}>`).join("");
      out.querySelectorAll("[data-key]").forEach((b) => b.addEventListener("click", async () => {
        const q = await A().questionByKey(b.dataset.key);
        if (q) A().startSession({ id: "search", title: "Suche" }, [q], { mode: "mixed", back: location.hash, backLabel: "Suche" });
      }));
    };
    let timer = null;
    input.addEventListener("input", () => { clearTimeout(timer); timer = setTimeout(run, 120); });
    input.focus();
    input.setSelectionRange(input.value.length, input.value.length);
    run();
  }

  // ---------- Fortschritt & Abzeichen ----------
  async function stats() {
    const S = window.Store;
    const app = A().el;
    A().setTopicColor(null);
    const topics = await A().getTopics();
    S.setTopicCount(topics.length);
    S.checkBadges();
    const loaded = await Promise.all(topics.map((t) => A().getTopic(t.id).catch(() => null)));
    const st = S.stats(), have = S.earned(), days = S.days(), g = S.goal(), t = S.today();
    const quote = st.answers ? Math.round(((st.correct || 0) / st.answers) * 100) : 0;

    // Kalender: die letzten 18 Wochen, Spalten = Wochen (Mo–So)
    const cal = [];
    const end = new Date(); end.setHours(0, 0, 0, 0);
    const startD = new Date(end); startD.setDate(startD.getDate() - (17 * 7) - ((end.getDay() + 6) % 7));
    for (let d = new Date(startD); d <= end; d.setDate(d.getDate() + 1)) {
      const k = S.dayKey(d), n = days[k] || 0;
      const lvl = !n ? 0 : n >= g ? 3 : n >= g / 2 ? 2 : 1;
      cal.push(`<i class="l${lvl}" title="${d.toLocaleDateString("de-DE")}: ${n} Antworten"></i>`);
    }

    const topicHtml = topics.map((tp, i) => {
      const topic = loaded[i];
      if (!topic) return "";
      const prog = S.progress(tp.id);
      const subs = A().allTypeIds(topic).filter((s) => prog[s]);
      const best = A().readBest(tp.id);
      const ms = subs.map((s) => S.mastery(prog[s]));
      const avg = ms.length ? Math.round(ms.reduce((a, b) => a + b, 0) / ms.length) : null;
      return `<details class="card prog-topic" style="--c:${esc(tp.color || "var(--accent)")}">
        <summary><span class="pt-icon">${esc(tp.icon || "")}</span><span class="pt-title">${esc(tp.title)}<small>${subs.length ? `${subs.length} von ${A().allTypeIds(topic).length} Fragetypen geübt` : "noch nicht geübt"}${best ? ` · Bestwert ${best.pct} %` : ""}</small></span>
          <span class="pt-val">${avg == null ? "–" : `${avg} %`}</span></summary>
        ${subs.length ? `<div class="sub-bars">${subs.sort((a, b) => S.mastery(prog[a]) - S.mastery(prog[b])).map((s) => {
          const m = S.mastery(prog[s]);
          return `<div class="sb"><span>${esc(A().subLabel(topic, s))}</span><div class="bar ${m >= 80 ? "good" : m >= 50 ? "mid" : "low"}"><i style="width:${m}%"></i></div><b>${m} %</b><small>${prog[s].r} ✓ ${prog[s].w} ✗</small></div>`;
        }).join("")}</div>` : `<p class="muted small">Noch keine Antworten in diesem Thema.</p>`}
        <div class="actions"><a class="btn secondary" href="#/t/${esc(tp.id)}">Zum Thema</a></div>
      </details>`;
    }).join("");

    app.innerHTML = `
      <a class="back" href="#/">← Startseite</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">📈</span><h1>Fortschritt</h1></div>
      <div class="stat-grid stagger">
        <div class="stat">${ringSvg(t, g, 54)}<span><b>${t} / ${g}</b><small>heute</small></span></div>
        <div class="stat"><span class="stat-icon">🔥</span><span><b>${S.streak()}</b><small>Tage in Folge</small></span></div>
        <div class="stat"><span class="stat-icon">✍️</span><span><b>${(st.answers || 0).toLocaleString("de-DE")}</b><small>Antworten, ${quote} % richtig</small></span></div>
        <div class="stat"><span class="stat-icon">📦</span><span><b>${st.graduated || 0}</b><small>im Wiederholungsplan gelernt</small></span></div>
      </div>
      <div class="goal-set"><span>Tagesziel:</span>${[10, 20, 30, 50, 100].map((n) => `<button type="button" class="chip-btn${n === g ? " on" : ""}" data-goal="${n}">${n}</button>`).join("")}<span class="muted small">Antworten pro Tag</span></div>
      <h2>Lerntage</h2>
      <div class="cal-wrap"><div class="cal">${cal.join("")}</div>
        <div class="cal-legend muted small">weniger <i class="l0"></i><i class="l1"></i><i class="l2"></i><i class="l3"></i> Tagesziel</div></div>
      <h2>Abzeichen <span class="muted small">(${Object.keys(have).length} von ${S.BADGES.length})</span></h2>
      <div class="badges">${S.BADGES.map((b) => `<div class="badge${have[b.id] ? " got" : ""}" title="${esc(b.desc)}${have[b.id] ? ` · seit ${new Date(have[b.id]).toLocaleDateString("de-DE")}` : ""}">
        <span class="b-icon">${have[b.id] ? b.icon : "🔒"}</span><b>${esc(b.title)}</b><small>${esc(b.desc)}</small></div>`).join("")}</div>
      <h2>Themen und Schwächen</h2>
      <p class="muted small">Prozent = Anteil richtig bei den letzten 10 Antworten pro Fragetyp. Schwächste zuerst.</p>
      <div class="prog-list">${topicHtml}</div>
      <h2>Sichern und übertragen</h2>
      <p class="muted">Dein Fortschritt liegt nur in diesem Browser. Mit einer Sicherungsdatei kannst du ihn auf ein anderes Gerät mitnehmen (dort „Importieren“).</p>
      <div class="actions">
        <button class="btn secondary" id="exp">⬇️ Exportieren</button>
        <label class="btn secondary" for="imp">⬆️ Importieren</label><input type="file" id="imp" accept="application/json,.json" hidden>
        <button class="btn secondary danger" id="reset">Alles zurücksetzen</button>
      </div>
      <div id="io-msg"></div>
    `;
    app.querySelectorAll("[data-goal]").forEach((b) => b.addEventListener("click", () => { S.setGoal(Number(b.dataset.goal)); refreshHeader(); stats(); }));
    const msg = (ok, text) => { document.getElementById("io-msg").innerHTML = `<div class="feedback ${ok ? "good" : "bad"}"><strong>${esc(text)}</strong></div>`; };
    document.getElementById("exp").addEventListener("click", () => {
      const blob = new Blob([JSON.stringify(S.exportData(), null, 1)], { type: "application/json" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `pharma-uebungen-${S.dayKey()}.json`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      msg(true, "Sicherungsdatei heruntergeladen.");
    });
    document.getElementById("imp").addEventListener("change", async (e) => {
      const f = e.target.files[0];
      if (!f) return;
      try {
        const n = S.importData(JSON.parse(await f.text()));
        refreshHeader();
        await stats();
        msg(true, `${n} Einträge importiert.`);
      } catch (err) { msg(false, err.message || "Datei konnte nicht gelesen werden."); }
    });
    const reset = document.getElementById("reset");
    reset.addEventListener("click", () => {
      if (reset.dataset.armed) { S.resetAll(); refreshHeader(); stats().then(() => msg(true, "Alles zurückgesetzt.")); return; }
      reset.dataset.armed = "1";
      reset.textContent = "Wirklich alles löschen? Nochmal klicken";
      setTimeout(() => { if (reset.isConnected) { delete reset.dataset.armed; reset.textContent = "Alles zurücksetzen"; } }, 4000);
    });
  }

  window.Extras = { leave, refreshHeader, todayStrip, toolGrid, tools, review, cards, formulas, pse, search, stats, toast };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", initHeader);
  else initHeader();
})();
