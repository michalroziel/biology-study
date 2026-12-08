/* Periodensystem: Daten aller 118 Elemente, Elektronenkonfiguration
 * und Infos zu den fürs Pharmaziestudium wichtigen Elementen.
 * Massen: gerundete Standard-Atommassen (IUPAC), [ ] = langlebigstes Isotop.
 * EN: Elektronegativität nach Pauling. */
(function () {
  "use strict";

  // Z, Symbol, Name, Masse, Kategorie, EN
  // Kategorien: am Alkalimetall, ae Erdalkalimetall, tm Übergangsmetall, pm Metall (Hauptgruppe),
  // ml Halbmetall, nm Nichtmetall, ha Halogen, ng Edelgas, la Lanthanoid, ac Actinoid
  const RAW = `1|H|Wasserstoff|1,008|nm|2,20
2|He|Helium|4,003|ng|
3|Li|Lithium|6,94|am|0,98
4|Be|Beryllium|9,012|ae|1,57
5|B|Bor|10,81|ml|2,04
6|C|Kohlenstoff|12,011|nm|2,55
7|N|Stickstoff|14,007|nm|3,04
8|O|Sauerstoff|15,999|nm|3,44
9|F|Fluor|18,998|ha|3,98
10|Ne|Neon|20,180|ng|
11|Na|Natrium|22,990|am|0,93
12|Mg|Magnesium|24,305|ae|1,31
13|Al|Aluminium|26,982|pm|1,61
14|Si|Silicium|28,085|ml|1,90
15|P|Phosphor|30,974|nm|2,19
16|S|Schwefel|32,06|nm|2,58
17|Cl|Chlor|35,45|ha|3,16
18|Ar|Argon|39,95|ng|
19|K|Kalium|39,098|am|0,82
20|Ca|Calcium|40,078|ae|1,00
21|Sc|Scandium|44,956|tm|1,36
22|Ti|Titan|47,867|tm|1,54
23|V|Vanadium|50,942|tm|1,63
24|Cr|Chrom|51,996|tm|1,66
25|Mn|Mangan|54,938|tm|1,55
26|Fe|Eisen|55,845|tm|1,83
27|Co|Cobalt|58,933|tm|1,88
28|Ni|Nickel|58,693|tm|1,91
29|Cu|Kupfer|63,546|tm|1,90
30|Zn|Zink|65,38|tm|1,65
31|Ga|Gallium|69,723|pm|1,81
32|Ge|Germanium|72,630|ml|2,01
33|As|Arsen|74,922|ml|2,18
34|Se|Selen|78,971|nm|2,55
35|Br|Brom|79,904|ha|2,96
36|Kr|Krypton|83,798|ng|3,00
37|Rb|Rubidium|85,468|am|0,82
38|Sr|Strontium|87,62|ae|0,95
39|Y|Yttrium|88,906|tm|1,22
40|Zr|Zirconium|91,224|tm|1,33
41|Nb|Niob|92,906|tm|1,6
42|Mo|Molybdän|95,95|tm|2,16
43|Tc|Technetium|[98]|tm|1,9
44|Ru|Ruthenium|101,07|tm|2,2
45|Rh|Rhodium|102,91|tm|2,28
46|Pd|Palladium|106,42|tm|2,20
47|Ag|Silber|107,87|tm|1,93
48|Cd|Cadmium|112,41|tm|1,69
49|In|Indium|114,82|pm|1,78
50|Sn|Zinn|118,71|pm|1,96
51|Sb|Antimon|121,76|ml|2,05
52|Te|Tellur|127,60|ml|2,1
53|I|Iod|126,90|ha|2,66
54|Xe|Xenon|131,29|ng|2,6
55|Cs|Caesium|132,91|am|0,79
56|Ba|Barium|137,33|ae|0,89
57|La|Lanthan|138,91|la|1,10
58|Ce|Cer|140,12|la|1,12
59|Pr|Praseodym|140,91|la|1,13
60|Nd|Neodym|144,24|la|1,14
61|Pm|Promethium|[145]|la|
62|Sm|Samarium|150,36|la|1,17
63|Eu|Europium|151,96|la|
64|Gd|Gadolinium|157,25|la|1,20
65|Tb|Terbium|158,93|la|
66|Dy|Dysprosium|162,50|la|1,22
67|Ho|Holmium|164,93|la|1,23
68|Er|Erbium|167,26|la|1,24
69|Tm|Thulium|168,93|la|1,25
70|Yb|Ytterbium|173,05|la|
71|Lu|Lutetium|174,97|la|1,27
72|Hf|Hafnium|178,49|tm|1,3
73|Ta|Tantal|180,95|tm|1,5
74|W|Wolfram|183,84|tm|2,36
75|Re|Rhenium|186,21|tm|1,9
76|Os|Osmium|190,23|tm|2,2
77|Ir|Iridium|192,22|tm|2,20
78|Pt|Platin|195,08|tm|2,28
79|Au|Gold|196,97|tm|2,54
80|Hg|Quecksilber|200,59|tm|2,00
81|Tl|Thallium|204,38|pm|1,62
82|Pb|Blei|207,2|pm|2,33
83|Bi|Bismut|208,98|pm|2,02
84|Po|Polonium|[209]|pm|2,0
85|At|Astat|[210]|ha|2,2
86|Rn|Radon|[222]|ng|2,2
87|Fr|Francium|[223]|am|0,7
88|Ra|Radium|[226]|ae|0,9
89|Ac|Actinium|[227]|ac|1,1
90|Th|Thorium|232,04|ac|1,3
91|Pa|Protactinium|231,04|ac|1,5
92|U|Uran|238,03|ac|1,38
93|Np|Neptunium|[237]|ac|1,36
94|Pu|Plutonium|[244]|ac|1,28
95|Am|Americium|[243]|ac|1,13
96|Cm|Curium|[247]|ac|1,28
97|Bk|Berkelium|[247]|ac|1,3
98|Cf|Californium|[251]|ac|1,3
99|Es|Einsteinium|[252]|ac|1,3
100|Fm|Fermium|[257]|ac|1,3
101|Md|Mendelevium|[258]|ac|1,3
102|No|Nobelium|[259]|ac|1,3
103|Lr|Lawrencium|[266]|ac|
104|Rf|Rutherfordium|[267]|tm|
105|Db|Dubnium|[268]|tm|
106|Sg|Seaborgium|[269]|tm|
107|Bh|Bohrium|[270]|tm|
108|Hs|Hassium|[269]|tm|
109|Mt|Meitnerium|[278]|tm|
110|Ds|Darmstadtium|[281]|tm|
111|Rg|Roentgenium|[282]|tm|
112|Cn|Copernicium|[285]|tm|
113|Nh|Nihonium|[286]|pm|
114|Fl|Flerovium|[289]|pm|
115|Mc|Moscovium|[290]|pm|
116|Lv|Livermorium|[293]|pm|
117|Ts|Tenness|[294]|ha|
118|Og|Oganesson|[294]|ng|`;

  const CATEGORIES = {
    am: "Alkalimetall", ae: "Erdalkalimetall", tm: "Übergangsmetall", pm: "Metall (Hauptgruppe)",
    ml: "Halbmetall", nm: "Nichtmetall", ha: "Halogen", ng: "Edelgas", la: "Lanthanoid", ac: "Actinoid"
  };

  // Wichtige Elemente: typische Oxidationsstufen und was man fürs Studium wissen sollte
  const INFO = {
    H: ["−I, +I", "Häufigstes Element im Universum. H⁺ bzw. H₃O⁺ bestimmt den pH-Wert. Isotope: Protium, Deuterium, Tritium."],
    He: ["0", "Edelgas; flüssiges Helium kühlt die supraleitenden Magnete von NMR- und MRT-Geräten."],
    Li: ["+I", "Lithiumsalze (z. B. Li₂CO₃) sind Phasenprophylaktika bei bipolarer Störung, mit enger therapeutischer Breite (Spiegelkontrolle)."],
    B: ["+III", "Borsäure B(OH)₃ ist eine Lewis-Säure (nimmt OH⁻ auf), keine Brønsted-Säure."],
    C: ["−IV … +IV", "Grundgerüst aller organischen Verbindungen. Modifikationen: Graphit (sp², leitet), Diamant (sp³, sehr hart), Fullerene. Aktivkohle als Adsorbens bei Vergiftungen."],
    N: ["−III … +V", "N₂ ist wegen der Dreifachbindung sehr reaktionsträge. NH₃ (Haber-Bosch), NO als Botenstoff (Gefäßerweiterung, Nitrate wie Glyceroltrinitrat)."],
    O: ["−II (−I in Peroxiden)", "Zweithöchste Elektronegativität. O₂ ist paramagnetisch (zwei ungepaarte Elektronen, MO-Schema). O₃ (Ozon) ist ein starkes Oxidationsmittel."],
    F: ["−I", "Elektronegativstes Element. Fluorid härtet Zahnschmelz (Fluorapatit); C–F-Bindungen machen viele Arzneistoffe metabolisch stabiler."],
    Na: ["+I", "Wichtigstes extrazelluläres Kation (Na⁺/K⁺-ATPase). Isotonische Kochsalzlösung: 0,9 % NaCl."],
    Mg: ["+II", "Zentralatom im Chlorophyll, Cofaktor vieler Enzyme (z. B. mit ATP). MgSO₄ wirkt abführend (Bittersalz)."],
    Al: ["+III", "Amphoter. Al(OH)₃ als Antazidum; Aluminiumsalze als Adjuvans in Impfstoffen. Thermit: Al reduziert Fe₂O₃."],
    Si: ["+IV", "Silicate und SiO₂ (Kieselgel als stationäre Phase in der DC/Säulenchromatographie)."],
    P: ["−III, +III, +V", "Weißer P (P₄, selbstentzündlich, giftig) und roter P. Phosphat in DNA, ATP und Knochen; Phosphatpuffer."],
    S: ["−II … +VI", "In Cystein/Methionin (Disulfidbrücken). H₂SO₄ aus dem Kontaktverfahren. Schwefel in Dermatika."],
    Cl: ["−I … +VII", "Cl⁻ ist das wichtigste extrazelluläre Anion; HCl im Magen. Cl₂ und Hypochlorit zur Desinfektion."],
    K: ["+I", "Wichtigstes intrazelluläres Kation. Hypo- und Hyperkaliämie stören die Herzerregung."],
    Ca: ["+II", "Knochen (Hydroxylapatit), Signalübertragung, Muskelkontraktion, Blutgerinnung. Ca²⁺ komplexiert Tetracycline."],
    Cr: ["+III, +VI", "Cr(VI) (Chromat, Dichromat) ist giftig und krebserregend, Cr(III) ist das stabilere Ion. Dichromat als Oxidationsmittel."],
    Mn: ["+II, +IV, +VII", "Permanganat MnO₄⁻ (violett) ist ein starkes Oxidationsmittel (Manganometrie); im Sauren entsteht Mn²⁺."],
    Fe: ["+II, +III", "Zentralatom im Häm (Hämoglobin, Cytochrome). Eisenmangelanämie; Fe²⁺-Präparate werden besser resorbiert als Fe³⁺."],
    Co: ["+II, +III", "Zentralatom von Vitamin B₁₂ (Cobalamin)."],
    Cu: ["+I, +II", "Cofaktor z. B. der Cytochrom-c-Oxidase. Cu²⁺ in der Fehling- und Biuret-Probe. Kupferspeicherkrankheit: Morbus Wilson."],
    Zn: ["+II", "Cofaktor vieler Enzyme (Carboanhydrase, Zinkfinger). ZnO in Wundsalben und Zinkpaste."],
    Se: ["−II, +IV, +VI", "Im Selenocystein (21. Aminosäure) der Glutathionperoxidase."],
    Br: ["−I, +I, +V", "Einziges bei Raumtemperatur flüssiges Nichtmetall (rotbraun). Bromid wurde früher als Sedativum genutzt."],
    Kr: ["0", "Edelgas."],
    Sr: ["+II", "Strontiumranelat wurde gegen Osteoporose eingesetzt."],
    Mo: ["+IV, +VI", "Cofaktor der Xanthinoxidase (Harnsäurebildung)."],
    Tc: ["+VII u. a.", "⁹⁹ᵐTc ist das wichtigste Radionuklid der nuklearmedizinischen Diagnostik (Szintigraphie)."],
    Ag: ["+I", "Ag⁺ wirkt antimikrobiell (Silbersulfadiazin). AgNO₃ zum Nachweis von Halogeniden (AgCl weiß, AgBr gelblich, AgI gelb)."],
    Sn: ["+II, +IV", "Zinn(II)-chlorid als Reduktionsmittel. Zinnfluorid in Zahnpasta."],
    I: ["−I … +VII", "Für die Schilddrüsenhormone T₃/T₄ nötig. Iodtinktur und Povidon-Iod zur Desinfektion. Iod-Stärke-Reaktion (blau)."],
    Xe: ["0, +II … +VIII", "Edelgas, das echte Verbindungen bildet (XeF₂, XeF₄). Xenon wirkt narkotisch."],
    Ba: ["+II", "Ba²⁺ ist giftig, schwerlösliches BaSO₄ dient trotzdem als Röntgenkontrastmittel. Sulfatnachweis mit Ba²⁺."],
    Gd: ["+III", "Gd³⁺-Komplexe (Chelate) sind Kontrastmittel in der MRT (7 ungepaarte f-Elektronen, stark paramagnetisch)."],
    Pt: ["+II, +IV", "Cisplatin [PtCl₂(NH₃)₂] ist ein Zytostatikum (quervernetzt DNA). Platin als Katalysator (Ostwald-Verfahren)."],
    Au: ["+I, +III", "Edelmetall, löst sich nur in Königswasser (als [AuCl₄]⁻). Goldverbindungen (Auranofin) früher gegen Rheuma."],
    Hg: ["+I, +II", "Einziges bei Raumtemperatur flüssiges Metall. Giftig (Minamata). Früher in Thiomersal und Amalgam."],
    Pb: ["+II, +IV", "Giftig: Blei hemmt die Hämsynthese (δ-ALA-Dehydratase)."],
    Bi: ["+III", "Bismutsalze zur Eradikation von Helicobacter pylori und als Wundmittel."],
    Rn: ["0", "Radioaktives Edelgas, entsteht aus Radium; häufigste natürliche Strahlenbelastung."],
    U: ["+IV, +VI", "Kernbrennstoff (²³⁵U)."]
  };

  // Abweichungen von der Madelung-Regel (Valenzschale, nach Edelgasrumpf)
  const EXCEPTIONS = {
    24: "3d⁵ 4s¹", 29: "3d¹⁰ 4s¹", 41: "4d⁴ 5s¹", 42: "4d⁵ 5s¹", 44: "4d⁷ 5s¹", 45: "4d⁸ 5s¹",
    46: "4d¹⁰", 47: "4d¹⁰ 5s¹", 57: "5d¹ 6s²", 58: "4f¹ 5d¹ 6s²", 64: "4f⁷ 5d¹ 6s²",
    78: "4f¹⁴ 5d⁹ 6s¹", 79: "4f¹⁴ 5d¹⁰ 6s¹", 89: "6d¹ 7s²", 90: "6d² 7s²", 91: "5f² 6d¹ 7s²",
    92: "5f³ 6d¹ 7s²", 93: "5f⁴ 6d¹ 7s²", 96: "5f⁷ 6d¹ 7s²", 103: "5f¹⁴ 7s² 7p¹"
  };

  const SUP = { 0: "⁰", 1: "¹", 2: "²", 3: "³", 4: "⁴", 5: "⁵", 6: "⁶", 7: "⁷", 8: "⁸", 9: "⁹" };
  const sup = (n) => String(n).split("").map((d) => SUP[d]).join("");
  const NOBLE = [[2, "He"], [10, "Ne"], [18, "Ar"], [36, "Kr"], [54, "Xe"], [86, "Rn"]];
  const ORDER = ["1s", "2s", "2p", "3s", "3p", "4s", "3d", "4p", "5s", "4d", "5p", "6s", "4f", "5d", "6p", "7s", "5f", "6d", "7p"];
  const CAP = { s: 2, p: 6, d: 10, f: 14 };

  function fill(z) {
    const occ = {};
    let left = z;
    for (const o of ORDER) {
      if (!left) break;
      const n = Math.min(CAP[o[1]], left);
      occ[o] = n;
      left -= n;
    }
    return occ;
  }

  function config(z) {
    if (z > 103) return null;
    let core = null;
    for (const [nz, sym] of NOBLE) if (nz < z) core = [nz, sym];
    if (EXCEPTIONS[z]) return `${core ? `[${core[1]}] ` : ""}${EXCEPTIONS[z]}`;
    const all = fill(z);
    const coreOcc = core ? fill(core[0]) : {};
    const lval = { s: 0, p: 1, d: 2, f: 3 };
    const parts = Object.keys(all)
      .filter((o) => all[o] !== (coreOcc[o] || 0) || !(o in coreOcc))
      .filter((o) => all[o] > 0)
      .sort((a, b) => (Number(a[0]) - Number(b[0])) || (lval[a[1]] - lval[b[1]]))
      .map((o) => `${o}${sup(all[o])}`);
    return `${core ? `[${core[1]}] ` : ""}${parts.join(" ")}`;
  }

  // Platz im Raster: Reihe 1–7, Lanthanoide/Actinoide in Reihe 9/10
  function position(z) {
    if (z === 1) return [1, 1];
    if (z === 2) return [1, 18];
    const periods = [[3, 10, 2], [11, 18, 3]];
    for (const [a, b, p] of periods) {
      if (z >= a && z <= b) return [p, z - a < 2 ? z - a + 1 : z - a + 11];
    }
    if (z <= 36) return [4, z - 18];
    if (z <= 54) return [5, z - 36];
    if (z <= 56) return [6, z - 54];
    if (z >= 57 && z <= 71) return [9, z - 57 + 3];
    if (z <= 86) return [6, z - 68];
    if (z <= 88) return [7, z - 86];
    if (z >= 89 && z <= 103) return [10, z - 89 + 3];
    return [7, z - 100];
  }

  const ELEMENTS = RAW.split("\n").map((line) => {
    const [z, symbol, name, mass, cat, en] = line.split("|");
    const Z = Number(z);
    const [row, col] = position(Z);
    const info = INFO[symbol];
    return {
      z: Z, symbol, name, mass, cat, catName: CATEGORIES[cat], en: en || null,
      row, col, period: row > 7 ? row - 3 : row, group: row > 7 ? 3 : col,
      ox: info ? info[0] : null, note: info ? info[1] : null, important: !!info
    };
  });

  window.Periodic = { ELEMENTS, CATEGORIES, config, bySymbol: (s) => ELEMENTS.find((e) => e.symbol === s), byZ: (z) => ELEMENTS[z - 1] };
})();
