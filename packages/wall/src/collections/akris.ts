import type { BrandProduct, Collection } from "./index.ts";
import { imageFor } from "./image-for.ts";

/**
 * Akris: a real brand, womenswear of the spring/summer programme (handle prefix ss76, copy says
 * SS26; two rows are fall/winter 2026). ASSUMPTION: its `standards` (mannequin, shoes, trousers on
 * a rail) are not read from any photograph of Akris; they are a plausible guess that a photograph
 * from the user replaces later, one sentence each. Articles are read from akris.com on 2 Dec 2026.
 */
export const AKRIS: Collection = {
  id: "akris",
  brand: "Akris",
  wordmark: {
    imageUrl: "/wall/brand/akris.svg",
    aspect: 6.6436,
    ink: "#111111",
  },
  style: "Frühjahr · Damen",
  figure: "woman",
  standards: {
    mannequin:
      "a matte white slender shop mannequin of a woman, full body, with a smooth abstract faceless head, standing upright",
    mannequinShoes: "plain black leather ballet flats",
    trousersHanging: "hung at full length from a slim metal clip hanger",
  },
  products: [
    {
      id: "akris-coat",
      name: "Mantel Zelda",
      category: "coat",
      colorName: "Waldgrün",
      fabric: "Kaschmir-Double-Face",
      fabricLook: "cashmere double-face, dense and smooth, soft matte",
      imageUrl: imageFor("akris-coat"),
      swatch: "#17281b",
      en: {
        name: "Zelda coat",
        colorName: "Forest green",
        fabric: "Cashmere double-face",
      },
    },
    {
      id: "akris-blazer",
      name: "Zweireiher Hannah",
      category: "blazer",
      colorName: "Ottanio",
      fabric: "Leinen-Wolle-Double-Face",
      fabricLook: "linen-wool double-face, fine and slightly textured, matte",
      imageUrl: imageFor("akris-blazer"),
      swatch: "#13383e",
      en: {
        name: "Hannah double-breasted jacket",
        colorName: "Ottanio",
        fabric: "Linen-wool double-face",
      },
    },
    {
      id: "akris-jacket",
      name: "Blouson Harina",
      category: "jacket",
      colorName: "Lapisblau",
      fabric: "Seidenorganza",
      fabricLook: "silk organza, sheer and crisp, light sheen",
      imageUrl: imageFor("akris-jacket"),
      swatch: "#304691",
      en: {
        name: "Harina blouson",
        colorName: "Lapis blue",
        fabric: "Silk organza",
      },
    },
    {
      id: "akris-dress",
      name: "Midikleid Double-Face",
      category: "dress",
      colorName: "Ecru",
      fabric: "Leinen-Woll-Doubleface",
      fabricLook: "linen-wool double-face, fine and slightly textured, matte",
      imageUrl: imageFor("akris-dress"),
      swatch: "#c2b19b",
      en: {
        name: "Double-face midi dress",
        colorName: "Ecru",
        fabric: "Linen-wool double-face",
      },
    },
    {
      id: "akris-trousers",
      name: "Bundfaltenhose Fabri",
      category: "trousers",
      colorName: "Ottanio",
      fabric: "Leinen-Wolle",
      fabricLook: "linen-wool double-face, fine and slightly textured, matte",
      imageUrl: imageFor("akris-trousers"),
      swatch: "#19393c",
      en: {
        name: "Fabri pleated trousers",
        colorName: "Ottanio",
        fabric: "Linen-wool",
      },
    },
    {
      id: "akris-skirt",
      name: "Bleistiftrock Midi",
      category: "skirt",
      colorName: "Schwarz",
      fabric: "Woll-Double-Face",
      fabricLook: "wool double-face, dense and smooth, matte",
      imageUrl: imageFor("akris-skirt"),
      swatch: "#191919",
      en: {
        name: "Midi pencil skirt",
        colorName: "Black",
        fabric: "Wool double-face",
      },
    },
    {
      id: "akris-blouse",
      name: "Bluse Paravent-Druck",
      category: "blouse",
      colorName: "Mehrfarbig",
      fabric: "Seiden-Crêpe",
      fabricLook: "silk crêpe, fine and fluid, soft sheen, multicolour print",
      imageUrl: imageFor("akris-blouse"),
      swatch: "#a65432",
      en: {
        name: "Paravent print blouse",
        colorName: "Multicolour",
        fabric: "Silk crêpe",
      },
    },
    {
      id: "akris-top",
      name: "Top Seiden-Georgette",
      category: "top",
      colorName: "Zinnoberrot",
      fabric: "Seiden-Georgette",
      fabricLook: "silk georgette, sheer and fluid, soft matte",
      imageUrl: imageFor("akris-top"),
      swatch: "#d12d0f",
      en: {
        name: "Silk georgette top",
        colorName: "Vermilion",
        fabric: "Silk georgette",
      },
    },
    {
      id: "akris-ai-bag",
      name: "Tasche Ai Medium",
      category: "bag",
      colorName: "Ottanio",
      fabric: "Veloursleder",
      fabricLook:
        "deep petrol-teal suede, soft and matte, an unstructured trapezoid with the upper corners folded out like wings and a graphite turn lock on the front",
      imageUrl: imageFor("akris-ai-bag"),
      swatch: "#153235",
      en: { name: "Ai Medium bag", colorName: "Ottanio", fabric: "Suede" },
    },
    {
      id: "akris-belt",
      name: "Gürtel mit Trapezschnalle",
      category: "belt",
      colorName: "Schwarz",
      fabric: "Lammnappa",
      fabricLook:
        "smooth black nappa leather, slim, closed by a solid polished gold trapezoid buckle plate",
      imageUrl: imageFor("akris-belt"),
      swatch: "#222221",
      en: {
        name: "Belt with trapezoid buckle",
        colorName: "Black",
        fabric: "Lamb nappa",
      },
    },
  ] satisfies readonly BrandProduct[],
  guideline: `Markenvorgabe Akris · Frühjahr · Damen

Stangen: Das erste Teil hängt frontal, alle weiteren seitlich. Jedes Teil hängt dreifach, keine Stange bleibt halb leer. Reihenfolge von links: Mantel Zelda, Zweireiher Hannah, Bundfaltenhose Fabri, Blouson Harina, Midikleid Double-Face, Bleistiftrock Midi.
Regale und Tische: Ein Teil je Platz. Bluse Paravent-Druck und Top Seiden-Georgette liegen einzeln oder als Stapel von zwei Teilen, nie höher. Jeder Regalboden und der Tisch tragen Ware; Stapel dürfen sich wiederholen.
Puppe: Sie trägt den Zweireiher Hannah mit der Bundfaltenhose Fabri oder das Midikleid Double-Face.
Menge: Viel Luft auf Tisch und Regal: dort etwa die Hälfte der Plätze belegen, kein Möbel bleibt leer, Teile dürfen sich wiederholen.
Wenig Platz: Zuerst Zweireiher Hannah, Bundfaltenhose Fabri und Midikleid Double-Face zeigen, dann Mantel Zelda, dann den Rest.
Fehlt ein Möbel: Die Ware auf das ähnlichste Möbel legen. Fehlt die Stange, liegt jedes Teil einzeln im Regal.
Accessoires: Die Tasche Ai und der Gürtel mit Trapezschnalle stehen einzeln auf dem Tisch, nie an der Stange oder an der Puppe.`,
  en: {
    style: "Spring · Women",
    guideline: `Brand guideline Akris · Spring · Women

Rails: the first piece hangs front-on, all others side-on. Each piece hangs three times, no rail stays half empty. Order from the left: Zelda coat, Hannah double-breasted jacket, Fabri pleated trousers, Harina blouson, Double-face midi dress, Midi pencil skirt.
Shelves and tables: one piece per position. Paravent print blouse and Silk georgette top lie singly or as a stack of two pieces, never higher. Every shelf level and the table carry products; stacks may repeat.
Mannequin: she wears the Hannah double-breasted jacket with the Fabri pleated trousers or the Double-face midi dress.
Quantity: plenty of air on table and shelf: fill about half of the positions there, no fixture stays empty, pieces may repeat.
Little space: show the Hannah double-breasted jacket, Fabri pleated trousers and Double-face midi dress first, then the Zelda coat, then the rest.
A fixture is missing: put the products on the most similar fixture. If the rail is missing, every piece lies singly on the shelf.
Accessories: the Ai bag and the Belt with trapezoid buckle stand singly on the table, never on the rail or the mannequin.`,
  },
};
