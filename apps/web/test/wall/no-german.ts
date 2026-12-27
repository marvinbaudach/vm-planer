/**
 * Words that only German uses. Words both languages share («Render», «Layout», brand names) are
 * not on the list.
 */
const GERMAN_WORDS: readonly string[] = [
  "Bereich",
  "Rahmen",
  "Skizze",
  "Aufbau",
  "Möbel",
  "Stange",
  "Kleiderstange",
  "Puppe",
  "Schaufensterpuppe",
  "Tisch",
  "Regal",
  "Schrank",
  "Abschnitt",
  "Boden",
  "Platz",
  "Oberteil",
  "Unterteil",
  "Kopf",
  "Kollektion",
  "Teil",
  "Ware",
  "Vorgabe",
  "Bestückung",
  "Begründung",
  "Prüfung",
  "Anleitung",
  "Stückliste",
  "Weiter",
  "Zurück",
  "Neu",
  "Verwerfen",
  "Abbrechen",
  "Schliessen",
  "Löschen",
  "Entfernen",
  "Behalten",
  "Ersetzen",
  "Vergleichen",
  "leeren",
  "wählen",
  "und",
  "oder",
  "der",
  "das",
  "nicht",
  "noch",
  "kein",
  "keine",
  "bitte",
  "links",
  "rechts",
  "Mitte",
  "oben",
  "unten",
];

const GERMAN = new RegExp(
  `[äöüÄÖÜß«»]|(?<![\\p{L}])(?:${GERMAN_WORDS.join("|")})(?![\\p{L}])`,
  "iu",
);

const TEXT_ATTRIBUTES: readonly string[] = [
  "aria-label",
  "title",
  "alt",
  "placeholder",
];

/**
 * The texts under `root` that read German: text nodes and the values of `aria-label`, `title`,
 * `alt` and `placeholder` that hold one of `ä ö ü Ä Ö Ü ß « »` or a German word (as a whole word,
 * in any case). Empty for a page in English that is finished.
 */
export function germanIn(root: ParentNode): readonly string[] {
  const found: string[] = [];
  const check = (text: string | null): void => {
    const trimmed = text?.trim() ?? "";
    if (trimmed !== "" && GERMAN.test(trimmed)) {
      found.push(trimmed);
    }
  };
  const elements: Element[] = [
    ...(root instanceof Element ? [root] : []),
    ...root.querySelectorAll("*"),
  ];
  for (const element of elements) {
    for (const name of TEXT_ATTRIBUTES) {
      check(element.getAttribute(name));
    }
    if (element.tagName !== "SCRIPT" && element.tagName !== "STYLE") {
      for (const child of element.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          check(child.textContent);
        }
      }
    }
  }
  return found;
}
