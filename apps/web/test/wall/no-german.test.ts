import { describe, expect, it } from "vitest";
import { germanIn } from "./no-german.ts";

const html = (markup: string): HTMLElement => {
  const root = document.createElement("div");
  root.innerHTML = markup;
  return root;
};

describe("germanIn", () => {
  it("finds German text nodes and attributes", () => {
    const root = html(
      '<p>Foto vorbereiten</p><p>Next: Layout</p><button aria-label="Alles verwerfen?">x</button><img alt="Schrank" src="a">',
    );
    expect(germanIn(root)).toEqual(["Alles verwerfen?", "Schrank"]);
  });

  it("finds umlauts and guillemets", () => {
    expect(germanIn(html("<p>Prüfung</p><p>«Quote»</p>"))).toEqual([
      "Prüfung",
      "«Quote»",
    ]);
  });

  it("matches whole words in any case and leaves shared words alone", () => {
    expect(
      germanIn(html("<p>Render</p><p>Layout</p><p>BOSS</p><p>Notice</p>")),
    ).toEqual([]);
    expect(germanIn(html("<p>WEITER</p><p>und</p>"))).toEqual([
      "WEITER",
      "und",
    ]);
    expect(germanIn(html("<p>Understand</p><p>Tischler</p>"))).toEqual([]);
  });

  it("reads the root itself and skips script and style", () => {
    const root = document.createElement("p");
    root.setAttribute("title", "Zurück");
    expect(germanIn(root)).toEqual(["Zurück"]);
    expect(
      germanIn(html("<style>.a { content: 'Möbel' }</style><p>Fine</p>")),
    ).toEqual([]);
  });
});
