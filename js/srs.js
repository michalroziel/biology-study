/* „Wiederholen heute“: Spaced Repetition für das Fach der nächsten Klausur.
 * Baut auf der Fehlerkiste (Leitner-Fächer in store.js) auf:
 *   fällige Fragen des Fachs + jeden Tag ein paar neue, noch nie gesehene Fragen.
 *   Falsch → Fach 1, unsicher → morgen wieder, richtig → nach 1, 3, 7, 14 Tagen.
 *   Mit Klausurtermin kommt jede Frage spätestens am Vortag noch einmal.
 * Nutzt window.App (app.js) und window.Store (store.js). */
(function () {
  "use strict";

  const A = () => window.App;
  const S = () => window.Store;
  const esc = (v) => A().esc(v);
  const DAY = 86400000;
  const MAX_DUE = 60;
  const NAMES = { chemie: "Chemie", bio: "Biologie" };
  const COLORS = { chemie: "#c2255c", bio: "#2b8a3e" };
  const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

  function startOfDay(t) { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); }

  async function areaTopics(area) {
    return (await A().getTopics()).filter((t) => (t.area || "bio") === area);
  }

  // Bausteine aller Fragen des Fachs, mit Schlüssel (ohne sie zu erzeugen)
  async function makersOf(topics) {
    const loaded = await Promise.all(topics.map((t) => A().getTopic(t.id).catch(() => null)));
    return topics.map((t, i) => {
      const tp = loaded[i];
      return { entry: t, makers: tp ? A().buildPool(tp, A().allTypeIds(tp)).filter((f) => f.key) : [] };
    });
  }

  async function summary(area) {
    const topics = await areaTopics(area);
    const ids = new Set(topics.map((t) => t.id));
    let all = S().boxEntries().filter((e) => ids.has(e.topic));
    if (A().noCalc && A().noCalc()) { // „Ohne Rechnen“: Rechenaufgaben bleiben im Plan, werden aber nicht abgefragt
      const paper = await Promise.all(all.map((e) => A().isPaperKey(e.key)));
      all = all.filter((e, i) => !paper[i]);
    }
    const now = Date.now();
    const due = all.filter((e) => e.due <= now);
    const cfg = S().srs();
    const newLeft = Math.max(0, cfg.newPerDay - S().newDoneToday());
    const exam = S().examDate(area);
    return { topics, all, due, newLeft, newPerDay: cfg.newPerDay, exam, daysLeft: S().daysUntil(exam) };
  }

  function countdownText(d) {
    if (d == null) return "";
    if (d < 0) return "Klausurtermin vorbei";
    if (d === 0) return "Klausur ist heute. Viel Erfolg!";
    if (d === 1) return "Klausur ist morgen";
    return `noch ${d} Tage bis zur Klausur`;
  }

  // Karte für Startseite und Fachseite
  async function banner(area) {
    if (!S() || !S().srs) return "";
    const s = await summary(area);
    if (!s.topics.length) return "";
    const n = s.due.length + s.newLeft;
    const tomorrow = s.all.filter((e) => e.due > Date.now() && e.due < startOfDay(Date.now()) + 2 * DAY).length;
    const parts = [];
    if (s.due.length) parts.push(`${s.due.length} fällig`);
    if (s.newLeft) parts.push(`${s.newLeft} neue Fragen`);
    if (!n) parts.push(`für heute erledigt ✓${tomorrow ? ` · morgen ${tomorrow}` : ""}`);
    if (s.daysLeft != null) parts.push(countdownText(s.daysLeft));
    return `<a class="srs-banner${n ? "" : " done"}" href="#/wiederholen/${esc(area)}" style="--c:${COLORS[area] || "var(--accent)"}">
      <span class="srs-icon" aria-hidden="true">🔁</span>
      <span class="srs-body"><b>Wiederholen heute · ${esc(NAMES[area] || area)}</b><small>${esc(parts.join(" · "))}</small></span>
      <span class="srs-go">${n ? `Los <span aria-hidden="true">→</span>` : "Plan ansehen"}</span>
    </a>`;
  }

  // Neue Fragen gleichmäßig über die Themen verteilt; zuerst nie gesehene
  function pickNew(groups, n) {
    if (n <= 0) return [];
    const seen = S().seen();
    const inBox = new Set(S().boxEntries().map((e) => e.key));
    const fresh = groups.map((g) => A().shuffle(g.makers.filter((f) => !seen[f.key] && !inBox.has(f.key))));
    const out = [];
    const take = (lists) => {
      let more = true;
      while (out.length < n && more) {
        more = false;
        for (const l of lists) if (l.length && out.length < n) { out.push(l.pop()); more = true; }
      }
    };
    take(fresh);
    if (out.length < n) take(groups.map((g) => A().shuffle(g.makers.filter((f) => !inBox.has(f.key) && !out.includes(f)))));
    return out;
  }

  async function start(area, { due = true, fresh = true } = {}) {
    const s = await summary(area);
    const msg = document.getElementById("srs-msg");
    const dueKeys = due ? s.due.sort((a, b) => a.due - b.due).slice(0, MAX_DUE).map((e) => e.key) : [];
    const dueQs = (await Promise.all(dueKeys.map((k) => A().questionByKey(k).catch(() => null))));
    dueKeys.forEach((k, i) => { if (!dueQs[i]) S().boxRemove(k); }); // Frage gibt es nicht mehr
    const groups = fresh ? await makersOf(s.topics) : [];
    const newQs = pickNew(groups, fresh ? s.newLeft : 0).map((f) => { try { return Object.assign(f(), { srsNew: true }); } catch { return null; } });
    const qs = A().shuffle([...dueQs, ...newQs].filter(Boolean));
    if (!qs.length) {
      if (msg) msg.innerHTML = `<div class="feedback good"><strong>Für heute ist nichts mehr offen.</strong><span>Du kannst die Zahl neuer Fragen pro Tag erhöhen oder ein Thema frei üben.</span></div>`;
      return;
    }
    A().startSession({ id: `srs-${area}`, title: "Wiederholen heute" }, qs, { mode: "daily", back: `#/wiederholen/${area}`, backLabel: "Wiederholen heute" });
  }

  async function view(area) {
    if (!NAMES[area]) area = "chemie";
    const app = A().el;
    A().setTopicColor({ color: COLORS[area] });
    const s = await summary(area);
    const groups = await makersOf(s.topics);
    const seen = S().seen();
    const now = Date.now();
    const today0 = startOfDay(now);
    // Vorschau: wie viele Fragen in den nächsten 7 Tagen fällig werden
    const days = Array.from({ length: 7 }, (_, i) => {
      const from = today0 + i * DAY, to = from + DAY;
      const n = i === 0 ? s.due.length + s.all.filter((e) => e.due > now && e.due < to).length : s.all.filter((e) => e.due >= from && e.due < to).length;
      return { label: i === 0 ? "heute" : i === 1 ? "morgen" : new Date(from).toLocaleDateString("de-DE", { weekday: "short" }), n };
    });
    const maxN = Math.max(1, ...days.map((d) => d.n));
    const perBox = [1, 2, 3, 4, 5].map((b) => s.all.filter((e) => e.box === b).length);
    const totalQ = groups.reduce((n, g) => n + g.makers.length, 0);
    const seenQ = groups.reduce((n, g) => n + g.makers.filter((f) => seen[f.key]).length, 0);
    const todayStr = S().dayKey();
    const other = Object.keys(NAMES).find((a) => a !== area);

    app.innerHTML = `
      <a class="back" href="#/">← Startseite</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">🔁</span><h1>Wiederholen</h1></div>
      <div class="seg area-seg" role="group" aria-label="Fach">${Object.keys(NAMES).map((a) => `<a class="seg-a${a === area ? " on" : ""}" href="#/wiederholen/${a}">${esc(NAMES[a])}</a>`).join("")}</div>
      <p class="lead">Jeden Tag kurz: was fällig ist, plus ein paar neue Fragen. Falsch Beantwortetes kommt sofort wieder, Richtiges nach 1, 3, 7 und 14 Tagen. Nach einer richtigen, aber geratenen Antwort tippst du auf <b>🤔 War geraten</b>, dann kommt die Frage morgen noch einmal.</p>

      <div class="srs-stats stagger">
        <div class="stat${s.due.length ? " hot" : ""}"><span class="stat-icon">⏰</span><span><b>${s.due.length}</b><small>heute fällig</small></span></div>
        <div class="stat"><span class="stat-icon">✨</span><span><b>${s.newLeft}</b><small>neue Fragen übrig (${s.newPerDay}/Tag)</small></span></div>
        <div class="stat"><span class="stat-icon">📦</span><span><b>${s.all.length}</b><small>im Plan (Fach 1–5)</small></span></div>
        <div class="stat"><span class="stat-icon">🗓️</span><span><b>${s.daysLeft != null && s.daysLeft >= 0 ? (s.daysLeft === 0 ? "heute" : plural(s.daysLeft, "Tag", "Tage")) : "–"}</b><small>${s.exam ? `bis zur Klausur (${new Date(`${s.exam}T00:00:00`).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" })})` : "Klausurtermin unten eintragen"}</small></span></div>
      </div>

      <div class="actions srs-actions">
        <button class="btn" id="srs-go" ${s.due.length + s.newLeft ? "" : "disabled"}>Jetzt wiederholen (${s.due.length ? `${Math.min(s.due.length, MAX_DUE)} fällig` : ""}${s.due.length && s.newLeft ? " + " : ""}${s.newLeft ? `${s.newLeft} neu` : ""}${s.due.length + s.newLeft ? "" : "nichts offen"})</button>
        ${s.due.length && s.newLeft ? `<button class="btn secondary" id="srs-due">Nur Fällige</button>` : ""}
        <button class="btn secondary" id="srs-more" title="Nur heute fünf weitere neue Fragen">+5 neue für heute</button>
      </div>
      <div id="srs-msg"></div>

      <h2>Die nächsten 7 Tage</h2>
      <div class="srs-forecast" role="img" aria-label="Fällige Fragen pro Tag">${days.map((d) => `
        <div class="fc"><span class="fc-n">${d.n || ""}</span><span class="fc-bar"><i style="height:${Math.round((d.n / maxN) * 100)}%"></i></span><span class="fc-d">${esc(d.label)}</span></div>`).join("")}</div>
      <div class="leitner srs-boxes">${perBox.map((n, i) => `<div class="lb${n ? "" : " empty"}"><b>${n}</b><span>Fach ${i + 1}</span><small>${["sofort", "nach 1 Tag", "nach 3 Tagen", "nach 7 Tagen", "nach 14 Tagen"][i]}</small></div>`).join("")}</div>

      <h2>Einstellungen</h2>
      <div class="card srs-settings">
        <label class="srs-row"><span><b>Klausurtermin ${esc(NAMES[area])}</b><small>Davor wird nichts hinter den Vortag geplant.</small></span>
          <span class="srs-date"><input type="date" id="srs-exam" min="${todayStr}" value="${esc(s.exam)}">${s.exam ? `<button class="linkish" id="srs-exam-clear" type="button">entfernen</button>` : ""}</span></label>
        ${A().calcToggle ? A().calcToggle() : ""}
        <div class="srs-row"><span><b>Neue Fragen pro Tag</b><small>${seenQ} von ${totalQ} ${esc(NAMES[area])}-Aufgaben schon einmal gesehen</small></span>
          <span class="seg" role="group" aria-label="Neue Fragen pro Tag">${[0, 5, 10, 15, 20, 30].map((n) => `<button type="button" class="seg-a${n === s.newPerDay ? " on" : ""}" data-new="${n}">${n}</button>`).join("")}</span></div>
      </div>

      <h2>Nach Thema</h2>
      <div class="srs-topics">${groups.map((g) => {
        const t = g.entry;
        const inPlan = s.all.filter((e) => e.topic === t.id);
        const dueT = inPlan.filter((e) => e.due <= now).length;
        const seenT = g.makers.filter((f) => seen[f.key]).length;
        const p = g.makers.length ? Math.round((seenT / g.makers.length) * 100) : 0;
        return `<a class="srs-topic" href="#/t/${esc(t.id)}" style="--c:${esc(t.color || "var(--accent)")}">
          <span class="topic-icon" aria-hidden="true">${esc(t.icon || "📘")}</span>
          <span class="srs-t"><b>${esc(t.title)}</b><small>${dueT ? `<span class="hot">${dueT} fällig</span> · ` : ""}${inPlan.length} im Plan · ${seenT}/${g.makers.length} gesehen</small>
            <span class="bar"><i style="width:${p}%"></i></span></span></a>`;
      }).join("")}</div>
      <p class="muted small area-switch"><a href="#/fehlerkiste">📋 Alle Wiederholungsfragen ansehen (${S().boxEntries().length})</a></p>
    `;

    document.getElementById("srs-go").addEventListener("click", () => start(area));
    const dueBtn = document.getElementById("srs-due");
    if (dueBtn) dueBtn.addEventListener("click", () => start(area, { fresh: false }));
    document.getElementById("srs-more").addEventListener("click", () => {
      S().grantNew(5);
      view(area);
    });
    app.querySelectorAll("[data-new]").forEach((b) => b.addEventListener("click", () => { S().setNewPerDay(Number(b.dataset.new)); view(area); }));
    if (A().bindCalcToggle) A().bindCalcToggle(app, () => view(area));
    const ex = document.getElementById("srs-exam");
    ex.addEventListener("change", () => { S().setExamDate(area, ex.value); view(area); });
    const clr = document.getElementById("srs-exam-clear");
    if (clr) clr.addEventListener("click", () => { S().setExamDate(area, ""); view(area); });
  }

  window.SRS = { banner, view, summary };
})();
