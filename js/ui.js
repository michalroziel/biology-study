/* Bedienung am Handy: untere Navigationsleiste (Start, Chemie, Wiederholen,
 * Biologie, Mehr) mit Zähler der fälligen Fragen und ein Menü „Mehr“.
 * Auf großen Bildschirmen per CSS ausgeblendet. */
(function () {
  "use strict";

  const bar = document.getElementById("tabbar");
  const sheet = document.getElementById("more-sheet");
  const moreBtn = document.getElementById("tab-more");
  if (!bar) return;

  const MORE = ["klausur", "fehlerkiste", "karten", "formeln", "pse", "suche", "fortschritt", "werkzeuge"];
  const CHEM_TOOLS = ["gleichungen", "nomenklatur"];

  async function areaOfTopic(id) {
    try { const t = (await window.App.getTopics()).find((x) => x.id === id); return t ? t.area || "bio" : ""; } catch { return ""; }
  }

  async function activeTab() {
    const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
    const p = parts[0] || "";
    if (!p) return "home";
    if (p === "bereich") return parts[1] === "bio" ? "bio" : "chemie";
    if (p === "t" && parts[1]) return (await areaOfTopic(parts[1])) === "chemie" ? "chemie" : "bio";
    if (p === "wiederholen") return "wiederholen";
    if (CHEM_TOOLS.includes(p)) return "chemie";
    if (MORE.includes(p)) return "more";
    return "";
  }

  async function mark() {
    const tab = await activeTab();
    bar.querySelectorAll("[data-tab]").forEach((el) => {
      const on = el.dataset.tab === tab;
      el.classList.toggle("on", on);
      if (el.tagName === "A") { if (on) el.setAttribute("aria-current", "page"); else el.removeAttribute("aria-current"); }
    });
  }

  // Fällige Fragen des nächsten Klausurfachs als Zähler am Reiter „Wiederholen“
  let busy = false;
  async function badge() {
    if (busy || !window.Store || !window.App) return;
    busy = true;
    try {
      const areas = window.App.areas ? window.App.areas() : [];
      const next = (areas.find((a) => a.next) || { id: "chemie" }).id;
      const ids = new Set((await window.App.getTopics()).filter((t) => (t.area || "bio") === next).map((t) => t.id));
      const n = Store.boxDue().filter((e) => ids.has(e.topic)).length;
      const b = document.getElementById("tab-due");
      if (b) { b.textContent = n > 99 ? "99+" : String(n); b.hidden = !n; }
    } catch { /* egal */ }
    busy = false;
  }

  function openSheet(open) {
    if (!sheet) return;
    if (open) {
      const set = document.getElementById("sheet-settings");
      if (set && window.App && App.calcToggle) {
        set.innerHTML = App.calcToggle();
        App.bindCalcToggle(set, () => { openSheet(false); window.dispatchEvent(new HashChangeEvent("hashchange")); });
      }
      sheet.hidden = false;
      requestAnimationFrame(() => sheet.classList.add("open"));
      const first = sheet.querySelector("a");
      if (first) first.focus({ preventScroll: true });
    } else {
      sheet.classList.remove("open");
      setTimeout(() => { if (!sheet.classList.contains("open")) sheet.hidden = true; }, 220);
    }
    moreBtn.setAttribute("aria-expanded", open ? "true" : "false");
  }

  moreBtn.addEventListener("click", () => openSheet(sheet.hidden || !sheet.classList.contains("open")));
  sheet.addEventListener("click", (e) => { if (e.target.closest("[data-close]") || e.target.closest("a")) openSheet(false); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && sheet && !sheet.hidden) openSheet(false); });

  window.addEventListener("hashchange", () => { openSheet(false); mark(); badge(); });
  // Die Kopfzeile aktualisiert den Zähler der Fehlerkiste nach jeder Antwort: dann auch hier
  const cnt = document.getElementById("box-count");
  if (cnt && window.MutationObserver) new MutationObserver(badge).observe(cnt, { childList: true, characterData: true, subtree: true, attributes: true });

  mark();
  badge();
})();
