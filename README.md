# biology-study

Statische Übungsseite fürs Pharmaziestudium (reines HTML/CSS/JS, kein Build-Schritt), gedacht für GitHub Pages.
Erstes Thema: die 20 proteinogenen Aminosäuren.

## Lokal starten

Die Seite lädt ihre Fragen per `fetch`, deshalb braucht sie einen kleinen Webserver (Doppelklick auf `index.html` reicht nicht):

```bash
python3 -m http.server 8000
# dann http://localhost:8000 öffnen
```

## Auf GitHub Pages veröffentlichen

Repository → Settings → Pages → Source: „Deploy from a branch“, Branch `main`, Ordner `/ (root)`.
Die Seite ist danach unter `https://<github-name>.github.io/biology-study/` erreichbar.

## Aufbau

```
index.html            Einstieg
css/style.css         Aussehen (hell/dunkel automatisch)
js/app.js             Quiz-Engine
js/structure.js       zeichnet Aminosäuren im Lehrbuchstil (Zwitterion, Seitenkette im Kasten)
js/cell.js            schematische Tier- und Pflanzenzelle, markiert ein Organell
js/animations.js      Animationen: PCR-Zyklus, Gelelektrophorese, „Zelle erkunden“
js/tasks.js           interaktive Aufgaben: Reihenfolge, Zuordnen, Beschriften, Rechnen
data/topics.json      Liste aller Themen
data/amino-acids.json        Aminosäuren
data/organelles.json         Zellorganellen
data/molecular-biology.json  PCR, Agarose-Gel, SDS-PAGE
data/lab-math.json           Laborrechnen (nur Rechenaufgaben und Wissensfragen)
```

## Neues Thema hinzufügen

1. Neue Datei `data/<thema>.json` anlegen (Vorlage: `amino-acids.json`).
2. In `data/topics.json` einen Eintrag mit `id`, `title`, `description` und `file` ergänzen. Optional: `icon` (Emoji), `color` (Akzentfarbe des Themas) und `short` (kurzer Name für die Navigation).

Eine Themen-Datei hat vier Teile:

- **`items`**: die Fakten, ein Objekt pro Eintrag (z. B. pro Aminosäure). Die Felder sind frei wählbar; `name` wird für Erklärungen genutzt, `note` erscheint als Erklärung nach der Antwort.
- **`fields`**: Anzeigenamen der Felder, bestimmt auch die Spalten der Übersichtstabelle.
- **`questionTypes`**: Vorlagen, aus denen automatisch Multiple-Choice-Fragen entstehen.
  - `prompt`: Fragetext, `{feld}` wird durch den Wert des Eintrags ersetzt.
  - `answer`: Feld mit der richtigen Antwort. Falsche Antworten werden aus anderen Einträgen gezogen.
  - `allOptions: true`: alle vorkommenden Werte als Optionen anbieten (gut für Kategorien wie „essentiell / nicht essentiell“).
  - `show`: Feld, das zusätzlich angezeigt wird (z. B. eine Struktur).
- **`questions`** (optional): frei formulierte Fragen mit `prompt`, `options`, `answer` und `explanation`.

- **`visualFields`** (optional): Felder, die als Bild gezeichnet werden, mit dem Namen des Zeichners, z. B. `{ "structure": "amino" }` oder `{ "cell": "cell" }`. Solche Felder können in `show` (Bild in der Frage) oder `answer` (Bilder als Antworten) stehen.
- **`explain`** (optional): Vorlage für die Erklärung nach einer Antwort, z. B. `"{name}: {function}."`.
- **`preferSame`** in einem Fragetyp (optional): falsche Antworten bevorzugt aus Einträgen mit gleichem Wert in diesem Feld ziehen (z. B. `"method"`, damit PCR-Begriffe mit PCR-Begriffen verglichen werden).
- **`animations`** (optional): Liste von Animationen, die auf der Themenseite erscheinen. Jede hat `id`, `title`, `description`, `type` und `options`. Typen: `pcr`, `gel`, `cellExplorer`, `secretory` (sekretorischer Weg), `phCharge` (Ladung je nach pH, Gruppen mit pKa in den Optionen), `peptide` (Peptidbindung, Paare in den Optionen) und `translation` (Start-mRNA in den Optionen). Beim Typ `gel` stehen die Spuren mit ihren Banden in den Optionen, siehe `molecular-biology.json`.

Das alte Feld `structureFields: ["structure"]` funktioniert weiter und bedeutet dasselbe wie `visualFields: { "structure": "amino" }`.

## Zellskizze (Feld `cell`)

`{ "diagram": "tier" | "pflanze", "part": "<id>" }`. Mögliche Teile: `membran`, `zellwand`, `kern`, `nucleolus`, `rer`, `ser`, `golgi`, `mito`, `chloro`, `lyso`, `perox`, `ribo`, `zentriol`, `vakuole`. Die Tierzelle hat keine Zellwand, Vakuole und Chloroplasten; die Pflanzenzelle keine Lysosomen und Zentriolen.

## Strukturformeln (Feld `structure`)

Das Rückgrat (H, H₃N⁺, α-C, COO⁻) zeichnet `js/structure.js` immer gleich. Pro Aminosäure steht nur die Seitenkette in der JSON-Datei:

```json
"structure": {
  "atoms": [[0, 1.3, "C|H2"], [0, 2.55, "C|H"], [-0.9, 3.6, "C|H3"], [0.9, 3.6, "C|H3"]],
  "bonds": [[0, 1], [1, 2], [2, 3], [2, 4]]
}
```

- `atoms`: `[x, y, Beschriftung]` in Bindungslängen, y zeigt nach unten. Das α-C liegt bei (0, 0). Das erste Atom hat Index 1, Index 0 ist das α-C und `"N"` das Amino-N.
- Beschriftung: `"Vorsilbe|Atom|Nachsilbe"`, z. B. `"H3|C|"` (H₃C) oder `"C|H2"` (CH₂). Ziffern werden tiefgestellt, `+` und `−` hochgestellt. Leere Beschriftung `""` = Ringecke ohne Text.
- `bonds`: `[a, b]` Einfachbindung, `[a, b, 2]` Doppelbindung, `[a, b, "i", cx, cy]` Ring-Doppelbindung mit Innenlinie Richtung Ringmitte (cx, cy).
- `nLabel` (optional) ersetzt die Beschriftung des Amino-N, z. B. `"H2|N|+"` bei Prolin.

## Interaktive Aufgaben (`tasks`)

Jede Aufgabe erscheint auf der Themenseite unter „Interaktive Aufgaben“ als eigener Haken.

- **`order`**: Schritte sortieren. `sets` ist eine Liste von `{ "prompt", "steps": [...], "explanation" }`, die Schritte stehen in der richtigen Reihenfolge.
- **`match`**: zuordnen. Entweder feste Paare (`sets` mit `pairs: [["links", "rechts"], ...]`) oder zufällig aus den Einträgen: `fromItems: { "left": "name", "right": "one", "n": 5 }`.
  - `allChoices: true`: alle vorkommenden Werte als Auswahl, also Einsortieren in Gruppen.
  - `groupBy: "method"`: alle Einträge einer Runde aus derselben Gruppe.
  - `leftVisual: true`: links steht ein Bild (z. B. Strukturformel).
- **`label`**: Zellskizze mit nummerierten Markierungen beschriften (`diagram`: `tier` oder `pflanze`, `n` Markierungen).
- **`calc`**: Rechenaufgaben mit Zufallszahlen. `generator`: `pcrCopies`, `dilution`, `tmWallace`, `a260`, `molarity`, `proteinMass`, `gelSize`, `sdsMass`. Neue Generatoren kommen in `js/tasks.js` (Objekt `CALC`).

`count` legt fest, wie viele Aufgaben pro Durchlauf erzeugt werden.
