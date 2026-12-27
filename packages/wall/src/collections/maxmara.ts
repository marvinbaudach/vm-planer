import type { BrandProduct, Collection } from "./index.ts";
import { imageFor } from "./image-for.ts";

/**
 * Max Mara: a real brand, womenswear of the Resort 2027 season. ASSUMPTION: its `standards`
 * (mannequin, shoes, trousers on a rail) are not read from any photograph of Max Mara; they are a
 * plausible guess that a photograph from the user replaces later, one sentence each. Articles are
 * read from de.maxmara.com on 2 Dec 2026. ASSUMPTION: the camel wool pencil skirt replaced a short black
 * skirt the same day; it is read from the search snippet of de.maxmara.com/v/rock-kamel, its fabric
 * is not confirmed.
 */
export const MAXMARA: Collection = {
  id: "maxmara",
  brand: "Max Mara",
  wordmark: {
    imageUrl: "/wall/brand/maxmara.svg",
    aspect: 5.4629,
    ink: "#111111",
  },
  style: "Resort · Damen",
  figure: "woman",
  standards: {
    mannequin:
      "a matte off-white shop mannequin of a woman, full body, with a smooth abstract faceless head, standing upright",
    mannequinShoes: "plain tan leather pumps",
    trousersHanging: "hung at full length from a clip hanger at the waistband",
  },
  products: [
    {
      id: "maxmara-icon-coat",
      name: "Icon Coat 101801",
      category: "coat",
      colorName: "Kamel",
      fabric: "Wolle und Kaschmir",
      fabricLook: "wool-cashmere, brushed, dense and heavy, soft matte nap",
      imageUrl: imageFor("maxmara-icon-coat"),
      swatch: "#9e6e46",
      en: {
        name: "Icon Coat 101801",
        colorName: "Camel",
        fabric: "Wool and cashmere",
      },
    },
    {
      id: "maxmara-trench",
      name: "Trenchcoat Doppelwolle",
      category: "coat",
      colorName: "Khaki",
      fabric: "Doppeltes Wollgewebe",
      fabricLook: "double wool fabric, dense and smooth, matte",
      imageUrl: imageFor("maxmara-trench"),
      swatch: "#746246",
      en: {
        name: "Double-wool trench coat",
        colorName: "Khaki",
        fabric: "Double wool fabric",
      },
    },
    {
      id: "maxmara-blazer",
      name: "Doppelreihiger Blazer",
      category: "blazer",
      colorName: "Khaki",
      fabric: "Woll-Mohair-Seidencanvas",
      fabricLook: "wool, mohair and silk canvas, crisp, faint sheen",
      imageUrl: imageFor("maxmara-blazer"),
      swatch: "#705e41",
      en: {
        name: "Double-breasted blazer",
        colorName: "Khaki",
        fabric: "Wool, mohair and silk canvas",
      },
    },
    {
      id: "maxmara-dress",
      name: "Drapiertes Jerseykleid",
      category: "dress",
      colorName: "Dunkelbraun",
      fabric: "Viskose-Jersey",
      fabricLook: "viscose jersey, fluid and draped, soft matte",
      imageUrl: imageFor("maxmara-dress"),
      swatch: "#362520",
      en: {
        name: "Draped jersey dress",
        colorName: "Dark brown",
        fabric: "Viscose jersey",
      },
    },
    {
      id: "maxmara-knit",
      name: "Rollkragenpullover",
      category: "knit",
      colorName: "Khaki",
      fabric: "Wolle, nahtlos gerippt",
      fabricLook: "seamless rib-knit wool, fine and elastic, matte",
      imageUrl: imageFor("maxmara-knit"),
      swatch: "#6c5d3e",
      en: {
        name: "Roll-neck sweater",
        colorName: "Khaki",
        fabric: "Wool, seamless rib",
      },
    },
    {
      id: "maxmara-trousers",
      name: "Hose mit Aufschlag",
      category: "trousers",
      colorName: "Khaki",
      fabric: "Woll-Mohair-Seidencanvas",
      fabricLook: "wool, mohair and silk canvas, crisp, faint sheen",
      imageUrl: imageFor("maxmara-trousers"),
      swatch: "#806b48",
      en: {
        name: "Turn-up trousers",
        colorName: "Khaki",
        fabric: "Wool, mohair and silk canvas",
      },
    },
    {
      id: "maxmara-skirt",
      name: "Bleistiftrock Wolle",
      category: "skirt",
      colorName: "Kamel",
      fabric: "Wolle",
      fabricLook: "fine smooth wool, soft sheen",
      imageUrl: imageFor("maxmara-skirt"),
      swatch: "#936844",
      en: { name: "Wool pencil skirt", colorName: "Camel", fabric: "Wool" },
    },
    {
      id: "maxmara-blouse",
      name: "Hemdbluse Popeline",
      category: "blouse",
      colorName: "Weiss",
      fabric: "Baumwollpopeline",
      fabricLook: "cotton poplin, fine and crisp, matte",
      imageUrl: imageFor("maxmara-blouse"),
      swatch: "#cac9cd",
      en: {
        name: "Poplin shirt blouse",
        colorName: "White",
        fabric: "Cotton poplin",
      },
    },
    {
      id: "maxmara-whitney",
      name: "Tasche Whitney",
      category: "bag",
      colorName: "Dunkelbraun",
      fabric: "Glattleder",
      fabricLook:
        "smooth dark-brown leather, a structured tote whose front is moulded into evenly spaced raised vertical ribs, two flat handles",
      imageUrl: imageFor("maxmara-whitney"),
      swatch: "#4a271d",
      en: {
        name: "Whitney bag",
        colorName: "Dark brown",
        fabric: "Smooth leather",
      },
    },
    {
      id: "maxmara-loafers",
      name: "Loafer Softymoc",
      category: "shoes",
      colorName: "Cammello",
      fabric: "Veloursleder",
      fabricLook:
        "soft camel-beige suede, an unstructured moccasin loafer with a moc toe, a strap across the vamp and a natural crêpe sole",
      imageUrl: imageFor("maxmara-loafers"),
      swatch: "#a67d53",
      en: { name: "Softymoc loafers", colorName: "Cammello", fabric: "Suede" },
    },
  ] satisfies readonly BrandProduct[],
  guideline: `Markenvorgabe Max Mara · Resort · Damen

Stangen: Der Icon Coat 101801 hängt frontal am Anfang einer Stange. Danach seitlich, Ton in Ton von hell nach dunkel: Bleistiftrock Wolle, Trenchcoat Doppelwolle, Doppelreihiger Blazer, Hose mit Aufschlag, Drapiertes Jerseykleid. Jedes Teil hängt dreifach, keine Stange bleibt halb leer.
Regale und Tische: Der Rollkragenpullover liegt gefaltet als Stapel von zwei Teilen, die Hemdbluse Popeline daneben. Jeder Regalboden und der Tisch tragen Ware; Stapel dürfen sich wiederholen.
Puppe: Sie trägt den Icon Coat 101801 über dem Kleid oder über Rollkragenpullover und Hose mit Aufschlag.
Menge: Wenige Teile auf Tisch und Regal: dort etwa die Hälfte der Plätze belegen, kein Möbel bleibt leer, Teile dürfen sich wiederholen.
Wenig Platz: Zuerst Icon Coat 101801, Doppelreihiger Blazer und Hose mit Aufschlag zeigen, dann Kleid und Trenchcoat, dann den Rest.
Fehlt ein Möbel: Die Ware auf das ähnlichste Möbel legen. Fehlt die Puppe, hängt der Icon Coat 101801 frontal an der Stange.
Accessoires: Die Tasche Whitney und die Loafer Softymoc stehen einzeln auf dem Tisch oder im Regal, nie an der Stange oder an der Puppe.`,
  en: {
    style: "Resort · Women",
    guideline: `Brand guideline Max Mara · Resort · Women

Rails: the Icon Coat 101801 hangs front-on at the start of a rail. After it side-on, tone on tone from light to dark: Wool pencil skirt, Double-wool trench coat, Double-breasted blazer, Turn-up trousers, Draped jersey dress. Each piece hangs three times, no rail stays half empty.
Shelves and tables: the Roll-neck sweater lies folded as a stack of two pieces, the Poplin shirt blouse next to it. Every shelf level and the table carry products; stacks may repeat.
Mannequin: she wears the Icon Coat 101801 over the dress or over the Roll-neck sweater and Turn-up trousers.
Quantity: few pieces on table and shelf: fill about half of the positions there, no fixture stays empty, pieces may repeat.
Little space: show the Icon Coat 101801, Double-breasted blazer and Turn-up trousers first, then the dress and the trench coat, then the rest.
A fixture is missing: put the products on the most similar fixture. If the mannequin is missing, the Icon Coat 101801 hangs front-on on the rail.
Accessories: the Whitney bag and the Softymoc loafers stand singly on the table or on the shelf, never on the rail or the mannequin.`,
  },
};
