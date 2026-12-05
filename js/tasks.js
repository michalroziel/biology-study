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
    return () => null;
  }

  function check(q, ans) {
    if (q.kind === "order") return ans.every((s, i) => s === q.correct[i]);
    if (q.kind === "match" || q.kind === "label" || q.kind === "truefalse" || q.kind === "cloze") return ans.every((s, i) => s === q.correct[i]);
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
    return String(ans);
  }

  function correctText(q) {
    if (q.kind === "order") return q.correct.join(" → ");
    if (q.kind === "match") return q.lefts.map((l, i) => `${l.text} = ${q.correct[i]}`).join("; ");
    if (q.kind === "label") return q.correct.map((c, i) => `${i + 1} = ${c}`).join("; ");
    if (q.kind === "numeric") return `${de(q.answer, 3)} ${q.unit || ""}`.trim();
    if (q.kind === "truefalse") return q.correct.map((c, i) => `${i + 1}: ${c}`).join("; ");
    if (q.kind === "cloze") return q.correct.join(", ");
    if (q.kind === "text") return q.norm === "peptide3" ? q.answer.split("").map((x) => THREE[x]).join("-") : q.norm === "peptide" ? `${q.answer} (${q.answer.split("").map((x) => THREE[x]).join("-")})` : q.answer;
    return "";
  }

  function score(q, ans) {
    if (q.kind === "match" || q.kind === "label" || q.kind === "order" || q.kind === "truefalse" || q.kind === "cloze") {
      const right = ans.filter((s, i) => s === q.correct[i]).length;
      return `${right} von ${q.correct.length} richtig`;
    }
    return "";
  }

  window.Tasks = { makers, render, check, reveal, answerText, correctText, score, parseNumber };
})();
