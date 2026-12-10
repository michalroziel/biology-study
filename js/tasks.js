/* Interaktive Aufgaben für das Quiz. Ein Thema listet sie in seiner JSON-Datei
 * unter "tasks". Jede Aufgabe hat einen "type":
 *
 *   order  Schritte in die richtige Reihenfolge bringen      (sets mit steps)
 *   match  Paare zuordnen bzw. in Gruppen einsortieren        (sets oder fromItems)
 *   label  nummerierte Teile einer Zellskizze benennen        (diagram, n)
 *   calc   Rechenaufgabe mit Zufallswerten                    (generator)
 *   truefalse  Aussagen als richtig/falsch bewerten          (statements, n)
 *   cloze  Lückentext mit Auswahlfeldern                     (sets mit text "[[Lücke]]")
 *   seq    Sequenz eintippen (DNA, mRNA, Peptid)             (generator)
 *   balance  Reaktionsgleichung ausgleichen, mit Live-Bilanz (sets mit left/right/coef)
 *   mofill   MO-Schema per Klick befüllen + Bindungsordnung (species)
 *   aofill   Kästchenschema (Atomorbitale) per Klick befüllen + ungepaarte Elektronen (species, braucht js/orbitals.js)
 *   namespot Elementsymbole in einem Namen antippen          (names, min; braucht js/names.js)
 *   namehunt welche Elemente stecken im Namen? (Mehrfachauswahl)
 *   namebio  Symbole aus dem Namen → biologische Bedeutung   (field: role/deficiency/toxicity)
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
    let s = String(raw || "").trim().replace(/\s/g, "").replace(/[−–]/g, "-").replace(/^\+/, "").replace(/[·×x]10\^?/i, "e");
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

  // Henderson-Hasselbalch: pH eines Puffers
  CALC.hhBuffer = () => {
    const b = pick([["Acetatpuffer (Essigsäure/Acetat)", 4.76, "CH₃COO⁻", "CH₃COOH"], ["Phosphatpuffer (H₂PO₄⁻/HPO₄²⁻)", 7.21, "HPO₄²⁻", "H₂PO₄⁻"], ["Trispuffer", 8.07, "Tris", "Tris-H⁺"], ["Ammoniumpuffer (NH₄⁺/NH₃)", 9.25, "NH₃", "NH₄⁺"]]);
    const r = pick([[1, 10], [1, 4], [1, 2], [1, 1], [2, 1], [4, 1], [10, 1], [3, 1], [1, 3]]);
    const ph = b[1] + Math.log10(r[0] / r[1]);
    return {
      prompt: `${b[0]}: pKa = ${de(b[1])}. Das Verhältnis ${b[2]} : ${b[3]} beträgt ${r[0]} : ${r[1]}. Welchen pH hat der Puffer?`,
      answer: Math.round(ph * 100) / 100, tolerance: { abs: 0.03 }, unit: "",
      explanation: `pH = pKa + log([A⁻]/[HA]) = ${de(b[1])} + log(${r[0]}/${r[1]}) = ${de(b[1])} ${ph >= b[1] ? "+" : "−"} ${de(Math.abs(ph - b[1]))} = ${de(ph)}. Bei 1 : 1 gilt pH = pKa, dort puffert die Lösung am besten.`
    };
  };

  // Isoelektrischer Punkt aus den pKa-Werten (Lehninger)
  CALC.isoelectric = () => {
    const a = pick([
      ["Glycin", [2.34, 9.6], "n"], ["Alanin", [2.34, 9.69], "n"], ["Serin", [2.21, 9.15], "n"], ["Valin", [2.32, 9.62], "n"],
      ["Aspartat", [1.88, 3.65, 9.6], "a"], ["Glutamat", [2.19, 4.25, 9.67], "a"],
      ["Lysin", [2.18, 8.95, 10.53], "b"], ["Arginin", [2.17, 9.04, 12.48], "b"], ["Histidin", [1.82, 6.0, 9.17], "b"]
    ]);
    const k = a[1].slice().sort((x, y) => x - y);
    const used = a[2] === "b" ? [k[1], k[2]] : [k[0], k[1]];
    const pI = (used[0] + used[1]) / 2;
    return {
      prompt: `Berechne den isoelektrischen Punkt von ${a[0]}. pKa-Werte: ${a[1].map((v) => de(v)).join(" / ")}`,
      answer: Math.round(pI * 100) / 100, tolerance: { abs: 0.03 }, unit: "",
      explanation: `${a[2] === "n" ? "Ohne ionisierbare Seitenkette" : a[2] === "a" ? "Saure Seitenkette: die beiden kleinsten pKa-Werte" : "Basische Seitenkette: die beiden größten pKa-Werte"} mitteln: pI = (${de(used[0])} + ${de(used[1])}) / 2 = ${de(pI)}. Man nimmt die zwei pKa-Werte, zwischen denen die Form mit Nettoladung 0 vorliegt.`
    };
  };

  // Lambert-Beer: Proteinkonzentration aus A280
  CALC.beerLambert = () => {
    const p = pick([["BSA", 43824], ["Lysozym", 38940], ["Insulin", 5960], ["Myoglobin", 13980], ["ein IgG-Antikörper", 210000]]);
    const a = randInt(15, 95) / 100;
    const d = pick([1, 1, 1, 0.5]);
    const c = (a / (p[1] * d)) * 1e6;
    return {
      prompt: `Die Absorption von ${p[0]} bei 280 nm beträgt A = ${de(a)} (Schichtdicke ${de(d)} cm, ε₂₈₀ = ${de(p[1])} M⁻¹·cm⁻¹). Wie hoch ist die Konzentration in µM?`,
      answer: c, tolerance: { rel: 0.02 }, unit: "µM",
      explanation: `A = ε · c · d → c = A / (ε · d) = ${de(a)} / (${de(p[1])} · ${de(d)}) M = ${de(c, 2)} µM`
    };
  };

  // Zellzahl mit der Neubauer-Zählkammer
  CALC.neubauer = () => {
    const counts = Array.from({ length: 4 }, () => randInt(30, 140));
    const dil = pick([1, 2, 2, 5, 10]);
    const mean = counts.reduce((s, v) => s + v, 0) / 4;
    const n = mean * 1e4 * dil;
    return {
      prompt: `Neubauer-Zählkammer: In den 4 großen Eckquadraten zählst du ${counts.join(", ")} Zellen. Die Suspension war ${dil === 1 ? "unverdünnt" : `1:${dil} verdünnt (z. B. mit Trypanblau)`}. Wie viele Zellen pro ml enthält die Suspension?`,
      answer: n, tolerance: { rel: 0.01 }, unit: "Zellen/ml",
      explanation: `Mittelwert = ${de(mean)} Zellen pro Großquadrat (0,1 µl). Zellen/ml = ${de(mean)} · 10⁴${dil === 1 ? "" : ` · ${dil}`} = ${de(n, 0)}`
    };
  };

  // Massenkonzentration → Stoffmengenkonzentration
  CALC.massToMolar = () => {
    const s = pick([["Paracetamol", 151.16, "g/mol", "mM"], ["Ibuprofen", 206.28, "g/mol", "mM"], ["Acetylsalicylsäure", 180.16, "g/mol", "mM"], ["Glucose", 180.16, "g/mol", "mM"], ["ein IgG-Antikörper", 150, "kDa", "µM"], ["BSA", 66.5, "kDa", "µM"], ["Insulin", 5.8, "kDa", "µM"]]);
    const conc = pick([0.5, 1, 2, 2.5, 5, 10]);
    const mw = s[2] === "kDa" ? s[1] * 1000 : s[1];
    const molar = (conc / mw) * (s[3] === "mM" ? 1e3 : 1e6);
    return {
      prompt: `${s[0][0].toUpperCase() + s[0].slice(1)} (M = ${de(s[1])} ${s[2]}) liegt in einer Konzentration von ${de(conc)} mg/ml vor. Wie groß ist die Stoffmengenkonzentration in ${s[3]}?`,
      answer: molar, tolerance: { rel: 0.02 }, unit: s[3],
      explanation: `${de(conc)} mg/ml = ${de(conc)} g/l. c = β / M = ${de(conc)} g/l / ${de(mw)} g/mol = ${de(molar / (s[3] === "mM" ? 1e3 : 1e6), 7)} mol/l = ${de(molar, 2)} ${s[3]}`
    };
  };

  // ===================================================================
  // Chemie: Rechenaufgaben (Bindungsordnung, Oxidationszahlen, Nernst,
  // pH, Stöchiometrie, konzentrierte Säuren, Titration, Gasvolumen)
  // ===================================================================
  const sgn = (v) => (v > 0 ? "+" : v < 0 ? "−" : "±") + de(Math.abs(v), 2);
  const P = (f) => (window.Chem ? Chem.pretty(f) : f);

  CALC.bondOrder = () => {
    const extra = [
      ["CO", "Kohlenmonoxid", 10, 3, "CO hat 10 Valenzelektronen und ist isoelektronisch zu N₂"],
      ["NO", "Stickstoffmonoxid", 11, 2.5, "NO hat 11 Valenzelektronen (wie O₂⁺), ein Elektron sitzt im π*-Orbital"],
      ["NO^+", "Nitrosyl-Kation", 10, 3, "NO⁺ ist isoelektronisch zu N₂ und CO"],
      ["CN^-", "Cyanid-Ion", 10, 3, "CN⁻ ist isoelektronisch zu N₂ und CO"]
    ];
    if (Math.random() < 0.25) {
      const x = pick(extra);
      return {
        prompt: `Bestimme die Bindungsordnung von ${P(x[0])} (${x[1]}) mit dem MO-Schema.`,
        answer: x[3], tolerance: { abs: 0.01 }, unit: "",
        explanation: `${x[4]}. Bindungsordnung = (bindende − antibindende Elektronen) / 2 = ${de(x[3])}.`
      };
    }
    const ids = Object.keys(Chem.SPECIES);
    const id = pick(ids);
    const sp = Chem.SPECIES[id];
    const a = Chem.analyse(sp.set, Chem.occupancy(id));
    return {
      prompt: `Bestimme die Bindungsordnung von ${sp.label}${sp.name ? ` (${sp.name})` : ""} mit dem MO-Schema.`,
      answer: a.order, tolerance: { abs: 0.01 }, unit: "",
      explanation: `${sp.label}: ${sp.e} Elektron${sp.e === 1 ? "" : "en"} in den ${sp.set === "1s" ? "1s-MOs" : "Valenz-MOs"}, davon ${a.bond} bindend und ${a.anti} antibindend. BO = (${a.bond} − ${a.anti}) / 2 = ${de(a.order)}. ${a.order === 0 ? "Bindungsordnung 0: das Molekül ist nicht stabil." : ""} ${sp.label} ist ${a.magnetic}${a.unpaired ? ` (${a.unpaired} ungepaarte${a.unpaired === 1 ? "s" : ""} Elektron${a.unpaired === 1 ? "" : "en"})` : ""}.`
    };
  };

  CALC.unpaired = () => {
    const ids = ["B2", "C2", "N2", "N2+", "O2+", "O2", "O2-", "O2 2-", "F2", "H2+", "He2+", "Li2"];
    const id = pick(ids);
    const sp = Chem.SPECIES[id];
    const a = Chem.analyse(sp.set, Chem.occupancy(id));
    const extra = id === "B2" ? " Bei B₂ liegen wegen der s-p-Mischung die π2p-Orbitale unter σ2p, deshalb besetzen die zwei Elektronen nach der Hundschen Regel die beiden π-Orbitale einzeln." : id === "O2" ? " Die zwei Elektronen in den entarteten π*-Orbitalen bleiben nach der Hundschen Regel ungepaart. Das erklärt, warum flüssiger Sauerstoff am Magneten hängen bleibt." : "";
    return {
      prompt: `Wie viele ungepaarte Elektronen hat ${sp.label} laut MO-Schema? (0 = diamagnetisch)`,
      answer: a.unpaired, tolerance: { abs: 0.01 }, unit: "",
      explanation: `${sp.label} hat ${a.unpaired === 1 ? "1 ungepaartes Elektron" : `${a.unpaired} ungepaarte Elektronen`} und ist ${a.magnetic}.${extra}`
    };
  };

  // [Formel, Element, Oxidationszahl, Hinweis]
  const OX = [
    ["H2SO4", "S", 6, "2 · (+1) + x + 4 · (−2) = 0"], ["SO2", "S", 4, "x + 2 · (−2) = 0"], ["H2S", "S", -2, "2 · (+1) + x = 0"], ["S8", "S", 0, "Element"],
    ["SO3^2-", "S", 4, "x + 3 · (−2) = −2"], ["Na2S2O3", "S", 2, "2 · (+1) + 2x + 3 · (−2) = 0 (Mittelwert beider S-Atome)"], ["S4O6^2-", "S", 2.5, "4x + 6 · (−2) = −2 → x = +2,5 (Mittelwert)"],
    ["NH3", "N", -3, "x + 3 · (+1) = 0"], ["N2H4", "N", -2, "2x + 4 · (+1) = 0"], ["NH2OH", "N", -1, "x + 2 · (+1) + (−2) + (+1) = 0"], ["N2", "N", 0, "Element"],
    ["N2O", "N", 1, "2x + (−2) = 0"], ["NO", "N", 2, "x + (−2) = 0"], ["HNO2", "N", 3, "(+1) + x + 2 · (−2) = 0"], ["NO2", "N", 4, "x + 2 · (−2) = 0"], ["HNO3", "N", 5, "(+1) + x + 3 · (−2) = 0"], ["NH4^+", "N", -3, "x + 4 · (+1) = +1"],
    ["KMnO4", "Mn", 7, "(+1) + x + 4 · (−2) = 0"], ["MnO2", "Mn", 4, "x + 2 · (−2) = 0"], ["K2MnO4", "Mn", 6, "2 · (+1) + x + 4 · (−2) = 0"], ["MnSO4", "Mn", 2, "Sulfat ist SO₄²⁻, also Mn²⁺"],
    ["K2Cr2O7", "Cr", 6, "2 · (+1) + 2x + 7 · (−2) = 0"], ["Cr2O3", "Cr", 3, "2x + 3 · (−2) = 0"], ["CrO4^2-", "Cr", 6, "x + 4 · (−2) = −2"],
    ["H3PO4", "P", 5, "3 · (+1) + x + 4 · (−2) = 0"], ["PH3", "P", -3, "x + 3 · (+1) = 0"], ["P4", "P", 0, "Element"], ["H3PO3", "P", 3, "3 · (+1) + x + 3 · (−2) = 0"],
    ["HClO4", "Cl", 7, "(+1) + x + 4 · (−2) = 0"], ["KClO3", "Cl", 5, "(+1) + x + 3 · (−2) = 0"], ["NaClO", "Cl", 1, "(+1) + x + (−2) = 0"], ["ClO2", "Cl", 4, "x + 2 · (−2) = 0"], ["HCl", "Cl", -1, "(+1) + x = 0"],
    ["H2O2", "O", -1, "Peroxid: 2 · (+1) + 2x = 0"], ["OF2", "O", 2, "Fluor ist elektronegativer und hat immer −1: x + 2 · (−1) = 0"], ["NaH", "H", -1, "Hydrid: Na ist +1, also H −1"],
    ["CO2", "C", 4, "x + 2 · (−2) = 0"], ["CH4", "C", -4, "x + 4 · (+1) = 0"], ["CO", "C", 2, "x + (−2) = 0"], ["HCOOH", "C", 2, "2 · (+1) + x + 2 · (−2) = 0"], ["CH3OH", "C", -2, "x + 4 · (+1) + (−2) = 0"], ["HCHO", "C", 0, "x + 2 · (+1) + (−2) = 0"],
    ["Fe2O3", "Fe", 3, "2x + 3 · (−2) = 0"], ["[Fe(CN)6]^4-", "Fe", 2, "x + 6 · (−1) = −4 (Cyanid CN⁻)"], ["[Fe(CN)6]^3-", "Fe", 3, "x + 6 · (−1) = −3"], ["H[AuCl4]", "Au", 3, "(+1) + x + 4 · (−1) = 0"]
  ];
  CALC.oxNumber = () => {
    const [f, el, v, how] = pick(OX);
    return {
      prompt: `Welche Oxidationszahl hat ${el} in ${P(f)}? (Vorzeichen mit angeben, z. B. -3)`,
      answer: v, tolerance: { abs: 0.01 }, unit: "",
      explanation: `${el} in ${P(f)}: ${sgn(v)}. Rechnung: ${how}. Summe der Oxidationszahlen = Ladung des Teilchens.`
    };
  };

  // Nernst bei 25 °C: E = E° + (0,059 V / z) · lg(c_ox / c_red)
  const HALF = [["Zn", -0.76, 2], ["Fe", -0.44, 2], ["Ni", -0.25, 2], ["Pb", -0.13, 2], ["Cu", 0.34, 2], ["Ag", 0.8, 1]];
  const CONC = [1, 0.5, 0.1, 0.05, 0.01, 0.001, 0.0001, 2];
  const deC = (c) => (c >= 0.001 ? de(c, 4) : de(c, 6));
  CALC.nernst = () => {
    const kind = pick(["half", "half", "conc", "cell", "hydrogen", "permanganate"]);
    if (kind === "half") {
      const [m, e0, z] = pick(HALF);
      const c = pick(CONC.filter((x) => x !== 1));
      const e = e0 + (0.059 / z) * Math.log10(c);
      const ion = `${m}${z === 1 ? "⁺" : "²⁺"}`;
      return {
        prompt: `Berechne das Potenzial der Halbzelle ${m}/${ion} mit c(${ion}) = ${deC(c)} mol/l bei 25 °C. E°(${ion}/${m}) = ${sgn(e0)} V`,
        answer: Math.round(e * 1000) / 1000, tolerance: { abs: 0.004 }, unit: "V",
        explanation: `E = E° + (0,059 V / z) · lg c(${ion}) = ${sgn(e0)} V + (0,059 / ${z}) · lg ${deC(c)} = ${sgn(e0)} V ${e - e0 >= 0 ? "+" : "−"} ${de(Math.abs(e - e0), 3)} V = ${e >= 0 ? "+" : "−"}${de(Math.abs(e), 3)} V. Das Metall als Feststoff hat die Aktivität 1.`
      };
    }
    if (kind === "conc") {
      const [m, , z] = pick(HALF);
      let c1 = pick([1, 0.1, 0.5]), c2 = pick([0.01, 0.001, 0.0001, 0.05]);
      const e = (0.059 / z) * Math.log10(c1 / c2);
      const ion = `${m}${z === 1 ? "⁺" : "²⁺"}`;
      return {
        prompt: `Konzentrationselement: zwei ${m}-Elektroden tauchen in ${ion}-Lösungen mit ${deC(c1)} mol/l und ${deC(c2)} mol/l. Welche Spannung liefert die Zelle bei 25 °C?`,
        answer: Math.round(e * 1000) / 1000, tolerance: { abs: 0.004 }, unit: "V",
        explanation: `E° kürzt sich heraus: ΔE = (0,059 V / ${z}) · lg(${deC(c1)} / ${deC(c2)}) = ${de(e, 3)} V. Die Elektrode in der verdünnten Lösung ist die Anode (Minuspol), dort geht Metall in Lösung.`
      };
    }
    if (kind === "cell") {
      const cCu = pick([1, 0.1, 0.01, 0.5]), cZn = pick([1, 0.1, 0.01, 0.001]);
      const e = 1.1 + (0.059 / 2) * Math.log10(cCu / cZn);
      return {
        prompt: `Daniell-Element bei 25 °C: c(Cu²⁺) = ${deC(cCu)} mol/l, c(Zn²⁺) = ${deC(cZn)} mol/l. Welche Zellspannung misst man? (E°(Cu²⁺/Cu) = +0,34 V, E°(Zn²⁺/Zn) = −0,76 V)`,
        answer: Math.round(e * 1000) / 1000, tolerance: { abs: 0.004 }, unit: "V",
        explanation: `ΔE° = 0,34 V − (−0,76 V) = 1,10 V. ΔE = ΔE° + (0,059 V / 2) · lg(c(Cu²⁺) / c(Zn²⁺)) = 1,10 V + 0,0295 V · lg(${deC(cCu)} / ${deC(cZn)}) = ${de(e, 3)} V`
      };
    }
    if (kind === "hydrogen") {
      const pH = pick([1, 2, 3, 4, 5, 7, 9, 10, 12]);
      const e = -0.059 * pH;
      return {
        prompt: `Wasserstoffelektrode (p(H₂) = 1 bar, 25 °C) in einer Lösung mit pH ${pH}. Welches Potenzial hat sie gegen die Normalwasserstoffelektrode?`,
        answer: Math.round(e * 1000) / 1000, tolerance: { abs: 0.004 }, unit: "V",
        explanation: `2 H⁺ + 2 e⁻ ⇌ H₂, E° = 0 V. E = 0 V + (0,059 V / 2) · lg(c(H⁺)² / p(H₂)) = −0,059 V · pH = ${de(e, 3)} V`
      };
    }
    const pH = pick([0, 1, 2, 3, 4, 5]);
    const e = 1.51 - (0.059 * 8 / 5) * pH;
    return {
      prompt: `MnO₄⁻ + 8 H⁺ + 5 e⁻ ⇌ Mn²⁺ + 4 H₂O, E° = +1,51 V. Welches Potenzial hat das System bei pH ${pH}, wenn c(MnO₄⁻) = c(Mn²⁺) ist (25 °C)?`,
      answer: Math.round(e * 1000) / 1000, tolerance: { abs: 0.005 }, unit: "V",
      explanation: `E = E° + (0,059 V / 5) · lg(c(MnO₄⁻) · c(H⁺)⁸ / c(Mn²⁺)). Mit gleichen Konzentrationen bleibt E = 1,51 V − (8 · 0,059 V / 5) · pH = 1,51 V − 0,0944 V · ${pH} = ${de(e, 3)} V. Permanganat oxidiert in saurer Lösung also deutlich stärker.`
    };
  };

  CALC.phCalc = () => {
    const kind = pick(["sa", "sb", "wa", "wa", "wb"]);
    const c = pick([1, 0.5, 0.1, 0.05, 0.01, 0.001, 0.2]);
    const r2 = (v) => Math.round(v * 100) / 100;
    if (kind === "sa") {
      const a = pick([["Salzsäure (HCl)", "HCl"], ["Salpetersäure (HNO₃)", "HNO₃"]]);
      const ph = -Math.log10(c);
      return { prompt: `Welchen pH hat ${a[0]} mit c = ${deC(c)} mol/l?`, answer: r2(ph), tolerance: { abs: 0.03 }, unit: "",
        explanation: `Starke Säure, vollständig protolysiert: c(H₃O⁺) = c(${a[1]}). pH = −lg ${deC(c)} = ${de(ph, 2)}` };
    }
    if (kind === "sb") {
      const b = pick(["Natronlauge (NaOH)", "Kalilauge (KOH)"]);
      const ph = 14 + Math.log10(c);
      return { prompt: `Welchen pH hat ${b} mit c = ${deC(c)} mol/l (25 °C)?`, answer: r2(ph), tolerance: { abs: 0.03 }, unit: "",
        explanation: `Starke Base: c(OH⁻) = ${deC(c)} mol/l. pOH = −lg ${deC(c)} = ${de(-Math.log10(c), 2)}, pH = 14 − pOH = ${de(ph, 2)}` };
    }
    // Näherungsformel nur, wenn die Säure/Base zu weniger als ca. 10 % protolysiert ist: pK + lg c ≥ 2
    const okC = (pk) => pick([1, 0.5, 0.1, 0.05, 0.01, 0.001, 0.2].filter((x) => pk + Math.log10(x) >= 2));
    const why = " Die Näherung gilt, weil die Säure bzw. Base nur schwach protolysiert ist (pK + lg c ≥ 2, also unter ca. 10 %).";
    if (kind === "wa") {
      const a = pick([["Essigsäure", 4.75], ["Ameisensäure", 3.75], ["Ammoniumchlorid-Lösung (NH₄⁺)", 9.25], ["Blausäure (HCN)", 9.21]]);
      const c = okC(a[1]);
      const ph = 0.5 * (a[1] - Math.log10(c));
      return { prompt: `Welchen pH hat eine ${a[0]} mit c = ${deC(c)} mol/l? pKs = ${de(a[1])}`, answer: r2(ph), tolerance: { abs: 0.03 }, unit: "",
        explanation: `Schwache Säure: pH = ½ · (pKs − lg c) = ½ · (${de(a[1])} − (${de(Math.log10(c), 2).replace("-", "−")})) = ${de(ph, 2)}.${why}` };
    }
    const b = pick([["Ammoniak-Lösung (NH₃)", 4.75], ["Natriumacetat-Lösung (CH₃COO⁻)", 9.25]]);
    const cb = okC(b[1]);
    const poh = 0.5 * (b[1] - Math.log10(cb));
    return { prompt: `Welchen pH hat eine ${b[0]} mit c = ${deC(cb)} mol/l? pKb = ${de(b[1])} (25 °C)`, answer: r2(14 - poh), tolerance: { abs: 0.03 }, unit: "",
      explanation: `Schwache Base: pOH = ½ · (pKb − lg c) = ½ · (${de(b[1])} − (${de(Math.log10(cb), 2).replace("-", "−")})) = ${de(poh, 2)}. pH = 14 − pOH = ${de(14 - poh, 2)}.${why}` };
  };

  CALC.molarMass = () => {
    const f = pick(["NaCl", "H2SO4", "CaCO3", "Ca(OH)2", "CuSO4*5H2O", "KMnO4", "NaHCO3", "Na2S2O3*5H2O", "Fe2O3", "NH4Cl", "Al2O3", "MgSO4*7H2O", "C6H12O6", "KAl(SO4)2*12H2O", "K2Cr2O7", "AgNO3", "HNO3", "(NH4)2SO4", "C9H8O4"]);
    const m = Chem.molarMass(f);
    const { atoms } = Chem.parse(f);
    const parts = Object.entries(atoms).map(([el, n]) => `${n > 1 ? n + " · " : ""}${de(Chem.MASS[el], 3)} (${el})`);
    return {
      prompt: `Berechne die molare Masse von ${P(f)}${f === "C9H8O4" ? " (Acetylsalicylsäure)" : f === "C6H12O6" ? " (Glucose)" : ""}.`,
      answer: m, tolerance: { rel: 0.004 }, unit: "g/mol",
      explanation: `M = ${parts.join(" + ")} = ${de(m, 2)} g/mol${f.includes("*") ? ". Das Kristallwasser zählt mit." : ""}`
    };
  };

  CALC.concAcid = () => {
    const a = pick([["Salzsäure", "HCl", 37, 1.19, 36.46], ["Salpetersäure", "HNO₃", 65, 1.39, 63.01], ["Schwefelsäure", "H₂SO₄", 96, 1.84, 98.08], ["Ammoniak-Lösung", "NH₃", 25, 0.91, 17.03]]);
    const c = (a[3] * 1000 * a[2] / 100) / a[4];
    if (Math.random() < 0.5) {
      return {
        prompt: `Konzentrierte ${a[0]}: w = ${a[2]} %, ρ = ${de(a[3])} g/ml, M(${a[1]}) = ${de(a[4])} g/mol. Wie hoch ist die Stoffmengenkonzentration?`,
        answer: c, tolerance: { rel: 0.01 }, unit: "mol/l",
        explanation: `1 l wiegt ${de(a[3] * 1000)} g, davon ${a[2]} % ${a[1]} = ${de(a[3] * 10 * a[2], 1)} g. c = ${de(a[3] * 10 * a[2], 1)} g / ${de(a[4])} g/mol pro Liter = ${de(c, 2)} mol/l`
      };
    }
    const target = pick([0.1, 0.5, 1, 2]);
    const vol = pick([250, 500, 1000]);
    const v = (target * vol) / c;
    return {
      prompt: `Wie viel ml konzentrierte ${a[0]} (w = ${a[2]} %, ρ = ${de(a[3])} g/ml, M = ${de(a[4])} g/mol) brauchst du für ${de(vol)} ml einer ${de(target)}-molaren Lösung?`,
      answer: v, tolerance: { rel: 0.015 }, unit: "ml",
      explanation: `c(konz.) = ρ · w / M = ${de(a[3] * 1000)} g/l · ${de(a[2] / 100)} / ${de(a[4])} g/mol = ${de(c, 2)} mol/l. V = c₂ · V₂ / c₁ = ${de(target)} · ${de(vol)} ml / ${de(c, 2)} = ${de(v, 1)} ml${a[1] === "H₂SO₄" ? ". Immer erst das Wasser, dann die Säure!" : ""}`
    };
  };

  CALC.titration = () => {
    const acid = pick([["Salzsäure", "HCl", 1], ["Schwefelsäure", "H₂SO₄", 2], ["Essigsäure", "CH₃COOH", 1]]);
    const vA = pick([10, 20, 25]);
    const cB = pick([0.1, 0.1, 0.5, 1]);
    const vB = randInt(80, 240) / 10;
    const cA = (cB * vB) / (acid[2] * vA);
    return {
      prompt: `${de(vA)} ml ${acid[0]} werden mit Natronlauge (c = ${de(cB)} mol/l) titriert. Bis zum Äquivalenzpunkt verbrauchst du ${de(vB, 1)} ml. Wie hoch ist c(${acid[1]})?`,
      answer: cA, tolerance: { rel: 0.01 }, unit: "mol/l",
      explanation: `n(NaOH) = ${de(cB)} mol/l · ${de(vB / 1000, 4)} l = ${de(cB * vB, 3)} mmol. ${acid[2] === 2 ? "H₂SO₄ ist zweiprotonig: n(H₂SO₄) = n(NaOH) / 2. " : "Einprotonig: n(Säure) = n(NaOH). "}c = ${de(cB * vB / acid[2], 3)} mmol / ${de(vA)} ml = ${de(cA, 4)} mol/l`
    };
  };

  CALC.thermite = () => {
    const mAl = pick([27, 54, 100, 135, 250, 500]);
    const nAl = mAl / 26.98;
    if (Math.random() < 0.5) {
      const mFe = nAl * 55.85;
      return {
        prompt: `Thermit: Fe₂O₃ + 2 Al → Al₂O₃ + 2 Fe. Wie viel Gramm Eisen entstehen höchstens aus ${de(mAl)} g Aluminium? (M(Al) = 26,98 g/mol, M(Fe) = 55,85 g/mol)`,
        answer: mFe, tolerance: { rel: 0.01 }, unit: "g",
        explanation: `n(Al) = ${de(mAl)} g / 26,98 g/mol = ${de(nAl, 3)} mol. Laut Gleichung n(Fe) = n(Al). m(Fe) = ${de(nAl, 3)} mol · 55,85 g/mol = ${de(mFe, 1)} g`
      };
    }
    const mOx = (nAl / 2) * 159.69;
    return {
      prompt: `Thermit: Fe₂O₃ + 2 Al → Al₂O₃ + 2 Fe. Wie viel Gramm Eisen(III)-oxid brauchst du für ${de(mAl)} g Aluminium im stöchiometrischen Verhältnis? (M(Al) = 26,98 g/mol, M(Fe₂O₃) = 159,69 g/mol)`,
      answer: mOx, tolerance: { rel: 0.01 }, unit: "g",
      explanation: `n(Al) = ${de(nAl, 3)} mol, n(Fe₂O₃) = n(Al) / 2 = ${de(nAl / 2, 3)} mol. m = ${de(nAl / 2, 3)} mol · 159,69 g/mol = ${de(mOx, 1)} g`
    };
  };

  CALC.haber = () => {
    const kind = pick(["mass", "volume", "h2"]);
    if (kind === "mass") {
      const mN = pick([14, 28, 56, 100, 280, 1000]);
      const m = (mN / 28.014) * 2 * 17.031;
      return {
        prompt: `Haber-Bosch: N₂ + 3 H₂ ⇌ 2 NH₃. Wie viel Gramm Ammoniak entstehen theoretisch aus ${de(mN)} g Stickstoff (vollständiger Umsatz)? (M(N₂) = 28,01 g/mol, M(NH₃) = 17,03 g/mol)`,
        answer: m, tolerance: { rel: 0.01 }, unit: "g",
        explanation: `n(N₂) = ${de(mN)} / 28,01 = ${de(mN / 28.014, 3)} mol → n(NH₃) = 2 · n(N₂) = ${de(2 * mN / 28.014, 3)} mol → m = ${de(m, 1)} g. In der Anlage setzt ein Durchgang nur etwa 15 % um, der Rest läuft im Kreis.`
      };
    }
    if (kind === "volume") {
      const vN = pick([1, 2, 5, 10, 22.4]);
      return {
        prompt: `Wie viel Liter Wasserstoff braucht man (gleiche Bedingungen), um ${de(vN)} l Stickstoff vollständig zu Ammoniak umzusetzen?`,
        answer: 3 * vN, tolerance: { rel: 0.01 }, unit: "l",
        explanation: `Bei Gasen verhalten sich die Volumina wie die Stoffmengen (Avogadro): N₂ : H₂ : NH₃ = 1 : 3 : 2. Also ${de(3 * vN)} l H₂, es entstehen ${de(2 * vN)} l NH₃. Das Gasvolumen halbiert sich, deshalb begünstigt hoher Druck die Ammoniakbildung.`
      };
    }
    const mNH3 = pick([17, 34, 100, 170, 1000]);
    const nH2 = (mNH3 / 17.031) * 1.5;
    const V = nH2 * 22.414;
    return {
      prompt: `Welches Volumen Wasserstoff (Normbedingungen: 0 °C, 1013 hPa, Vm = 22,4 l/mol) braucht man für ${de(mNH3)} g Ammoniak? (M(NH₃) = 17,03 g/mol)`,
      answer: V, tolerance: { rel: 0.01 }, unit: "l",
      explanation: `n(NH₃) = ${de(mNH3 / 17.031, 3)} mol. Aus 3 H₂ werden 2 NH₃: n(H₂) = 1,5 · n(NH₃) = ${de(nH2, 3)} mol. V = ${de(nH2, 3)} mol · 22,4 l/mol = ${de(V, 1)} l`
    };
  };

  CALC.gasVolume = () => {
    const r = pick([["Zn", 65.38, "Zn + 2 HCl → ZnCl₂ + H₂", 1, "H₂"], ["Mg", 24.31, "Mg + 2 HCl → MgCl₂ + H₂", 1, "H₂"], ["CaCO₃", 100.09, "CaCO₃ + 2 HCl → CaCl₂ + H₂O + CO₂", 1, "CO₂"], ["Al", 26.98, "2 Al + 6 HCl → 2 AlCl₃ + 3 H₂", 1.5, "H₂"]]);
    const m = pick([1, 2, 5, 6.5, 10, 13]);
    const n = (m / r[1]) * r[3];
    const V = n * 22.414;
    return {
      prompt: `${r[2]}. Welches Volumen ${r[4]} entsteht bei Normbedingungen (0 °C, 1013 hPa, Vm = 22,4 l/mol) aus ${de(m)} g ${r[0]}? (M(${r[0]}) = ${de(r[1])} g/mol)`,
      answer: V, tolerance: { rel: 0.01 }, unit: "l",
      explanation: `n(${r[0]}) = ${de(m)} / ${de(r[1])} = ${de(m / r[1], 4)} mol. n(${r[4]}) = ${r[3] === 1 ? "n(" + r[0] + ")" : "1,5 · n(Al)"} = ${de(n, 4)} mol. V = n · Vm = ${de(V, 2)} l`
    };
  };

  // ===================================================================
  // Lewis-Formeln, Formalladung, Löslichkeitsprodukt
  // ===================================================================
  const VE_OF = { H: 1, Be: 2, B: 3, Al: 3, C: 4, Si: 4, N: 5, P: 5, O: 6, S: 6, F: 7, Cl: 7, Br: 7, I: 7, Xe: 8 };
  CALC.valenceElectrons = () => {
    const f = pick(["CO2", "SO2", "NO3^-", "CO3^2-", "SO4^2-", "NH4^+", "H3O^+", "CN^-", "O3", "HCN", "PCl5", "SF6", "XeF4", "ClF3", "NO2^-", "BF3", "H2O", "PO4^3-", "I3^-", "N2O", "SO3", "XeF2"]);
    const { atoms, charge } = Chem.parse(f);
    const sum = Object.entries(atoms).reduce((s, [el, n]) => s + VE_OF[el] * n, 0);
    const total = sum - charge;
    const parts = Object.entries(atoms).map(([el, n]) => `${n > 1 ? n + " · " : ""}${VE_OF[el]} (${el})`);
    return {
      prompt: `Wie viele Valenzelektronen musst du in der Lewis-Formel von ${P(f)} insgesamt verteilen?`,
      answer: total, tolerance: { abs: 0.01 }, unit: "Elektronen",
      explanation: `${parts.join(" + ")} = ${sum}${charge ? `, ${charge < 0 ? "plus" : "minus"} ${Math.abs(charge)} wegen der Ladung ${charge < 0 ? "(Anion: zusätzliche Elektronen)" : "(Kation: fehlende Elektronen)"}` : ""} → ${total} Elektronen = ${total / 2} Elektronenpaare.`
    };
  };

  // [Teilchen, Atom, Beschreibung der Lewis-Formel, Valenzelektronen, nichtbindende Elektronen, Bindungen]
  const FK = [
    ["O3", "das mittlere O-Atom", "O=O⁺–O⁻: eine Doppel- und eine Einfachbindung, ein freies Elektronenpaar", 6, 2, 3],
    ["O3", "das einfach gebundene äußere O-Atom", "O=O–O: Einfachbindung, drei freie Elektronenpaare", 6, 6, 1],
    ["NH4^+", "N", "vier N–H-Bindungen, kein freies Elektronenpaar", 5, 0, 4],
    ["H3O^+", "O", "drei O–H-Bindungen, ein freies Elektronenpaar", 6, 2, 3],
    ["CO", "C", "|C≡O|: Dreifachbindung, ein freies Elektronenpaar am C", 4, 2, 3],
    ["CO", "O", "|C≡O|: Dreifachbindung, ein freies Elektronenpaar am O", 6, 2, 3],
    ["CN^-", "C", "|C≡N|⁻: Dreifachbindung, ein freies Elektronenpaar am C", 4, 2, 3],
    ["CN^-", "N", "|C≡N|⁻: Dreifachbindung, ein freies Elektronenpaar am N", 5, 2, 3],
    ["NO3^-", "N", "eine N=O-Doppelbindung und zwei N–O-Einfachbindungen, kein freies Paar am N", 5, 0, 4],
    ["NO3^-", "ein einfach gebundenes O-Atom", "N–O-Einfachbindung, drei freie Elektronenpaare", 6, 6, 1],
    ["BF4^-", "B", "vier B–F-Bindungen, kein freies Elektronenpaar", 3, 0, 4],
    ["OH^-", "O", "eine O–H-Bindung, drei freie Elektronenpaare", 6, 6, 1],
    ["NH2^-", "N", "zwei N–H-Bindungen, zwei freie Elektronenpaare", 5, 4, 2],
    ["N2O", "das mittlere N-Atom", "N=N=O (linear): zwei Doppelbindungen, kein freies Paar am mittleren N", 5, 0, 4],
    ["N2O", "das äußere N-Atom", "N=N=O: eine Doppelbindung, zwei freie Elektronenpaare", 5, 4, 2],
    ["HNO3", "N", "eine N=O-Doppelbindung, zwei N–O-Einfachbindungen (eine davon zur OH-Gruppe)", 5, 0, 4],
    ["SO4^2-", "S", "Oktett-Formel mit vier S–O-Einfachbindungen", 6, 0, 4],
    ["CO2", "C", "O=C=O: zwei Doppelbindungen", 4, 0, 4],
    ["H3NBF3", "B", "Addukt H₃N→BF₃: B bindet an drei F und an N", 3, 0, 4],
    ["H3NBF3", "N", "Addukt H₃N→BF₃: N bindet an drei H und an B", 5, 0, 4]
  ];
  CALC.formalCharge = () => {
    const [f, atom, lewis, ve, free, bonds] = pick(FK);
    const fk = ve - free - bonds;
    const name = f === "H3NBF3" ? "H₃N–BF₃" : P(f);
    return {
      prompt: `Welche Formalladung hat ${atom} in ${name}? Lewis-Formel: ${lewis}. (Vorzeichen angeben, z. B. -1)`,
      answer: fk, tolerance: { abs: 0.01 }, unit: "",
      explanation: `Formalladung = Valenzelektronen − nichtbindende Elektronen − Zahl der Bindungen = ${ve} − ${free} − ${bonds} = ${fk > 0 ? "+" : fk < 0 ? "−" : ""}${Math.abs(fk)}. Die Summe aller Formalladungen ergibt die Ladung des Teilchens.${f === "SO4^2-" ? " Schreibt man S=O-Doppelbindungen (Oktettaufweitung), wird die Formalladung am S 0. Welche Formel gilt, hängt von der Vorlesung ab." : ""}`
    };
  };

  // Löslichkeitsprodukte bei 25 °C (Lehrbuchwerte, je nach Quelle leicht verschieden)
  // [Formel, K_L, Kation, Anion, Typ (1 = AB, 2 = AB₂, 3 = A₂B), M in g/mol]
  const KSP = [
    ["AgCl", 1.8e-10, "Ag⁺", "Cl⁻", 1, 143.32], ["AgBr", 5.0e-13, "Ag⁺", "Br⁻", 1, 187.77], ["AgI", 8.5e-17, "Ag⁺", "I⁻", 1, 234.77],
    ["BaSO4", 1.1e-10, "Ba²⁺", "SO₄²⁻", 1, 233.39], ["CaC2O4", 2.3e-9, "Ca²⁺", "C₂O₄²⁻", 1, 128.10],
    ["CaF2", 3.9e-11, "Ca²⁺", "F⁻", 2, 78.07], ["Mg(OH)2", 5.6e-12, "Mg²⁺", "OH⁻", 2, 58.32], ["PbI2", 8.5e-9, "Pb²⁺", "I⁻", 2, 461.0],
    ["Ag2CrO4", 1.1e-12, "Ag⁺", "CrO₄²⁻", 3, 331.73]
  ];
  const SUPX = { "-": "⁻", 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
  const pow10 = (e) => `10${String(e).split("").map((c) => SUPX[c]).join("")}`;
  const sci = (v, d = 2) => { const e = Math.floor(Math.log10(v)); return `${de(v / Math.pow(10, e), d)} · ${pow10(e)}`; };
  const molUnit = (v) => (v >= 1e-3 ? ["mmol/l", 1e3] : v >= 1e-6 ? ["µmol/l", 1e6] : ["nmol/l", 1e9]);
  const kUnit = (t) => (t === 1 ? "mol²/l²" : "mol³/l³");
  CALC.kspSolubility = () => {
    const [f, K, cat, an, t, M] = pick(KSP);
    const kind = t === 1 ? pick(["L", "mass", "common"]) : pick(["L", "mass"]);
    const ks = `K_L(${P(f)}) = ${sci(K)} ${kUnit(t)}`;
    const L = t === 1 ? Math.sqrt(K) : Math.cbrt(K / 4);
    const deriv = t === 1
      ? `K_L = c(${cat}) · c(${an}) = L · L = L² → L = √K_L`
      : t === 2 ? `K_L = c(${cat}) · c(${an})² = L · (2L)² = 4L³ → L = ∛(K_L / 4)` : `K_L = c(${cat})² · c(${an}) = (2L)² · L = 4L³ → L = ∛(K_L / 4)`;
    if (kind === "common") {
      const c = pick([0.1, 0.01, 0.001]);
      const Lc = K / c;
      const [u, s] = molUnit(Lc);
      return {
        prompt: `Wie groß ist die Löslichkeit von ${P(f)} in einer Lösung, die bereits ${de(c)} mol/l ${an} enthält? ${ks}. Gib das Ergebnis in ${u} an.`,
        answer: Lc * s, tolerance: { rel: 0.02 }, unit: u,
        explanation: `Gleichioniger Zusatz: c(${an}) ≈ ${de(c)} mol/l (der gelöste Anteil ist vernachlässigbar). L = c(${cat}) = K_L / c(${an}) = ${sci(K)} / ${de(c)} = ${sci(Lc)} mol/l = ${de(Lc * s, 3)} ${u}. In reinem Wasser wären es ${sci(L)} mol/l: Ein gleichioniger Zusatz senkt die Löslichkeit stark (Grundlage vollständiger Fällungen).`
      };
    }
    if (kind === "mass") {
      const mg = L * M * 1000;
      return {
        prompt: `Wie viel Milligramm ${P(f)} lösen sich in 1 l reinem Wasser? ${ks}, M = ${de(M)} g/mol.`,
        answer: mg, tolerance: { rel: 0.02 }, unit: "mg/l",
        explanation: `${deriv} = ${sci(L)} mol/l. Massenkonzentration = L · M = ${sci(L)} mol/l · ${de(M)} g/mol = ${de(mg, 3)} mg/l.`
      };
    }
    const [u, s] = molUnit(L);
    return {
      prompt: `Berechne die molare Löslichkeit L von ${P(f)} in reinem Wasser. ${ks}. Gib das Ergebnis in ${u} an.`,
      answer: L * s, tolerance: { rel: 0.02 }, unit: u,
      explanation: `${deriv} = ${sci(L)} mol/l = ${de(L * s, 3)} ${u}.${t !== 1 ? " Achtung: Wegen der Stöchiometrie nicht einfach die Wurzel ziehen." : ""}`
    };
  };

  CALC.kspPrecip = () => {
    const sets = [
      ["AgCl", "AgNO₃", "NaCl", 1, 1], ["BaSO4", "BaCl₂", "Na₂SO₄", 1, 1], ["PbI2", "Pb(NO₃)₂", "KI", 1, 2],
      ["CaF2", "CaCl₂", "NaF", 1, 2], ["Ag2CrO4", "AgNO₃", "K₂CrO₄", 2, 1]
    ];
    const [f, s1, s2, x, y] = pick(sets);
    const [, K, cat, an, t] = KSP.find((k) => k[0] === f);
    const c1 = pick([1e-2, 2e-3, 1e-3, 5e-4, 1e-4, 1e-5]), c2 = pick([1e-2, 2e-3, 1e-3, 5e-4, 1e-4, 1e-5]);
    const a = c1 / 2, b = c2 / 2;
    const Q = Math.pow(a, x) * Math.pow(b, y);
    const e = Math.floor(Math.log10(Q));
    const fmt = (c) => (c >= 1e-3 ? de(c, 4) : sci(c));
    return {
      prompt: `Gleiche Volumina ${s1}-Lösung (c = ${fmt(c1)} mol/l) und ${s2}-Lösung (c = ${fmt(c2)} mol/l) werden gemischt. Berechne das Ionenprodukt Q für ${P(f)} und gib die Zahl vor ${pow10(e)} an. K_L = ${sci(K)} ${kUnit(t)}.`,
      answer: Q / Math.pow(10, e), tolerance: { rel: 0.02 }, unit: `· ${pow10(e)} ${kUnit(t)}`,
      explanation: `Beim Mischen gleicher Volumina halbieren sich die Konzentrationen: c(${cat}) = ${fmt(a)} mol/l, c(${an}) = ${fmt(b)} mol/l. Q = ${x === 2 ? `c(${cat})²` : `c(${cat})`} · ${y === 2 ? `c(${an})²` : `c(${an})`} = ${sci(Q)} ${kUnit(t)}. ${Q > K ? `Q > K_L: Es fällt ${P(f)} aus.` : `Q < K_L: Die Lösung ist ungesättigt, es fällt nichts aus.`}`
    };
  };

  // σ- und π-Bindungen zählen: [Name, Formel, σ, π, Hinweis]
  CALC.sigmaPi = () => {
    const M = [
      ["Ethan", "H₃C–CH₃", 7, 0, "6 C–H + 1 C–C, nur Einfachbindungen"],
      ["Ethen", "H₂C=CH₂", 5, 1, "4 C–H + 1 C–C-σ, dazu 1 π in der Doppelbindung"],
      ["Ethin", "HC≡CH", 3, 2, "2 C–H + 1 C–C-σ, die Dreifachbindung enthält 2 π"],
      ["Kohlendioxid", "O=C=O", 2, 2, "jede C=O-Doppelbindung ist 1 σ + 1 π"],
      ["Blausäure", "H–C≡N", 2, 2, "C–H + C–N-σ, C≡N enthält 2 π"],
      ["Stickstoff", "N≡N", 1, 2, "Dreifachbindung = 1 σ + 2 π"],
      ["Formaldehyd", "H₂C=O", 3, 1, "2 C–H + 1 C=O (σ + π)"],
      ["Benzol", "C₆H₆", 12, 3, "6 C–C + 6 C–H σ-Bindungen, 3 π-Bindungen (delokalisiert, 6 π-Elektronen)"],
      ["Essigsäure", "CH₃COOH", 7, 1, "3 C–H, C–C, C=O, C–O, O–H; nur die C=O enthält eine π-Bindung"],
      ["Propen", "H₂C=CH–CH₃", 8, 1, "6 C–H + 2 C–C, eine Doppelbindung"],
      ["Acrylnitril", "H₂C=CH–C≡N", 6, 3, "3 C–H + C=C-σ + C–C + C≡N-σ; π: 1 aus C=C, 2 aus C≡N"],
      ["Harnstoff", "(H₂N)₂C=O", 7, 1, "4 N–H + 2 C–N + 1 C=O, nur C=O hat eine π-Bindung"],
      ["Aceton", "(CH₃)₂C=O", 9, 1, "6 C–H + 2 C–C + 1 C=O"],
      ["Allen", "H₂C=C=CH₂", 6, 2, "4 C–H + 2 C–C-σ, zwei Doppelbindungen (das mittlere C ist sp-hybridisiert)"]
    ];
    const m = pick(M), askPi = Math.random() < 0.5;
    return {
      prompt: `Wie viele ${askPi ? "π" : "σ"}-Bindungen hat ${m[0]} (${m[1]})?`,
      answer: askPi ? m[3] : m[2], tolerance: { abs: 0.01 }, unit: "",
      explanation: `${m[0]}: ${m[2]} σ und ${m[3]} π. ${m[4]}. Regel: jede Bindung enthält genau eine σ-Bindung, eine Doppelbindung zusätzlich 1 π, eine Dreifachbindung 2 π.`
    };
  };

  // Quantenzahlen: Orbitale und Elektronen pro Schale bzw. Unterschale
  CALC.quantum = () => {
    const kind = pick(["shellE", "shellO", "subO", "subE", "lmax"]);
    const n = pick([1, 2, 3, 4]);
    const L = "spdf";
    if (kind === "shellE") return { prompt: `Wie viele Elektronen passen maximal in die Schale mit n = ${n}?`, answer: 2 * n * n, tolerance: { abs: 0.01 }, unit: "", explanation: `Maximal 2n² Elektronen: 2 · ${n}² = ${2 * n * n}. Jedes der n² = ${n * n} Orbitale fasst 2 Elektronen (Pauli-Prinzip).` };
    if (kind === "shellO") return { prompt: `Wie viele Orbitale gibt es in der Schale mit n = ${n}?`, answer: n * n, tolerance: { abs: 0.01 }, unit: "", explanation: `n² Orbitale: ${n}² = ${n * n} (l läuft von 0 bis ${n - 1}, jedes l hat 2l + 1 Orbitale: ${Array.from({ length: n }, (_, l) => 2 * l + 1).join(" + ")}).` };
    if (kind === "lmax") return { prompt: `Welchen größten Wert kann die Nebenquantenzahl l in der Schale n = ${n} annehmen?`, answer: n - 1, tolerance: { abs: 0.01 }, unit: "", explanation: `l = 0 … n − 1, also höchstens ${n - 1} (${L.slice(0, n).split("").join(", ")}-Orbitale).` };
    const l = pick([0, 1, 2, 3]);
    if (kind === "subO") return { prompt: `Wie viele Orbitale hat eine ${L[l]}-Unterschale (l = ${l})?`, answer: 2 * l + 1, tolerance: { abs: 0.01 }, unit: "", explanation: `2l + 1 = ${2 * l + 1} Orbitale, die Magnetquantenzahl m läuft von −${l} bis +${l}.` };
    return { prompt: `Wie viele Elektronen passen maximal in eine ${L[l]}-Unterschale?`, answer: 2 * (2 * l + 1), tolerance: { abs: 0.01 }, unit: "", explanation: `${2 * l + 1} Orbitale × 2 Elektronen = ${2 * (2 * l + 1)}.` };
  };

  T.calc = (topic, spec) => Array.from({ length: spec.count || 5 }, () => () => {
    const gen = CALC[spec.generator];
    if (!gen) throw new Error(`Unbekannter Rechenaufgaben-Typ: ${spec.generator}`);
    return Object.assign({ kind: "numeric" }, gen());
  });

  // ---------- Richtig oder falsch? ----------
  T.truefalse = (topic, spec) => Array.from({ length: spec.count || 4 }, () => () => {
    const chosen = shuffle(spec.statements || []).slice(0, spec.n || 5);
    return {
      kind: "truefalse",
      prompt: spec.prompt || "Richtig oder falsch? Entscheide für jede Aussage.",
      statements: chosen.map((s) => s.s),
      correct: chosen.map((s) => (s.a ? "richtig" : "falsch")),
      why: chosen.map((s) => s.why || ""),
      explanation: ""
    };
  });

  // ---------- Lückentext: "Text mit [[Lücke]]" ----------
  T.cloze = (topic, spec) => (spec.sets || []).map((set) => () => {
    const parts = set.text.split(/\[\[(.+?)\]\]/);
    const correct = parts.filter((_, k) => k % 2 === 1);
    return {
      kind: "cloze",
      prompt: set.prompt || spec.prompt || "Fülle die Lücken.",
      parts, correct,
      choices: shuffle([...new Set(correct.concat(set.distractors || []))]),
      explanation: set.explanation || ""
    };
  });

  // ---------- Sequenzaufgaben mit Texteingabe ----------
  const GCODE = "FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";
  const THREE = { A: "Ala", R: "Arg", N: "Asn", D: "Asp", C: "Cys", Q: "Gln", E: "Glu", G: "Gly", H: "His", I: "Ile", L: "Leu", K: "Lys", M: "Met", F: "Phe", P: "Pro", S: "Ser", T: "Thr", W: "Trp", Y: "Tyr", V: "Val" };
  const ONE = Object.fromEntries(Object.entries(THREE).map(([k, v]) => [v.toLowerCase(), k]));
  const codonOf = (c) => GCODE[16 * "UCAG".indexOf(c[0]) + 4 * "UCAG".indexOf(c[1]) + "UCAG".indexOf(c[2])];
  const randSeq = (n, alph) => Array.from({ length: n }, () => pick(alph.split(""))).join("");
  const COMP = { A: "T", T: "A", G: "C", C: "G", U: "A" };
  const SENSE = (() => { const l = []; for (const a of "UCAG") for (const b of "UCAG") for (const c of "UCAG") { if (codonOf(a + b + c) !== "*" && a + b + c !== "AUG") l.push(a + b + c); } return l; })();

  const SEQ = {};
  SEQ.complement = () => {
    const s = randSeq(randInt(10, 14), "ACGT");
    const c = s.split("").map((b) => COMP[b]).join("");
    return {
      prompt: `Schreibe den komplementären DNA-Strang Base für Base darunter (also 3′→5′): 5′-${s}-3′`,
      answer: c, norm: "seq", unit: "3′→5′", placeholder: "z. B. TACG…",
      explanation: `A paart mit T (2 Wasserstoffbrücken), G mit C (3 Wasserstoffbrücken): 3′-${c}-5′`
    };
  };
  SEQ.transcribe = () => {
    const s = randSeq(randInt(10, 14), "ACGT");
    const m = s.split("").map((b) => ({ A: "U", T: "A", G: "C", C: "G" }[b])).join("");
    return {
      prompt: `Der codogene Strang (Matrize) lautet 3′-${s}-5′. Wie lautet die mRNA (5′→3′)?`,
      answer: m, norm: "seq", unit: "5′→3′", placeholder: "z. B. AUGC…",
      explanation: `Die RNA-Polymerase liest die Matrize 3′→5′ und baut die mRNA 5′→3′ komplementär auf, mit U statt T: 5′-${m}-3′`
    };
  };
  SEQ.translate = () => {
    const body = Array.from({ length: randInt(3, 5) }, () => pick(SENSE));
    const stop = pick(["UAA", "UAG", "UGA"]);
    const pre = randSeq(randInt(1, 3), "CGU").replace(/AUG/g, "");
    const mrna = pre + "AUG" + body.join("") + stop + randSeq(2, "ACGU");
    const pep = "M" + body.map(codonOf).join("");
    return {
      prompt: `Übersetze die mRNA mit dem genetischen Code (Ein- oder Dreibuchstabencode, ab dem Startcodon bis zum Stoppcodon): 5′-${mrna}-3′`,
      answer: pep, norm: "peptide", unit: "", placeholder: "z. B. MAS… oder Met-Ala-Ser…",
      explanation: `Startcodon AUG = Met. ${["AUG"].concat(body).map((c) => `${c} = ${THREE[codonOf(c)]}`).join(", ")}, ${stop} = Stopp. Peptid: ${pep.split("").map((x) => THREE[x]).join("-")} (${pep})`
    };
  };
  SEQ.threeToOne = () => {
    const keys = Object.keys(THREE);
    const pep = Array.from({ length: randInt(4, 6) }, () => pick(keys)).join("");
    return {
      prompt: `Schreibe das Peptid im Einbuchstabencode: ${pep.split("").map((x) => THREE[x]).join("-")}`,
      answer: pep, norm: "peptide", unit: "", placeholder: "z. B. GAS…",
      explanation: `${pep.split("").map((x) => `${THREE[x]} = ${x}`).join(", ")} → ${pep}`
    };
  };
  SEQ.oneToThree = () => {
    const keys = Object.keys(THREE);
    const pep = Array.from({ length: randInt(4, 5) }, () => pick(keys)).join("");
    return {
      prompt: `Schreibe das Peptid im Dreibuchstabencode (mit Bindestrichen): ${pep}`,
      answer: pep, norm: "peptide3", unit: "", placeholder: "z. B. Gly-Ala-Ser…",
      explanation: `${pep.split("").map((x) => `${x} = ${THREE[x]}`).join(", ")} → ${pep.split("").map((x) => THREE[x]).join("-")}`
    };
  };

  T.seq = (topic, spec) => Array.from({ length: spec.count || 4 }, () => () => {
    const gen = SEQ[spec.generator];
    if (!gen) throw new Error(`Unbekannter Sequenz-Typ: ${spec.generator}`);
    return Object.assign({ kind: "text" }, gen());
  });

  // ---------- Reaktionsgleichung ausgleichen ----------
  // sets: [{ left: ["Fe2O3", "Al"], right: [...], coef: [1, 2, 1, 2], prompt?, explanation? }]
  T.balance = (topic, spec) => (spec.sets || []).map((set) => () => ({
    kind: "balance",
    prompt: set.prompt || spec.prompt || "Gleiche die Reaktionsgleichung aus (kleinste ganze Zahlen, 1 darfst du leer lassen).",
    left: set.left, right: set.right, coef: set.coef,
    explanation: set.explanation || ""
  }));

  // ---------- MO-Schema selbst befüllen ----------
  T.mofill = (topic, spec) => (spec.species || []).map((id) => () => {
    const sp = Chem.SPECIES[id];
    return {
      kind: "mo",
      prompt: `Fülle das MO-Schema von ${sp.label}${sp.name ? ` (${sp.name})` : ""} mit ${sp.e} Elektronen und bestimme die Bindungsordnung.`,
      species: id,
      correct: Chem.occupancy(id),
      bo: Chem.analyse(sp.set, Chem.occupancy(id)).order,
      explanation: (() => { const a = Chem.analyse(sp.set, Chem.occupancy(id)); return `${a.bond} bindende, ${a.anti} antibindende Elektronen → BO = ${de(a.order)}. ${sp.label} ist ${a.magnetic}. ${sp.set === "mix" ? "Bei Li₂ bis N₂ liegt π2p wegen der s-p-Mischung unter σ2p." : sp.set === "nomix" ? "Ab O₂ liegt σ2p unter π2p." : ""} Entartete Orbitale werden erst einfach, dann doppelt besetzt (Hundsche Regel).`; })()
    };
  });

  // ---------- Kästchenschema (Atomorbitale) selbst befüllen ----------
  T.aofill = (topic, spec) => (spec.species || []).map((id) => () => {
    const sp = Orb.parseSpecies(id), L = Orb.layout(id);
    const ion = sp.q !== 0;
    const tm = sp.z >= 21 && sp.z <= 30;
    const up = Orb.unpaired(id);
    return {
      kind: "ao",
      prompt: `Fülle das Kästchenschema für ${ion ? `das Ion ${sp.label}` : `ein ${sp.name}-Atom (${sp.label})`} im Grundzustand aus${L.core ? ` (Rumpf [${L.core}] ist vorgegeben)` : ""} und gib die Zahl der ungepaarten Elektronen an.`,
      species: id,
      correct: Orb.correctBoxes(id),
      unpaired: up,
      explanation: `${sp.label}: ${Orb.configText(id)}. ${sp.z === 24 || sp.z === 29 ? "Ausnahme: ein halb bzw. ganz gefülltes 3d-Niveau ist besonders günstig, deshalb wandert ein 4s-Elektron in die 3d-Orbitale. " : ""}${ion && tm ? "Bei Übergangsmetall-Kationen werden zuerst die 4s-Elektronen abgegeben, dann 3d. " : ""}${sp.q < 0 ? "Das Anion hat zusätzliche Elektronen und damit Edelgaskonfiguration. " : ""}Hundsche Regel: entartete Orbitale erst einfach (mit parallelem Spin), dann doppelt besetzen. ${up === 1 ? "1 ungepaartes Elektron" : `${up} ungepaarte Elektronen`}${up ? " (paramagnetisch)" : " (diamagnetisch)"}.`
    };
  });

  // ---------- Namensrätsel (Thema bioelements, braucht js/names.js) ----------
  const NC = () => window.NameChem;
  const namesOf = (topic, spec) => spec.names || topic.names || [];
  const elName = (s) => { const e = NC().element(s); return e ? e.name : s; };
  // bevorzugt zweibuchstabige Symbole (die sind das eigentliche Rätsel)
  const twoFirst = (list, sym) => shuffle(list).sort((a, b) => sym(b).length - sym(a).length);

  T.namespot = (topic, spec) => namesOf(topic, spec)
    .filter((n) => { const d = NC().distinct(n); return d.length >= (spec.min || 5) && d.some((s) => s.length === 2); })
    .map((name) => () => {
      const all = NC().distinct(name), min = spec.min || 5;
      const bio = all.filter((s) => NC().bioItem(topic, s));
      return {
        kind: "spot",
        prompt: `Finde im Namen „${name}“ mindestens ${min} verschiedene Elementsymbole, davon mindestens eins mit zwei Buchstaben.`,
        name, all, min, needTwo: true,
        explanation: `Alle Symbole in „${name}“: ${all.map((s) => `${s} (${elName(s)})`).join(", ")}. Biologisch wichtig davon: ${bio.map((s) => `${s} = ${NC().bioItem(topic, s).name}`).join(", ") || "keins"}.`
      };
    });

  T.namehunt = (topic, spec) => namesOf(topic, spec)
    .filter((n) => (topic.items || []).filter((i) => NC().distinct(n).includes(i.symbol)).length >= 2)
    .map((name) => () => {
      const found = NC().distinct(name);
      const inName = (i) => found.includes(i.symbol);
      const present = twoFirst((topic.items || []).filter(inName), (i) => i.symbol).slice(0, randInt(2, 3));
      // Ablenker: bevorzugt Symbole, deren Anfangsbuchstabe im Namen vorkommt
      const low = name.toLowerCase();
      const absent = shuffle((topic.items || []).filter((i) => !inName(i))).sort((a, b) => (low.includes(b.symbol[0].toLowerCase()) ? 1 : 0) - (low.includes(a.symbol[0].toLowerCase()) ? 1 : 0)).slice(0, 6 - present.length);
      const opts = shuffle(present.concat(absent));
      return {
        kind: "multi",
        prompt: `Welche dieser Elemente stecken mit ihrem Symbol im Namen „${name}“? (Groß- und Kleinschreibung egal, nur innerhalb eines Wortes.) Wähle alle passenden.`,
        options: opts.map((i) => i.name),
        correct: opts.filter(inName).map((i) => i.name),
        explanation: opts.map((i) => `${i.name} = ${i.symbol}: ${inName(i) ? "steckt drin" : "nicht drin"}`).join("; ") + `. Alle Symbole im Namen: ${found.join(", ")}.`
      };
    });

  T.namebio = (topic, spec) => {
    const field = spec.field || "role";
    const usable = (n) => (topic.items || []).filter((i) => i[field] && NC().distinct(n).includes(i.symbol));
    return namesOf(topic, spec).filter((n) => usable(n).length >= 3 && usable(n).some((i) => i.symbol.length === 2)).map((name) => () => {
      const chosen = [];
      for (const it of twoFirst(usable(name), (i) => i.symbol)) {
        if (chosen.length >= (spec.n || 4)) break;
        if (!chosen.some((c) => c[field] === it[field])) chosen.push(it);
      }
      const correct = chosen.map((i) => i[field]);
      const extra = shuffle([...new Set((topic.items || []).map((i) => i[field]).filter((v) => v && !correct.includes(v)))]).slice(0, 2);
      return {
        kind: "match",
        prompt: `Im Namen „${name}“ stecken unter anderem die Symbole ${chosen.map((i) => i.symbol).join(", ")}. ${spec.prompt || ""}`.trim(),
        lefts: chosen.map((i) => ({ text: i.symbol })),
        correct,
        choices: shuffle(correct.concat(extra)),
        explanation: chosen.map((i) => `${i.symbol} = ${i.name}: ${i[field]}`).join(". ") + "."
      };
    });
  };

  function spotEval(q, ans) {
    const uniq = [...new Set(ans)];
    const good = uniq.filter((s) => q.all.includes(s)), bad = uniq.filter((s) => !q.all.includes(s));
    return { good, bad, ok: !bad.length && good.length >= q.min && (!q.needTwo || good.some((s) => s.length === 2)) };
  }

  function aoWrong(q, occ) {
    const L = Orb.layout(q.species), wrong = new Set();
    let k = 0;
    L.subs.forEach((sub) => {
      const n = Orb.CAP[sub[1]] / 2;
      const a = occ.slice(k, k + n).sort().join(), b = q.correct.slice(k, k + n).sort().join();
      if (a !== b) wrong.add(sub);
      k += n;
    });
    return wrong;
  }
  function aoText(id, occ) {
    const L = Orb.layout(id);
    let k = 0;
    const parts = L.subs.map((sub) => { const n = Orb.CAP[sub[1]] / 2; const e = occ.slice(k, k + n).reduce((a, b) => a + b, 0); k += n; return e ? `${sub}${String(e).split("").map((d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).join("")}` : ""; }).filter(Boolean);
    return `${L.core ? `[${L.core}] ` : ""}${parts.join(" ")}`.trim();
  }

  function eqText(q, coefs) {
    const term = (f, c) => `${c && c !== 1 ? c + " " : ""}${Chem.pretty(f)}`;
    const n = q.left.length;
    return `${q.left.map((f, i) => term(f, coefs[i])).join(" + ")} → ${q.right.map((f, i) => term(f, coefs[n + i])).join(" + ")}`;
  }

  function moText(id, occ) {
    const bx = Chem.boxes(Chem.SPECIES[id].set);
    const byKey = {};
    bx.forEach((b, i) => { byKey[b.key] = (byKey[b.key] || 0) + (occ[i] || 0); });
    return Object.entries(byKey).filter(([, n]) => n).map(([k, n]) => `${k}${String(n).split("").map((d) => "⁰¹²³⁴⁵⁶⁷⁸⁹"[d]).join("")}`).join(" ") || "leer";
  }

  // Eingabe einer Sequenz vereinheitlichen
  function normText(q, raw) {
    const s = String(raw || "").trim();
    if (q.norm === "seq") return s.toUpperCase().replace(/[^ACGTU]/g, "");
    if (q.norm === "peptide" || q.norm === "peptide3") {
      const tokens = s.split(/[^A-Za-z]+/).filter(Boolean);
      const allThree = tokens.length > 0 && tokens.every((t) => t.length % 3 === 0 && t.match(/.{3}/g).every((x) => ONE[x.toLowerCase()]));
      // "Met-Ala" oder "MetAla" (gemischte Groß-/Kleinschreibung) → Dreibuchstabencode
      if (allThree && (tokens.length > 1 || /[a-z]/.test(s))) return tokens.join("").match(/.{3}/g).map((x) => ONE[x.toLowerCase()]).join("");
      if (q.norm === "peptide3") return "";
      return s.toUpperCase().replace(/[^A-Z]/g, "").replace(/\*$/, "");
    }
    return s.toLowerCase();
  }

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

    if (q.kind === "truefalse") {
      el.innerHTML = `<div class="tf-list">${q.statements.map((st, i) => `
        <div class="tf-row" data-i="${i}">
          <div class="tf-text">${esc(st)}</div>
          <div class="tf-btns" role="group"><button type="button" data-v="richtig">✓ richtig</button><button type="button" data-v="falsch">✗ falsch</button></div>
        </div>`).join("")}</div>`;
      el.addEventListener("click", (e) => {
        const b = e.target.closest(".tf-btns button");
        if (!b || b.disabled) return;
        b.parentElement.querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
      });
      return () => [...el.querySelectorAll(".tf-row")].map((r) => { const on = r.querySelector("button.on"); return on ? on.dataset.v : ""; });
    }

    if (q.kind === "cloze") {
      let g = 0;
      el.innerHTML = `<div class="cloze">${q.parts.map((p, k) => (k % 2 === 0 ? esc(p) : `<span class="gap">${selectHtml(q.choices, g++).replace('class="task-select"', 'class="task-select inline"')}</span>`)).join("")}</div>`;
      return () => [...el.querySelectorAll(".task-select")].map((s) => s.value);
    }

    if (q.kind === "text") {
      el.innerHTML = `<div class="numeric text-answer"><input type="text" id="num-in" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="${esc(q.placeholder || "Antwort")}"> <span>${esc(q.unit || "")}</span></div>`;
      const inp = el.querySelector("#num-in");
      setTimeout(() => inp.focus(), 0);
      inp.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); ctx.submit(); } });
      return () => inp.value;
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
    if (q.kind === "balance") {
      const n = q.left.length;
      const box = (f, i) => `<span class="eq-term"><input class="coef" data-i="${i}" inputmode="numeric" autocomplete="off" placeholder="1" aria-label="Koeffizient vor ${esc(f)}"><span class="eq-f">${esc(Chem.pretty(f))}</span></span>`;
      el.innerHTML = `<div class="equation">${q.left.map((f, i) => box(f, i)).join('<span class="eq-op">+</span>')}<span class="eq-op arrow">→</span>${q.right.map((f, i) => box(f, n + i)).join('<span class="eq-op">+</span>')}</div>
        <div class="atom-check"><div class="muted small">Bilanz (wird beim Tippen aktualisiert):</div><div class="atom-grid"></div></div>`;
      const inputs = [...el.querySelectorAll(".coef")];
      const species = q.left.concat(q.right).map((f) => Chem.parse(f));
      const read = () => inputs.map((x) => (x.value.trim() === "" ? 1 : Number(x.value.trim())));
      const update = () => {
        const c = read();
        const L = {}, R = {};
        let qL = 0, qR = 0;
        species.forEach((sp, i) => {
          const side = i < n ? L : R;
          const k = isFinite(c[i]) ? c[i] : 0;
          for (const [e, m] of Object.entries(sp.atoms)) side[e] = (side[e] || 0) + m * k;
          if (i < n) qL += sp.charge * k; else qR += sp.charge * k;
        });
        const els = [...new Set(Object.keys(L).concat(Object.keys(R)))];
        const cell = (name, a, b) => `<div class="atom-cell ${a === b ? "ok" : "bad"}"><b>${name}</b><span>${a} | ${b}</span></div>`;
        const chg = (v) => (v > 0 ? "+" + v : v < 0 ? "−" + -v : "0");
        el.querySelector(".atom-grid").innerHTML = els.map((e) => cell(e, L[e] || 0, R[e] || 0)).join("") +
          (species.some((s) => s.charge) ? `<div class="atom-cell ${qL === qR ? "ok" : "bad"}"><b>Ladung</b><span>${chg(qL)} | ${chg(qR)}</span></div>` : "");
      };
      inputs.forEach((x) => x.addEventListener("input", update));
      inputs.forEach((x, k) => x.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (k < inputs.length - 1) inputs[k + 1].focus(); else ctx.submit(); } }));
      setTimeout(() => inputs[0].focus(), 0);
      update();
      return read;
    }

    if (q.kind === "mo") {
      const sp = Chem.SPECIES[q.species];
      const occ = q.correct.map(() => 0);
      el.innerHTML = `<div class="anim-stage mo-stage"></div>
        <p class="muted small">Klicke auf ein MO-Kästchen: leer → ↑ → ↑↓ → leer. <b class="mo-count"></b></p>
        <div class="numeric"><label for="mo-bo">Bindungsordnung</label> <input type="text" inputmode="decimal" id="mo-bo" autocomplete="off" placeholder="z. B. 2,5"></div>`;
      const stage = el.querySelector(".mo-stage");
      const draw = () => {
        stage.innerHTML = Chem.moSvg(q.species, occ, { clickable: !el.dataset.locked, showAtoms: true });
        const total = occ.reduce((a, b) => a + b, 0);
        el.querySelector(".mo-count").textContent = `${total} von ${sp.e} Elektronen verteilt`;
      };
      stage.addEventListener("click", (e) => {
        const g = e.target.closest("[data-box]");
        if (!g || el.dataset.locked) return;
        const i = Number(g.dataset.box);
        occ[i] = (occ[i] + 1) % 3;
        draw();
      });
      stage.addEventListener("keydown", (e) => {
        const g = e.target.closest("[data-box]");
        if (!g || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault(); e.stopPropagation();
        const i = Number(g.dataset.box);
        occ[i] = (occ[i] + 1) % 3;
        draw();
        const again = stage.querySelector(`[data-box="${i}"]`);
        if (again) again.focus();
      });
      el.querySelector("#mo-bo").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); ctx.submit(); } });
      draw();
      return () => ({ occ: occ.slice(), bo: el.querySelector("#mo-bo").value });
    }

    if (q.kind === "ao") {
      const occ = q.correct.map(() => 0);
      el.innerHTML = `<div class="anim-stage mo-stage ao-stage"></div>
        <p class="muted small">Klicke auf ein Kästchen: leer → ↑ → ↑↓ → leer. Die Unterschalen stehen nach steigender Energie (Aufbauprinzip). <b class="mo-count"></b></p>
        <div class="numeric"><label for="ao-up">Ungepaarte Elektronen</label> <input type="text" inputmode="numeric" id="ao-up" autocomplete="off" placeholder="z. B. 2"></div>`;
      const stage = el.querySelector(".ao-stage");
      const draw = () => {
        stage.innerHTML = Orb.aoSvg(q.species, occ, { clickable: !el.dataset.locked });
        el.querySelector(".mo-count").textContent = `${occ.reduce((a, b) => a + b, 0)} Valenzelektronen verteilt`;
      };
      const bump = (i) => { occ[i] = (occ[i] + 1) % 3; draw(); };
      stage.addEventListener("click", (e) => { const g = e.target.closest("[data-box]"); if (g && !el.dataset.locked) bump(Number(g.dataset.box)); });
      stage.addEventListener("keydown", (e) => {
        const g = e.target.closest("[data-box]");
        if (!g || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault(); e.stopPropagation();
        const i = Number(g.dataset.box);
        bump(i);
        const again = stage.querySelector(`[data-box="${i}"]`);
        if (again) again.focus();
      });
      el.querySelector("#ao-up").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); e.stopPropagation(); ctx.submit(); } });
      draw();
      return () => ({ occ: occ.slice(), up: el.querySelector("#ao-up").value });
    }

    if (q.kind === "spot") {
      const L = NC().letters(q.name);
      const groups = new Map(); // Startbuchstabe → Länge 1 oder 2
      el.innerHTML = `<p class="muted small">Tippe einen Buchstaben einmal für ein einbuchstabiges Symbol, ein zweites Mal für ihn und den nächsten Buchstaben, ein drittes Mal zum Entfernen.</p>
        <div class="spot-name spot-play"></div><div class="spot-found"></div>`;
      const row = el.querySelector(".spot-name"), found = el.querySelector(".spot-found");
      const symAt = (i, len) => NC().canon(L.slice(i, i + len).map((x) => x.ch).join(""));
      const draw = () => {
        const cover = new Set();
        groups.forEach((len, i) => { for (let k = 0; k < len; k++) cover.add(i + k); });
        row.innerHTML = NC().lettersHtml(L, (i) => `${cover.has(i) ? "in" : ""} ${groups.has(i) ? "start" : ""}`, (i) => `role="button" tabindex="0" aria-label="Buchstabe ${esc(L[i].ch)}"`);
        const list = [...groups].sort((a, b) => a[0] - b[0]);
        found.innerHTML = list.length
          ? list.map(([i, len]) => `<button type="button" class="ne-chip" data-i="${i}" title="entfernen"><b>${esc(symAt(i, len))}</b> ×</button>`).join("") + `<span class="muted small">${new Set(list.map(([i, len]) => symAt(i, len))).size} markiert</span>`
          : `<span class="muted small">Noch nichts markiert.</span>`;
      };
      const tap = (i) => {
        if (el.dataset.locked) return;
        const cur = groups.get(i);
        if (!cur) groups.set(i, 1);
        else if (cur === 1 && L[i + 1] && L[i + 1].word === L[i].word) groups.set(i, 2);
        else groups.delete(i);
        draw();
      };
      row.addEventListener("click", (e) => { const t = e.target.closest("[data-i]"); if (t) tap(Number(t.dataset.i)); });
      row.addEventListener("keydown", (e) => {
        const t = e.target.closest("[data-i]");
        if (!t || (e.key !== "Enter" && e.key !== " ")) return;
        e.preventDefault(); e.stopPropagation();
        tap(Number(t.dataset.i));
        const again = row.querySelector(`[data-i="${t.dataset.i}"]`);
        if (again) again.focus();
      });
      found.addEventListener("click", (e) => { const b = e.target.closest("[data-i]"); if (b && !el.dataset.locked) { groups.delete(Number(b.dataset.i)); draw(); } });
      draw();
      return () => [...groups].sort((a, b) => a[0] - b[0]).map(([i, len]) => symAt(i, len));
    }

    if (q.kind === "multi") {
      el.innerHTML = `<div class="multi-opts">${q.options.map((o) => `<button type="button" class="multi-opt" aria-pressed="false">${esc(o)}</button>`).join("")}</div>`;
      el.addEventListener("click", (e) => {
        const b = e.target.closest(".multi-opt");
        if (!b || b.disabled) return;
        b.classList.toggle("on");
        b.setAttribute("aria-pressed", b.classList.contains("on"));
      });
      return () => [...el.querySelectorAll(".multi-opt.on")].map((b) => b.textContent);
    }

    return () => null;
  }

  function moCheck(q, occ) {
    const bx = Chem.boxes(Chem.SPECIES[q.species].set);
    const levels = [...new Set(bx.map((b) => b.key))];
    return levels.every((k) => {
      const ids = bx.map((b, i) => i).filter((i) => bx[i].key === k);
      const a = ids.map((i) => occ[i]).sort().join(), b = ids.map((i) => q.correct[i]).sort().join();
      return a === b;
    });
  }

  function balanceOk(q, c) {
    if (!c.every((v) => Number.isInteger(v) && v > 0)) return false;
    return c.every((v, i) => v * q.coef[0] === q.coef[i] * c[0]);
  }

  function check(q, ans) {
    if (q.kind === "order") return ans.every((s, i) => s === q.correct[i]);
    if (q.kind === "match" || q.kind === "label" || q.kind === "truefalse" || q.kind === "cloze") return ans.every((s, i) => s === q.correct[i]);
    if (q.kind === "balance") return balanceOk(q, ans);
    if (q.kind === "mo") { const bo = parseNumber(ans.bo); return moCheck(q, ans.occ) && Math.abs(bo - q.bo) < 0.01; }
    if (q.kind === "ao") return aoWrong(q, ans.occ).size === 0 && parseNumber(ans.up) === q.unpaired;
    if (q.kind === "spot") return spotEval(q, ans).ok;
    if (q.kind === "multi") return ans.length === q.correct.length && ans.every((a) => q.correct.includes(a));
    if (q.kind === "text") return normText(q, ans) === normText(q, q.norm === "peptide3" ? q.answer.split("").map((x) => THREE[x]).join("-") : q.answer);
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
    if (q.kind === "truefalse") {
      el.querySelectorAll(".tf-row").forEach((row, i) => {
        row.querySelectorAll("button").forEach((b) => { b.disabled = true; b.classList.toggle("right", b.dataset.v === q.correct[i]); });
        row.classList.add(ans[i] === q.correct[i] ? "ok" : "bad");
        if (q.why[i]) row.querySelector(".tf-text").insertAdjacentHTML("beforeend", `<div class="why">${esc(q.why[i])}</div>`);
      });
      return;
    }
    if (q.kind === "cloze") {
      el.querySelectorAll(".task-select").forEach((sel, i) => {
        sel.disabled = true;
        const ok = ans[i] === q.correct[i];
        sel.classList.add(ok ? "ok" : "bad");
        if (!ok) sel.insertAdjacentHTML("afterend", `<span class="fix">${esc(q.correct[i])}</span>`);
      });
      return;
    }
    if (q.kind === "balance") {
      const ok = balanceOk(q, ans);
      el.querySelectorAll(".coef").forEach((x, i) => {
        x.disabled = true;
        x.classList.add(ok || ans[i] === q.coef[i] ? "ok" : "bad");
      });
      el.insertAdjacentHTML("beforeend", `<div class="eq-solution">${ok && ans.some((v, i) => v !== q.coef[i]) ? "Stimmt, aber kürzbar: " : "Ausgeglichen: "}${esc(eqText(q, q.coef))}</div>`);
      return;
    }
    if (q.kind === "mo") {
      el.dataset.locked = "1";
      const okOcc = moCheck(q, ans.occ);
      const bo = el.querySelector("#mo-bo");
      bo.disabled = true;
      bo.classList.add(Math.abs(parseNumber(ans.bo) - q.bo) < 0.01 ? "ok" : "bad");
      const stage = el.querySelector(".mo-stage");
      stage.innerHTML = Chem.moSvg(q.species, ans.occ, { showAtoms: true });
      stage.classList.add(okOcc ? "ok" : "bad");
      if (!okOcc) el.insertAdjacentHTML("beforeend", `<div class="small muted" style="margin-top:10px">So ist es richtig:</div><div class="anim-stage mo-stage">${Chem.moSvg(q.species, q.correct, { showAtoms: true })}</div>`);
      return;
    }
    if (q.kind === "ao") {
      el.dataset.locked = "1";
      const wrong = aoWrong(q, ans.occ);
      const up = el.querySelector("#ao-up");
      up.disabled = true;
      up.classList.add(parseNumber(ans.up) === q.unpaired ? "ok" : "bad");
      const stage = el.querySelector(".ao-stage");
      stage.innerHTML = Orb.aoSvg(q.species, ans.occ, { wrong });
      stage.classList.add(wrong.size ? "bad" : "ok");
      if (wrong.size) el.insertAdjacentHTML("beforeend", `<div class="small muted" style="margin-top:10px">So ist es richtig:</div><div class="anim-stage mo-stage">${Orb.aoSvg(q.species, q.correct)}</div>`);
      return;
    }
    if (q.kind === "spot") {
      el.dataset.locked = "1";
      const r = spotEval(q, ans);
      el.querySelector(".spot-play").classList.add(r.ok ? "ok" : "bad");
      el.querySelector(".spot-found").innerHTML = [...new Set(ans)].map((s) => q.all.includes(s)
        ? `<span class="ne-chip ok"><b>${esc(s)}</b> ${esc(elName(s))}</span>`
        : `<span class="ne-chip bad"><b>${esc(s)}</b> kein Element</span>`).join("") || `<span class="muted small">Nichts markiert.</span>`;
      el.insertAdjacentHTML("beforeend", `<div class="small muted" style="margin-top:10px">Alle Symbole im Namen:</div><div class="ne-chips">${q.all.map((s) => `<span class="ne-chip ${ans.includes(s) ? "on" : ""}"><b>${esc(s)}</b> ${esc(elName(s))}</span>`).join("")}</div>`);
      return;
    }
    if (q.kind === "multi") {
      el.querySelectorAll(".multi-opt").forEach((b) => {
        b.disabled = true;
        const should = q.correct.includes(b.textContent), on = b.classList.contains("on");
        b.classList.add(should === on ? "ok" : "bad");
        if (should) b.classList.add("right");
      });
      return;
    }
    if (q.kind === "numeric" || q.kind === "text") {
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
    if (q.kind === "truefalse") return ans.map((a, i) => `${i + 1}: ${a || "–"}`).join("; ");
    if (q.kind === "cloze") return ans.map((a) => a || "–").join(", ");
    if (q.kind === "text") return ans || "–";
    if (q.kind === "balance") return eqText(q, ans);
    if (q.kind === "mo") return `${moText(q.species, ans.occ)}; BO ${ans.bo || "–"}`;
    if (q.kind === "ao") return `${aoText(q.species, ans.occ)}; ungepaart ${ans.up || "–"}`;
    if (q.kind === "spot" || q.kind === "multi") return ans.join(", ") || "–";
    return String(ans);
  }

  function correctText(q) {
    if (q.kind === "order") return q.correct.join(" → ");
    if (q.kind === "match") return q.lefts.map((l, i) => `${l.text} = ${q.correct[i]}`).join("; ");
    if (q.kind === "label") return q.correct.map((c, i) => `${i + 1} = ${c}`).join("; ");
    if (q.kind === "numeric") return `${de(q.answer, 3)} ${q.unit || ""}`.trim();
    if (q.kind === "truefalse") return q.correct.map((c, i) => `${i + 1}: ${c}`).join("; ");
    if (q.kind === "cloze") return q.correct.join(", ");
    if (q.kind === "balance") return eqText(q, q.coef);
    if (q.kind === "mo") return `${moText(q.species, q.correct)}; Bindungsordnung ${de(q.bo)}`;
    if (q.kind === "ao") return `${Orb.configText(q.species)}; ${q.unpaired} ungepaart`;
    if (q.kind === "spot") return `mindestens ${q.min} aus: ${q.all.join(", ")}`;
    if (q.kind === "multi") return q.correct.join(", ");
    if (q.kind === "text") return q.norm === "peptide3" ? q.answer.split("").map((x) => THREE[x]).join("-") : q.norm === "peptide" ? `${q.answer} (${q.answer.split("").map((x) => THREE[x]).join("-")})` : q.answer;
    return "";
  }

  function score(q, ans) {
    if (q.kind === "match" || q.kind === "label" || q.kind === "order" || q.kind === "truefalse" || q.kind === "cloze") {
      const right = ans.filter((s, i) => s === q.correct[i]).length;
      return `${right} von ${q.correct.length} richtig`;
    }
    if (q.kind === "spot") { const r = spotEval(q, ans); return `${r.good.length} von mindestens ${q.min} Symbolen gefunden${r.bad.length ? `, ${r.bad.length} falsch` : ""}`; }
    if (q.kind === "multi") { const right = q.options.filter((o) => q.correct.includes(o) === ans.includes(o)).length; return `${right} von ${q.options.length} richtig eingeordnet`; }
    return "";
  }

  // Rechenaufgaben, die ohne Papier und Taschenrechner gehen (kleine ganze Zahlen).
  // Alle anderen Rechenaufgaben lässt der Modus „Ohne Rechnen“ weg.
  const MENTAL = new Set(["bondOrder", "unpaired", "oxNumber", "valenceElectrons", "formalCharge", "sigmaPi", "quantum"]);
  const needsPaper = (spec) => !!spec && spec.type === "calc" && !MENTAL.has(spec.generator);

  window.Tasks = { makers, render, check, reveal, answerText, correctText, score, parseNumber, needsPaper };
})();
