/* Nomenklatur-Trainer (#/nomenklatur): Formel → Name und Name → Formel.
 * Salze werden aus Kationen und Anionen zusammengesetzt (Ladungsausgleich),
 * Säuren, Molekülverbindungen und Komplexe stehen als Listen hier,
 * Trivialnamen kommen aus data/inorganic-chemistry.json. */
(function () {
  "use strict";

  const P = (f) => window.Chem.pretty(f);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const pick = (l) => l[Math.floor(Math.random() * l.length)];
  const shuffle = (l) => { const a = l.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const gcd = (a, b) => (b ? gcd(b, a % b) : a);
  const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII"];

  // Kationen: Formel, Ladung, Name, mehrere Wertigkeiten?, erlaubte Anionen (null = alle)
  const CATIONS = [
    ["Li", 1, "Lithium"], ["Na", 1, "Natrium"], ["K", 1, "Kalium"],
    ["NH4", 1, "Ammonium", false, "F Cl Br I NO3 NO2 SO4 CO3 HCO3 PO4 HPO4 H2PO4 CH3COO S2O3 ClO4 CN"],
    ["Ag", 1, "Silber", false, "F Cl Br I O NO3 NO2 SO4 CO3 PO4 CN CH3COO CrO4"],
    ["Mg", 2, "Magnesium"], ["Ca", 2, "Calcium"], ["Ba", 2, "Barium"],
    ["Zn", 2, "Zink", false, "F Cl Br I O S OH NO3 SO4 CO3 PO4 CN CH3COO"],
    ["Al", 3, "Aluminium", false, "F Cl Br I O S OH NO3 SO4 PO4"],
    ["Fe", 2, "Eisen", true, "Cl Br I O S OH NO3 SO4 CO3 PO4"],
    ["Fe", 3, "Eisen", true, "F Cl Br O OH NO3 SO4 PO4"],
    ["Cu", 1, "Kupfer", true, "Cl Br I O S CN"],
    ["Cu", 2, "Kupfer", true, "F Cl Br O S OH NO3 SO4 CO3 CH3COO"],
    ["Pb", 2, "Blei", true, "F Cl Br I O S NO3 SO4 CO3 CrO4 CH3COO"],
    ["Sn", 2, "Zinn", true, "F Cl O S SO4"],
    ["Mn", 2, "Mangan", true, "Cl O S SO4 CO3 OH"],
    ["Cr", 3, "Chrom", true, "Cl O OH SO4 NO3"],
    ["Co", 2, "Cobalt", true, "Cl O S SO4 NO3 CO3 OH"],
    ["Hg", 2, "Quecksilber", true, "Cl Br I O S NO3 SO4"]
  ].map(([f, q, name, multi, allow]) => ({ f, q, name, multi: !!multi, allow: allow ? allow.split(" ") : null }));

  const ANIONS = [
    ["F", 1, "fluorid"], ["Cl", 1, "chlorid"], ["Br", 1, "bromid"], ["I", 1, "iodid"],
    ["O", 2, "oxid"], ["S", 2, "sulfid"], ["OH", 1, "hydroxid"], ["CN", 1, "cyanid"],
    ["NO3", 1, "nitrat"], ["NO2", 1, "nitrit"], ["SO4", 2, "sulfat"], ["SO3", 2, "sulfit"], ["S2O3", 2, "thiosulfat"],
    ["CO3", 2, "carbonat"], ["HCO3", 1, "hydrogencarbonat"], ["PO4", 3, "phosphat"], ["HPO4", 2, "hydrogenphosphat"], ["H2PO4", 1, "dihydrogenphosphat"],
    ["ClO", 1, "hypochlorit"], ["ClO3", 1, "chlorat"], ["ClO4", 1, "perchlorat"],
    ["MnO4", 1, "permanganat"], ["CrO4", 2, "chromat"], ["Cr2O7", 2, "dichromat"], ["CH3COO", 1, "acetat"]
  ].map(([f, q, name]) => ({ f, q, name, poly: !/^[A-Z][a-z]?$/.test(f) }));

  // Anionen ohne passende Kombination mit "allen" Kationen (z. B. für Alkali-, Erdalkalimetalle)
  const RARE_FOR_ALL = { Mg: ["S2O3", "MnO4", "Cr2O7", "CrO4", "S", "CN"], Ca: ["MnO4", "Cr2O7", "S2O3"], Ba: ["S2O3", "Cr2O7", "HPO4", "H2PO4"], Li: ["Cr2O7", "CrO4"] };

  // Verwechslungsgefahr für Mehrfachauswahl
  const CONFUSE = {
    sulfat: ["sulfit", "sulfid", "thiosulfat"], sulfit: ["sulfat", "sulfid"], sulfid: ["sulfit", "sulfat"],
    nitrat: ["nitrit", "nitrid"], nitrit: ["nitrat", "nitrid"], chlorid: ["chlorat", "chlorit", "perchlorat"],
    chlorat: ["chlorid", "perchlorat", "chlorit"], perchlorat: ["chlorat", "hypochlorit"], hypochlorit: ["chlorit", "chlorat"],
    phosphat: ["hydrogenphosphat", "phosphit", "phosphid"], hydrogenphosphat: ["dihydrogenphosphat", "phosphat"],
    dihydrogenphosphat: ["hydrogenphosphat", "phosphat"], carbonat: ["hydrogencarbonat", "carbid"], hydrogencarbonat: ["carbonat", "hydrogensulfat"],
    oxid: ["hydroxid", "peroxid"], hydroxid: ["oxid", "peroxid"], permanganat: ["manganat", "mangan(II)-oxid"], chromat: ["dichromat", "chromit"], dichromat: ["chromat", "dichromit"],
    cyanid: ["cyanat", "thiocyanat"], acetat: ["oxalat", "carbonat"], thiosulfat: ["sulfat", "disulfat"], fluorid: ["fluorat", "chlorid"], bromid: ["bromat", "bromit"], iodid: ["iodat", "periodat"]
  };

  function formulaOf(cat, an) {
    const l = (cat.q * an.q) / gcd(cat.q, an.q);
    const nc = l / cat.q, na = l / an.q;
    const part = (f, n, poly) => (n === 1 ? f : poly ? `(${f})${n}` : `${f}${n}`);
    if (an.f === "CH3COO" && nc === 1 && na === 1) return `CH3COO${cat.f}`; // CH₃COONa
    return part(cat.f, nc, cat.f === "NH4") + part(an.f, na, an.poly);
  }
  function catName(cat) { return cat.multi ? `${cat.name}(${ROMAN[cat.q]})-` : cat.name; }
  function saltName(cat, an) {
    const c = catName(cat);
    return c.endsWith("-") ? c + an.name : c + an.name;
  }

  function salts() {
    const out = [];
    for (const cat of CATIONS) {
      for (const an of ANIONS) {
        if (cat.allow ? !cat.allow.includes(an.f) : (RARE_FOR_ALL[cat.f] || []).includes(an.f)) continue;
        const f = formulaOf(cat, an);
        out.push({ f, name: saltName(cat, an), cat, an, why: saltWhy(cat, an) });
      }
    }
    return out;
  }
  function saltWhy(cat, an) {
    const l = (cat.q * an.q) / gcd(cat.q, an.q);
    const nc = l / cat.q, na = l / an.q;
    const c = P(`${cat.f}^${cat.q > 1 ? cat.q : ""}+`), a = P(`${an.f}^${an.q > 1 ? an.q : ""}-`);
    return `${c} und ${a}: ${nc} × (+${cat.q}) + ${na} × (−${an.q}) = 0${cat.multi ? `. ${cat.name} bildet mehrere Ionen, deshalb steht die Ladung als römische Zahl im Namen.` : ""}${an.poly && na > 1 ? ". Mehratomige Ionen kommen in Klammern." : ""}`;
  }

  const ACIDS = [
    ["HF", "Fluorwasserstoffsäure (Flusssäure)"], ["HCl", "Chlorwasserstoffsäure (Salzsäure)"], ["HBr", "Bromwasserstoffsäure"], ["HI", "Iodwasserstoffsäure"],
    ["H2S", "Schwefelwasserstoff"], ["HNO3", "Salpetersäure"], ["HNO2", "salpetrige Säure"], ["H2SO4", "Schwefelsäure"], ["H2SO3", "schweflige Säure"],
    ["H3PO4", "Phosphorsäure"], ["H2CO3", "Kohlensäure"], ["HClO4", "Perchlorsäure"], ["HClO3", "Chlorsäure"], ["HClO2", "chlorige Säure"],
    ["HClO", "hypochlorige Säure"], ["HCN", "Blausäure (Cyanwasserstoff)"], ["CH3COOH", "Essigsäure"], ["H3BO3", "Borsäure"], ["H2S2O3", "Thioschwefelsäure"]
  ].map(([f, name]) => ({ f, name, why: "Sauerstoffsäuren: -säure für die höhere, „-ige Säure“ für die niedrigere Oxidationsstufe (HNO₃ / HNO₂). Ihre Salze heißen -at bzw. -it." }));

  const MOLECULES = [
    ["CO", "Kohlenstoffmonoxid"], ["CO2", "Kohlenstoffdioxid"], ["N2O", "Distickstoffmonoxid"], ["NO", "Stickstoffmonoxid"], ["NO2", "Stickstoffdioxid"],
    ["N2O3", "Distickstofftrioxid"], ["N2O4", "Distickstofftetraoxid"], ["N2O5", "Distickstoffpentaoxid"], ["SO2", "Schwefeldioxid"], ["SO3", "Schwefeltrioxid"],
    ["P4O10", "Tetraphosphordecaoxid"], ["P4O6", "Tetraphosphorhexaoxid"], ["PCl3", "Phosphortrichlorid"], ["PCl5", "Phosphorpentachlorid"], ["SF6", "Schwefelhexafluorid"],
    ["CCl4", "Tetrachlormethan (Kohlenstofftetrachlorid)"], ["SiO2", "Siliciumdioxid"], ["Cl2O7", "Dichlorheptaoxid"], ["NH3", "Ammoniak"], ["H2O2", "Wasserstoffperoxid"],
    ["XeF4", "Xenontetrafluorid"], ["BF3", "Bortrifluorid"], ["CS2", "Kohlenstoffdisulfid"], ["SiCl4", "Siliciumtetrachlorid"], ["ClF3", "Chlortrifluorid"]
  ].map(([f, name]) => ({ f, name, why: "Molekülverbindungen aus Nichtmetallen: Anzahl mit griechischen Vorsilben (mono, di, tri, tetra, penta, hexa, hepta, deca). Das elektronegativere Element steht hinten mit -id." }));

  const COMPLEXES = [
    ["[Cu(NH3)4]^2+", "Tetraamminkupfer(II)-Ion"], ["[Ag(NH3)2]^+", "Diamminsilber(I)-Ion"], ["[Fe(CN)6]^4-", "Hexacyanidoferrat(II)-Ion"],
    ["[Fe(CN)6]^3-", "Hexacyanidoferrat(III)-Ion"], ["K4[Fe(CN)6]", "Kaliumhexacyanidoferrat(II)"], ["K3[Fe(CN)6]", "Kaliumhexacyanidoferrat(III)"],
    ["[Co(NH3)6]^3+", "Hexaamminkobalt(III)-Ion"], ["[Cu(H2O)6]^2+", "Hexaaquakupfer(II)-Ion"], ["[AuCl4]^-", "Tetrachloridoaurat(III)-Ion"],
    ["[Al(OH)4]^-", "Tetrahydroxidoaluminat-Ion"], ["[Zn(OH)4]^2-", "Tetrahydroxidozinkat-Ion"], ["Na[Al(OH)4]", "Natriumtetrahydroxidoaluminat"], ["[Ag(S2O3)2]^3-", "Bis(thiosulfato)argentat(I)-Ion"]
  ].map(([f, name]) => ({ f, name, why: "Komplexe: Liganden alphabetisch mit Zahlwort (ammin, aqua, chlorido, cyanido, hydroxido), dann das Zentralatom mit Oxidationszahl. Anionische Komplexe enden auf -at." }));

  const CATS = [
    { id: "salze", label: "Salze", get: () => salts() },
    { id: "saeuren", label: "Säuren", get: () => ACIDS },
    { id: "molekuele", label: "Molekülverbindungen", get: () => MOLECULES },
    { id: "komplexe", label: "Komplexe", get: () => COMPLEXES },
    { id: "trivial", label: "Trivialnamen", get: async () => {
      const t = await window.App.getTopic("inorganic-chemistry").catch(() => null);
      return ((t && t.items) || []).filter((i) => i.formula && i.name).map((i) => {
        // Zusätze wie „(wässrige Lösung)“ fürs Eintippen weglassen; Gemische nur zum Auswählen
        const clean = i.formula.replace(/\s*\([^()]*[a-zäöü%:][^()]*\)\s*/g, "").trim();
        const typeable = !/[a-zäöü]{3,}|\+/.test(clean);
        return { f: i.formula, ref: typeable ? asciiFormula(clean) : null, name: i.name, plain: true, why: i.note || "" };
      });
    } }
  ];

  // ---------- Vergleichen ----------
  const normName = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss")
    .replace(/\(([ivx]+)\)/g, "$1").replace(/[\s\-–()]/g, "").replace(/ion$/, "").replace(/kobalt/g, "cobalt").replace(/jod/g, "iod");
  const nameVariants = (name) => {
    const v = [name];
    const m = name.match(/^(.*?)\s*\((.*)\)$/); // "Kohlensäure (Salzsäure)" → beide Teile
    if (m) v.push(m[1], m[2]);
    return v.map(normName);
  };
  const SUBS = "₀₁₂₃₄₅₆₇₈₉", SUPS = "⁰¹²³⁴⁵⁶⁷⁸⁹";
  const asciiFormula = (s) => String(s).trim()
    .replace(/[₀-₉]/g, (c) => SUBS.indexOf(c)).replace(/[⁰-⁹]/g, (c) => "^" + SUPS.indexOf(c)).replace(/[⁺]/g, "+").replace(/[⁻−]/g, "-")
    .replace(/·/g, "*").replace(/\s+/g, "").replace(/\^(\^)+/g, "^").replace(/\^(\d)\^?([+-])/, "^$1$2");
  function formulaMatch(input, ref) {
    const a = asciiFormula(input), b = ref;
    if (a === b) return true;
    try {
      const pa = window.Chem.parse(a.includes("^") ? a : a.replace(/(\d?)([+-])$/, (m, d, s) => (b.includes("^") ? `^${d}${s}` : m)));
      const pb = window.Chem.parse(b);
      const ka = Object.entries(pa.atoms).sort().join(), kb = Object.entries(pb.atoms).sort().join();
      return ka === kb && ka.length > 0 && pa.charge === pb.charge && /[A-Z]/.test(a);
    } catch { return false; }
  }

  function distractors(item, pool) {
    const out = new Set();
    if (item.cat) {
      const conf = CONFUSE[item.an.name] || [];
      conf.forEach((x) => out.add(catName(item.cat) + x));
      if (item.cat.multi) [1, 2, 3, 4].filter((q) => q !== item.cat.q).forEach((q) => out.add(`${item.cat.name}(${ROMAN[q]})-${item.an.name}`));
    }
    out.delete(item.name);
    const close = shuffle([...out]).slice(0, 3);
    // auffüllen mit Stoffen, die dasselbe Kation oder Anion haben, sonst beliebig
    const similar = pool.filter((p) => p.name !== item.name && !close.includes(p.name) && item.cat && p.cat && (p.cat.name === item.cat.name || p.an.name === item.an.name));
    for (const p of shuffle(similar).concat(shuffle(pool))) {
      if (close.length >= 3) break;
      if (p.name !== item.name && !close.includes(p.name)) close.push(p.name);
    }
    return close;
  }

  // ---------- Ansicht ----------
  async function view(app) {
    const S = (() => { try { return JSON.parse(localStorage.getItem("ps-nomen")) || {}; } catch { return {}; } })();
    let dir = S.dir || "f2n", how = S.how || "mc";
    let cats = S.cats || ["salze", "saeuren", "molekuele"];
    app.innerHTML = `
      <a class="back" href="#/bereich/chemie">← Chemie</a>
      <div class="topic-head"><span class="topic-icon" aria-hidden="true">🏷️</span><h1>Nomenklatur-Trainer</h1></div>
      <p class="lead">Leite aus der Formel den Namen ab oder umgekehrt. Salze werden aus Kationen und Anionen zusammengesetzt, über den Ladungsausgleich.</p>
      <form id="nm-setup">
        <fieldset><legend>Richtung</legend><div class="check-grid">
          <label class="check"><input type="radio" name="dir" value="f2n" ${dir === "f2n" ? "checked" : ""}> Formel → Name</label>
          <label class="check"><input type="radio" name="dir" value="n2f" ${dir === "n2f" ? "checked" : ""}> Name → Formel</label>
          <label class="check"><input type="radio" name="dir" value="mix" ${dir === "mix" ? "checked" : ""}> gemischt</label></div>
          <div class="group-title">Antwort</div><div class="check-grid">
          <label class="check"><input type="radio" name="how" value="mc" ${how === "mc" ? "checked" : ""}> Auswählen</label>
          <label class="check"><input type="radio" name="how" value="type" ${how === "type" ? "checked" : ""}> Selbst eintippen</label></div></fieldset>
        <fieldset><legend>Stoffgruppen</legend><div class="check-grid">${CATS.map((c) => `<label class="check"><input type="checkbox" name="cat" value="${c.id}" ${cats.includes(c.id) ? "checked" : ""}> ${c.label}</label>`).join("")}</div></fieldset>
        <div class="actions"><button class="btn" type="submit">10 Aufgaben starten →</button></div>
      </form>`;
    document.getElementById("nm-setup").addEventListener("submit", async (e) => {
      e.preventDefault();
      const f = e.target;
      dir = f.querySelector('input[name="dir"]:checked').value;
      how = f.querySelector('input[name="how"]:checked').value;
      cats = [...f.querySelectorAll('input[name="cat"]:checked')].map((x) => x.value);
      if (!cats.length) return;
      try { localStorage.setItem("ps-nomen", JSON.stringify({ dir, how, cats })); } catch { /* egal */ }
      const pools = await Promise.all(CATS.filter((c) => cats.includes(c.id)).map((c) => c.get()));
      const all = pools.flat();
      // gleichmäßig aus den Gruppen ziehen
      const qs = [];
      for (let k = 0; k < 10; k++) {
        const pool = pools[k % pools.length].length ? pools[k % pools.length] : all;
        let it, guard = 0;
        do { it = pick(pool); } while (qs.some((q) => q.item.f === it.f) && guard++ < 30);
        let d = dir === "mix" ? (Math.random() < 0.5 ? "f2n" : "n2f") : dir;
        if (d === "n2f" && how === "type" && it.plain && !it.ref) d = "f2n"; // Gemische kann man nicht eintippen
        qs.push({ item: it, dir: d, opts: how === "mc" ? shuffle([d === "f2n" ? it.name : it.f].concat(d === "f2n" ? distractors(it, all) : distractors(it, all).map(() => null))) : null });
      }
      // Name → Formel als Auswahl: falsche Formeln aus ähnlichen Stoffen
      qs.forEach((q) => {
        if (!q.opts || q.dir !== "n2f") return;
        const wrong = shuffle(all.filter((x) => x.f !== q.item.f && (x.cat && q.item.cat ? x.cat.name === q.item.cat.name || x.an.name === q.item.an.name : true))).slice(0, 3).map((x) => x.f);
        q.opts = shuffle([q.item.f].concat(wrong));
      });
      run(app, qs, how);
    });
  }

  function run(app, qs, how) {
    let i = 0, right = 0;
    const wrongList = [];
    const show = () => {
      if (i >= qs.length) return finish();
      const q = qs[i];
      const it = q.item;
      const ask = q.dir === "f2n" ? `Wie heißt <span class="nm-big">${esc(it.plain ? it.f : P(it.f))}</span>?` : `Wie lautet die Formel von <span class="nm-big">${esc(it.name)}</span>?`;
      app.innerHTML = `
        <a class="back" href="#/nomenklatur">← Abbrechen</a>
        <div class="quiz-top"><span>Aufgabe ${i + 1} von ${qs.length}</span><span>${right} richtig</span></div>
        <div class="progress"><span style="width:${(i / qs.length) * 100}%"></span></div>
        <div class="prompt nm-prompt">${ask}</div>
        ${q.opts ? `<div class="options">${q.opts.map((o, k) => `<button class="option" data-k="${k}"><span class="key">${k + 1}</span><span>${esc(q.dir === "n2f" ? P(o) : o)}</span></button>`).join("")}</div>`
          : `<div class="nm-type"><input id="nm-in" class="task-input" autocomplete="off" spellcheck="false" placeholder="${q.dir === "f2n" ? "Name, z. B. Eisen(III)-chlorid" : "Formel, z. B. Fe2(SO4)3"}"><button class="btn" id="nm-check">Prüfen</button></div>
             ${q.dir === "n2f" ? `<p class="muted small">Zahlen einfach normal tippen (H2SO4). Ladungen mit ^ (z. B. [Ag(NH3)2]^+). Vorschau: <span id="nm-prev"></span></p>` : ""}`}
        <div id="after"></div>`;
      const answer = (ok, given) => {
        if (app.querySelector("#after").innerHTML) return;
        if (ok) right++; else wrongList.push({ q, given });
        if (window.Store) Store.record({ prompt: q.dir === "f2n" ? it.f : it.name }, ok);
        app.querySelectorAll(".option").forEach((b) => {
          b.disabled = true;
          const o = q.opts[Number(b.dataset.k)];
          if (o === (q.dir === "f2n" ? it.name : it.f)) b.classList.add("correct");
          else if (o === given) b.classList.add("wrong");
        });
        const inp = app.querySelector("#nm-in");
        if (inp) inp.disabled = true;
        app.querySelector("#after").innerHTML = `
          <div class="feedback ${ok ? "good" : "bad"}"><strong>${ok ? "Richtig!" : "Leider falsch."} ${esc(it.plain ? it.f : P(it.f))} = ${esc(it.name)}</strong>${it.why ? `<span>${esc(it.why)}</span>` : ""}</div>
          <div class="actions"><button class="btn" id="next">${i === qs.length - 1 ? "Auswertung" : "Weiter"} <span class="kbd-hint">(Enter)</span></button></div>`;
        const nb = app.querySelector("#next");
        nb.addEventListener("click", () => { i++; show(); window.App && App.enter(); });
        nb.focus();
      };
      app.querySelectorAll(".option").forEach((b) => b.addEventListener("click", () => {
        const o = q.opts[Number(b.dataset.k)];
        answer(o === (q.dir === "f2n" ? it.name : it.f), o);
      }));
      const inp = app.querySelector("#nm-in");
      if (inp) {
        const prev = app.querySelector("#nm-prev");
        if (prev) inp.addEventListener("input", () => { prev.textContent = inp.value ? P(asciiFormula(inp.value)) : ""; });
        const go = () => {
          const v = inp.value.trim();
          if (!v) return;
          const ok = q.dir === "f2n" ? nameVariants(it.name).includes(normName(v)) : formulaMatch(v, it.ref || it.f);
          answer(ok, v);
        };
        app.querySelector("#nm-check").addEventListener("click", go);
        inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); go(); } });
        setTimeout(() => inp.focus(), 30);
      }
    };
    const key = (e) => {
      if (!app.querySelector(".nm-prompt") && !app.querySelector(".nm-done")) { document.removeEventListener("keydown", key); return; }
      if (e.target.tagName === "INPUT" && !e.target.disabled) return;
      const nb = app.querySelector("#next");
      if (e.key === "Enter" && nb) { e.preventDefault(); nb.click(); return; }
      if (/^[1-4]$/.test(e.key)) { const b = app.querySelector(`.option[data-k="${Number(e.key) - 1}"]`); if (b && !b.disabled) b.click(); }
    };
    document.addEventListener("keydown", key);
    const finish = () => {
      document.removeEventListener("keydown", key);
      const pct = Math.round((right / qs.length) * 100);
      app.innerHTML = `
        <a class="back" href="#/bereich/chemie">← Chemie</a>
        <h1 class="nm-done">Auswertung: ${right} von ${qs.length}</h1>
        <div class="actions"><a class="btn" href="#/nomenklatur">Neue Runde</a></div>
        ${wrongList.length ? `<h2>Zum Wiederholen</h2>${wrongList.map(({ q, given }) => `
          <div class="card review-item"><div><strong>${esc(q.item.plain ? q.item.f : P(q.item.f))} = ${esc(q.item.name)}</strong></div>
          <div class="your">Deine Antwort: ${esc(q.dir === "n2f" ? P(asciiFormula(given || "")) : given || "")}</div>${q.item.why ? `<div class="muted">${esc(q.item.why)}</div>` : ""}</div>`).join("")}` : ""}`;
      if (pct >= 80 && window.App) App.confetti();
    };
    show();
  }

  window.Nomen = { view, salts, ACIDS, MOLECULES, COMPLEXES, normName, nameVariants, formulaMatch, asciiFormula };
})();
