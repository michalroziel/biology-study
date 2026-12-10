/* Lernstand im Browser (localStorage), ganz ohne Server:
 *   Fortschritt pro Thema und Unterthema, Fehlerkiste (Leitner-System),
 *   Tagesziel und Lerntage, Abzeichen, Design (hell/dunkel),
 *   Export/Import als Datei.
 * Alle Schlüssel beginnen mit "ps-" bzw. (ältere) "quiz-". */
(function () {
  "use strict";

  const K = {
    progress: "ps-progress", // { topicId: { subId: { r, w, last: "1011…" } } }
    box: "ps-box",           // { key: { box, due, prompt, topic, sub, added, wrong } }
    days: "ps-days",         // { "2026-12-07": Anzahl Antworten }
    goal: "ps-goal",         // Tagesziel (Antworten pro Tag)
    badges: "ps-badges",     // { badgeId: Zeitpunkt }
    stats: "ps-stats",       // Zähler für die Abzeichen
    exams: "ps-exams",       // [{ at, pct, grade, n, topics, seconds }]
    theme: "ps-theme",       // "dark" | "light" (fehlt = wie das System)
    seen: "ps-seen",         // { key: 1 } schon einmal beantwortete Fragen
    noCalc: "ps-nocalc",     // true = Aufgaben mit Papier/Taschenrechner auslassen
    srs: "ps-srs"            // { newPerDay, exam: { area: "JJJJ-MM-TT" }, newDone: { Tag: Anzahl } }
  };

  function read(key, fallback) {
    try { const v = JSON.parse(localStorage.getItem(key)); return v == null ? fallback : v; } catch { return fallback; }
  }
  function write(key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch { /* Speicher voll oder gesperrt */ }
  }

  const DAY = 86400000;
  function dayKey(d = new Date()) {
    const x = new Date(d);
    return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
  }
  function startOfToday() { const d = new Date(); d.setHours(0, 0, 0, 0); return d.getTime(); }

  // ---------- Leitner-Fächer ----------
  // Fach 1 = sofort wieder fällig. Richtig → ein Fach weiter, falsch → zurück in Fach 1.
  // Richtig in Fach 5 → gelernt, die Frage verlässt die Kiste.
  const INTERVAL_DAYS = [0, 0, 1, 3, 7, 14];
  const LAST_BOX = 5;

  // ---------- Wiederholungsplan (Spaced Repetition) ----------
  // Neue Fragen aus „Wiederholen heute“ (q.srsNew) kommen auch bei richtiger
  // Antwort in die Kiste (Fach 2, morgen wieder). „Unsicher“ hält eine Frage
  // im Fach und holt sie morgen zurück. Mit Klausurtermin wird kein Termin
  // hinter den Vortag der Klausur gelegt.
  function srs() {
    const c = read(K.srs, {});
    return { newPerDay: c.newPerDay == null ? 10 : c.newPerDay, exam: c.exam || {}, newDone: c.newDone || {} };
  }
  function saveSrs(c) {
    const keep = {}; // nur die letzten Tage aufheben
    Object.keys(c.newDone).sort().slice(-14).forEach((d) => { keep[d] = c.newDone[d]; });
    c.newDone = keep;
    write(K.srs, c);
  }
  function setNewPerDay(n) { const c = srs(); c.newPerDay = Math.max(0, Math.min(50, Number(n) || 0)); saveSrs(c); }
  function newDoneToday() { return srs().newDone[dayKey()] || 0; }
  function examDate(area) { return srs().exam[area] || ""; }
  function setExamDate(area, d) {
    const c = srs();
    if (d) c.exam[area] = d; else delete c.exam[area];
    saveSrs(c);
    if (!d) return;
    const box = read(K.box, {}); // schon geplante Fragen vorziehen
    for (const e of Object.values(box)) if (topicAreas[e.topic] === area) e.due = capDue(e.due, e.topic);
    write(K.box, box);
  }
  // Heute ein paar neue Fragen zusätzlich erlauben (ändert das Tagesmaß nicht)
  function grantNew(n) {
    const c = srs();
    const t = dayKey();
    c.newDone[t] = (c.newDone[t] || 0) - n;
    saveSrs(c);
  }
  function daysUntil(d) {
    if (!d) return null;
    const t = new Date(`${d}T00:00:00`).getTime();
    return isNaN(t) ? null : Math.round((t - startOfToday()) / DAY);
  }
  let topicAreas = {};
  function setTopicAreas(map) { topicAreas = map || {}; }
  function capDue(due, topic) {
    const d = daysUntil(examDate(topicAreas[topic]));
    if (d == null || d < 2) return due;
    return Math.min(due, startOfToday() + (d - 1) * DAY); // spätestens am Vortag der Klausur
  }
  function seen() { return read(K.seen, {}); }
  function noCalc() { return read(K.noCalc, false) === true; }
  function setNoCalc(v) { write(K.noCalc, !!v); }
  let lastChange = null; // für „unsicher“: Zustand vor der letzten Antwort

  // ---------- Fortschritt ----------
  function record(q, ok) {
    if (!q) return;
    const now = Date.now();
    // Tageszähler und allgemeine Zähler
    const days = read(K.days, {});
    const today = dayKey();
    days[today] = (days[today] || 0) + 1;
    write(K.days, days);

    const st = stats();
    st.answers = (st.answers || 0) + 1;
    if (ok) st.correct = (st.correct || 0) + 1;
    const h = new Date().getHours();
    if (h >= 23 || h < 4) st.night = true;
    if (h >= 4 && h < 7) st.early = true;
    if (q.topicId) st.topics = [...new Set([...(st.topics || []), q.topicId])];

    if (q.topicId && q.sub) {
      const prog = read(K.progress, {});
      const t = prog[q.topicId] || (prog[q.topicId] = {});
      const s = t[q.sub] || (t[q.sub] = { r: 0, w: 0, last: "" });
      if (ok) s.r++; else s.w++;
      s.last = (s.last + (ok ? "1" : "0")).slice(-10);
      write(K.progress, prog);
    }

    if (q.key) {
      const sn = seen();
      if (!sn[q.key]) { sn[q.key] = 1; write(K.seen, sn); }
      if (q.srsNew) {
        const c = srs();
        c.newDone[today] = (c.newDone[today] || 0) + 1;
        saveSrs(c);
      }
      const box = read(K.box, {});
      const e = box[q.key];
      lastChange = { key: q.key, prev: e ? { ...e } : null, graduated: false };
      if (!ok) {
        box[q.key] = {
          box: 1, due: now, prompt: String(q.prompt || "").slice(0, 220),
          topic: q.topicId || "", sub: q.sub || "", added: e ? e.added : now, wrong: (e ? e.wrong : 0) + 1
        };
      } else if (e) {
        if (e.box >= LAST_BOX) {
          delete box[q.key];
          st.graduated = (st.graduated || 0) + 1;
          lastChange.graduated = true;
        } else {
          e.box += 1;
          e.due = capDue(startOfToday() + INTERVAL_DAYS[e.box] * DAY, e.topic);
        }
      } else if (q.srsNew) {
        box[q.key] = {
          box: 2, due: capDue(startOfToday() + INTERVAL_DAYS[2] * DAY, q.topicId || ""), prompt: String(q.prompt || "").slice(0, 220),
          topic: q.topicId || "", sub: q.sub || "", added: now, wrong: 0
        };
      }
      write(K.box, box);
    }
    write(K.stats, st);
    checkBadges();
  }

  // Richtig, aber geraten: nicht aufrücken, morgen noch einmal fragen.
  function unsure(q) {
    if (!q || !q.key || !lastChange || lastChange.key !== q.key) return false;
    const box = read(K.box, {});
    const p = lastChange.prev;
    const base = p || { box: 1, prompt: String(q.prompt || "").slice(0, 220), topic: q.topicId || "", sub: q.sub || "", added: Date.now(), wrong: 0 };
    box[q.key] = { ...base, box: Math.max(1, base.box), due: startOfToday() + DAY, unsure: (base.unsure || 0) + 1 };
    write(K.box, box);
    if (lastChange.graduated) {
      const st = stats();
      st.graduated = Math.max(0, (st.graduated || 0) - 1);
      write(K.stats, st);
    }
    lastChange = null;
    return true;
  }

  function stats() { return read(K.stats, {}); }
  function bump(name, by = 1) {
    const st = stats();
    st[name] = (st[name] || 0) + by;
    write(K.stats, st);
    checkBadges();
  }
  function flag(name, value = true) {
    const st = stats();
    st[name] = value;
    write(K.stats, st);
    checkBadges();
  }
  function addToSet(name, value) {
    const st = stats();
    st[name] = [...new Set([...(st[name] || []), value])];
    write(K.stats, st);
    checkBadges();
  }

  function roundDone(pct, n) {
    if (pct === 100 && n >= 10) flag("perfect");
    bump("rounds");
  }

  // Beispiel-Schema: Bestehensgrenze 60 %, darüber in Vierteln bis 100 %
  function grade(pct) {
    if (pct >= 90) return { note: 1, word: "sehr gut" };
    if (pct >= 80) return { note: 2, word: "gut" };
    if (pct >= 70) return { note: 3, word: "befriedigend" };
    if (pct >= 60) return { note: 4, word: "ausreichend" };
    return { note: 5, word: "nicht bestanden" };
  }
  function examDone(entry) {
    const list = read(K.exams, []);
    list.unshift(entry);
    write(K.exams, list.slice(0, 30));
    const st = stats();
    st.exams = (st.exams || 0) + 1;
    if (entry.pct >= 60) st.examPassed = true;
    if (entry.pct >= 90 && entry.n >= 20) st.examTop = true;
    write(K.stats, st);
    checkBadges();
  }
  function exams() { return read(K.exams, []); }

  function progress(topicId) { return (read(K.progress, {})[topicId]) || {}; }
  // Anteil richtig der letzten (bis zu) 10 Antworten
  function mastery(entry) {
    if (!entry || !entry.last) return null;
    const l = entry.last;
    return Math.round((l.split("").filter((c) => c === "1").length / l.length) * 100);
  }

  // ---------- Fehlerkiste ----------
  function boxEntries() {
    const box = read(K.box, {});
    return Object.entries(box).map(([key, e]) => ({ key, ...e }));
  }
  function boxDue() { const now = Date.now(); return boxEntries().filter((e) => e.due <= now); }
  function boxRemove(key) {
    const box = read(K.box, {});
    delete box[key];
    write(K.box, box);
  }
  function boxClear() { write(K.box, {}); }

  // ---------- Tagesziel und Lerntage ----------
  function goal() { return read(K.goal, 20); }
  function setGoal(n) { write(K.goal, n); checkBadges(); }
  function days() { return read(K.days, {}); }
  function today() { return days()[dayKey()] || 0; }
  function streak() {
    const d = days();
    let n = 0;
    const cur = new Date();
    if (!d[dayKey(cur)]) cur.setDate(cur.getDate() - 1); // heute noch nicht geübt: Serie bis gestern zählt
    while (d[dayKey(cur)]) { n++; cur.setDate(cur.getDate() - 1); }
    return n;
  }
  function goalDays() {
    const g = goal();
    return Object.values(days()).filter((v) => v >= g).length;
  }

  // ---------- Abzeichen ----------
  const BADGES = [
    { id: "first", icon: "🌱", title: "Erste Schritte", desc: "Die erste Frage beantwortet", test: (s) => s.answers >= 1 },
    { id: "a100", icon: "💯", title: "Hundert", desc: "100 Antworten gegeben", test: (s) => s.answers >= 100 },
    { id: "a500", icon: "📚", title: "Fleißig", desc: "500 Antworten gegeben", test: (s) => s.answers >= 500 },
    { id: "a1000", icon: "🏛️", title: "Tausendsassa", desc: "1.000 Antworten gegeben", test: (s) => s.answers >= 1000 },
    { id: "perfect", icon: "✨", title: "Fehlerfrei", desc: "Eine Runde mit mindestens 10 Fragen zu 100 %", test: (s) => s.perfect },
    { id: "goal1", icon: "🎯", title: "Ziel erreicht", desc: "Zum ersten Mal das Tagesziel geschafft", test: (s, x) => x.goalDays >= 1 },
    { id: "goal7", icon: "🏹", title: "Zielsicher", desc: "An 7 Tagen das Tagesziel geschafft", test: (s, x) => x.goalDays >= 7 },
    { id: "streak3", icon: "🔥", title: "Dranbleiber", desc: "3 Tage in Folge geübt", test: (s, x) => x.streak >= 3 },
    { id: "streak7", icon: "📅", title: "Eine Woche", desc: "7 Tage in Folge geübt", test: (s, x) => x.streak >= 7 },
    { id: "streak30", icon: "🏆", title: "Ein Monat", desc: "30 Tage in Folge geübt", test: (s, x) => x.streak >= 30 },
    { id: "all", icon: "🧭", title: "Allrounder", desc: "In jedem Thema mindestens eine Frage beantwortet", test: (s, x) => x.topicCount > 0 && (s.topics || []).length >= x.topicCount },
    { id: "box10", icon: "📦", title: "Aufgeräumt", desc: "10 Wiederholungsfragen endgültig gelernt (Fach 5 geschafft)", test: (s) => s.graduated >= 10 },
    { id: "exam", icon: "📝", title: "Bestanden", desc: "Eine Klausur-Simulation mit mindestens 60 % bestanden", test: (s) => s.examPassed },
    { id: "exam1", icon: "🎓", title: "Note 1", desc: "Klausur-Simulation (ab 20 Fragen) mit Note 1", test: (s) => s.examTop },
    { id: "cards", icon: "🃏", title: "Kartenprofi", desc: "100 Karteikarten durchgearbeitet", test: (s) => s.cards >= 100 },
    { id: "anim", icon: "🎬", title: "Zuschauer", desc: "10 verschiedene Animationen angesehen", test: (s) => (s.anims || []).length >= 10 },
    { id: "pse", icon: "🧱", title: "Elementar", desc: "Im Periodensystem-Quiz 10 von 10 gefunden", test: (s) => s.psePerfect },
    { id: "night", icon: "🦉", title: "Nachteule", desc: "Nach 23 Uhr geübt", test: (s) => s.night },
    { id: "early", icon: "🐦", title: "Frühaufsteher", desc: "Vor 7 Uhr morgens geübt", test: (s) => s.early }
  ];
  let topicCount = 0;
  let badgeListener = null;
  function earned() { return read(K.badges, {}); }
  function checkBadges() {
    const have = earned();
    const s = stats();
    const x = { streak: streak(), goalDays: goalDays(), topicCount };
    const fresh = [];
    for (const b of BADGES) {
      if (!have[b.id] && b.test(s, x)) { have[b.id] = Date.now(); fresh.push(b); }
    }
    if (fresh.length) {
      write(K.badges, have);
      if (badgeListener) fresh.forEach((b) => badgeListener(b));
    }
  }

  // ---------- Design ----------
  function theme() {
    const t = read(K.theme, null);
    if (t) return t;
    return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
  }
  function setTheme(t) {
    write(K.theme, t);
    document.documentElement.dataset.theme = t;
  }

  // ---------- Export / Import ----------
  function exportData() {
    const data = {};
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (/^(ps-|quiz-)/.test(k)) data[k] = localStorage.getItem(k);
    }
    return { app: "pharma-uebungen", version: 1, exported: new Date().toISOString(), data };
  }
  function importData(obj) {
    if (!obj || obj.app !== "pharma-uebungen" || typeof obj.data !== "object") throw new Error("Das ist keine Sicherungsdatei dieser Seite.");
    let n = 0;
    for (const [k, v] of Object.entries(obj.data)) {
      if (!/^(ps-|quiz-)/.test(k) || typeof v !== "string") continue;
      localStorage.setItem(k, v);
      n++;
    }
    return n;
  }
  function resetAll() {
    const keys = [];
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (/^(ps-|quiz-)/.test(k) && k !== K.theme) keys.push(k);
    }
    keys.forEach((k) => localStorage.removeItem(k));
  }

  window.Store = {
    record, unsure, roundDone, examDone, exams, grade, bump, flag, addToSet, stats,
    progress, mastery,
    boxEntries, boxDue, boxRemove, boxClear, INTERVAL_DAYS, LAST_BOX,
    goal, setGoal, days, today, streak, goalDays, dayKey,
    BADGES, earned, checkBadges,
    onBadge: (fn) => { badgeListener = fn; },
    setTopicCount: (n) => { topicCount = n; },
    theme, setTheme,
    srs, setNewPerDay, grantNew, newDoneToday, examDate, setExamDate, daysUntil, setTopicAreas, seen, noCalc, setNoCalc,
    exportData, importData, resetAll
  };
})();
