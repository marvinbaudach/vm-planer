import type { BrandProduct, Collection } from "./index.ts";
import { imageFor } from "./image-for.ts";

/**
 * BOSS: the first real brand of the wall configurator, menswear for spring 2027. Its mannequin,
 * shoes, hangers and way of hanging trousers (`standards`) are read from photographs of BOSS areas
 * that the user supplied. Its wordmark stands as separate letters straight on the wall, with no
 * plate (the new-concept photo; the shop-in-shop photo shows it on a wide header panel instead).
 * The photos show white letters on dark walls; the demo's walls are light, so the ink is the
 * black of the official wordmark file: an assumption, not a photographed fact. Hangers: the
 * photos show slim black ones; the colour of their hooks and any branding are not legible.
 * Articles are read from hugoboss.com on 2 Dec 2026.
 */
export const BOSS: Collection = {
  id: "boss",
  brand: "BOSS",
  wordmark: {
    imageUrl: "/wall/brand/boss.svg",
    aspect: 3.5701,
    ink: "#111111",
  },
  style: "Frühjahr · Herren",
  figure: "man",
  standards: {
    mannequin:
      "a matte sand-beige shop mannequin of a man, full body, with a smooth faceless egg-shaped head and sculpted hands, standing upright",
    mannequinShoes: "plain white leather low-top trainers",
    trousersHanging:
      "folded once over the bar of its slim black hanger (no clips), hanging at half length, legs together, slanting",
    trousersFolded: true,
    hangers: "slim black hangers",
  },
  products: [
    {
      id: "boss-suit-jacket",
      name: "Anzugsakko Huge",
      category: "blazer",
      colorName: "Hellblau gestreift",
      fabric: "Elastischer Seersucker",
      fabricLook:
        "elastic cotton seersucker in light blue stripes, a puckered crinkled surface, matte",
      imageUrl: imageFor("boss-suit-jacket"),
      swatch: "#aab5ca",
      en: {
        name: "Huge suit jacket",
        colorName: "Light blue striped",
        fabric: "Stretch seersucker",
      },
    },
    {
      id: "boss-suit-trousers",
      name: "Anzughose Huge",
      category: "trousers",
      colorName: "Hellblau gestreift",
      fabric: "Elastischer Seersucker",
      fabricLook:
        "elastic cotton seersucker in light blue stripes, a puckered crinkled surface, matte",
      imageUrl: imageFor("boss-suit-trousers"),
      swatch: "#a4b6d2",
      en: {
        name: "Huge suit trousers",
        colorName: "Light blue striped",
        fabric: "Stretch seersucker",
      },
    },
    {
      id: "boss-shirt",
      name: "Hemd Hank",
      category: "shirt",
      colorName: "Natur",
      fabric: "Italienische Baumwolle",
      fabricLook: "fine Italian cotton, smooth and crisp, matte",
      imageUrl: imageFor("boss-shirt"),
      swatch: "#d0c2b0",
      en: {
        name: "Hank shirt",
        colorName: "Natural",
        fabric: "Italian cotton",
      },
    },
    {
      id: "boss-polo",
      name: "Polo Pallas",
      category: "top",
      colorName: "Dunkelblau",
      fabric: "Baumwoll-Interlock",
      fabricLook:
        "mercerised cotton interlock, smooth fine jersey with a soft sheen",
      imageUrl: imageFor("boss-polo"),
      swatch: "#19243e",
      en: {
        name: "Pallas polo shirt",
        colorName: "Dark blue",
        fabric: "Cotton interlock",
      },
    },
    {
      id: "boss-knit-polo",
      name: "Polo-Pullover Lancione",
      category: "knit",
      colorName: "Natur",
      fabric: "Extrafeine Merinowolle",
      fabricLook: "extra-fine merino wool knit, soft and matte, fine ribbing",
      imageUrl: imageFor("boss-knit-polo"),
      swatch: "#baa895",
      en: {
        name: "Lancione polo sweater",
        colorName: "Natural",
        fabric: "Extra-fine merino wool",
      },
    },
    {
      id: "boss-jeans",
      name: "Jeans Delaware",
      category: "trousers",
      colorName: "Dunkelblau",
      fabric: "Baumwolle mit Elasthan",
      fabricLook: "dark comfort-stretch denim, fine twill, matte",
      imageUrl: imageFor("boss-jeans"),
      swatch: "#192030",
      en: {
        name: "Delaware jeans",
        colorName: "Dark blue",
        fabric: "Cotton with elastane",
      },
    },
    {
      id: "boss-trousers",
      name: "Hose Kaiton",
      category: "trousers",
      colorName: "Beige",
      fabric: "Stretch-Baumwolle",
      fabricLook: "stretch cotton twill, smooth and matte",
      imageUrl: imageFor("boss-trousers"),
      swatch: "#b39a7f",
      en: {
        name: "Kaiton trousers",
        colorName: "Beige",
        fabric: "Stretch cotton",
      },
    },
    {
      id: "boss-suede-jacket",
      name: "Veloursjacke Malbano",
      category: "jacket",
      colorName: "Dunkelbraun",
      fabric: "Ziegenveloursleder",
      fabricLook: "goat suede, soft napped surface, matte, no shine",
      imageUrl: imageFor("boss-suede-jacket"),
      swatch: "#322119",
      en: {
        name: "Malbano suede jacket",
        colorName: "Dark brown",
        fabric: "Goat suede",
      },
    },
    {
      id: "boss-trainers",
      name: "Sneaker Baltimore",
      category: "shoes",
      colorName: "Beige",
      fabric: "Leder und Veloursleder",
      fabricLook:
        "a retro court sneaker in cream pebbled leather with taupe suede panels, a camel side stripe, an olive heel tab, a chunky cream cupsole and a gum outsole",
      imageUrl: imageFor("boss-trainers"),
      swatch: "#a48971",
      en: {
        name: "Baltimore trainers",
        colorName: "Beige",
        fabric: "Leather and suede",
      },
    },
    {
      id: "boss-belt",
      name: "Gürtel Carmello",
      category: "belt",
      colorName: "Cognac",
      fabric: "Glattleder",
      fabricLook:
        "glossy smooth cognac leather, 3.5 cm wide, black on the reverse, a squared brushed gunmetal pin buckle and two keepers",
      imageUrl: imageFor("boss-belt"),
      swatch: "#5b240f",
      en: {
        name: "Carmello belt",
        colorName: "Cognac",
        fabric: "Smooth leather",
      },
    },
  ] satisfies readonly BrandProduct[],
  guideline: `Markenvorgabe BOSS · Frühjahr · Herren

Stangen: Das erste Teil hängt frontal, alle weiteren seitlich, von hell nach dunkel. Jedes Teil hängt dreifach, keine Stange bleibt halb leer. Reihenfolge von links: Anzugsakko Huge, Anzughose Huge, Veloursjacke Malbano.
Regale und Tische: Hemd Hank, Polo Pallas und Polo-Pullover Lancione liegen gefaltet als Stapel von drei Teilen. Jeans Delaware und Hose Kaiton liegen als Stapel im Regal, ein Stapel je Fach. Jeder Regalboden und der Tisch tragen Ware; Stapel dürfen sich wiederholen.
Puppe: Die erste trägt das Anzugsakko Huge mit der Anzughose Huge, die zweite die Veloursjacke Malbano mit der Jeans Delaware.
Menge: Ruhig und geordnet. Auf Tisch und Regal etwa zwei Drittel der Plätze belegen, kein Möbel bleibt leer, Teile dürfen sich wiederholen.
Wenig Platz: Zuerst Anzugsakko Huge, Anzughose Huge und Veloursjacke Malbano zeigen, dann Hemd und Polos, dann den Rest.
Fehlt ein Möbel: Die Ware auf das ähnlichste Möbel legen. Fehlt die Stange, liegt die Anzughose Huge im Regal.
Accessoires: Die Sneaker Baltimore stehen einzeln auf dem Tisch, der Gürtel Carmello im Regal, nie an der Stange oder an der Puppe.`,
  en: {
    style: "Spring · Men",
    guideline: `Brand guideline BOSS · Spring · Men

Rails: the first piece hangs front-on, all others side-on, from light to dark. Each piece hangs three times, no rail stays half empty. Order from the left: Huge suit jacket, Huge suit trousers, Malbano suede jacket.
Shelves and tables: Hank shirt, Pallas polo shirt and Lancione polo sweater lie folded in stacks of three pieces. Delaware jeans and Kaiton trousers lie as stacks on the shelf, one stack per level. Every shelf level and the table carry products; stacks may repeat.
Mannequin: the first wears the Huge suit jacket with the Huge suit trousers, the second the Malbano suede jacket with the Delaware jeans.
Quantity: calm and orderly. Fill about two thirds of the positions on table and shelf, no fixture stays empty, pieces may repeat.
Little space: show the Huge suit jacket, Huge suit trousers and Malbano suede jacket first, then shirt and polos, then the rest.
A fixture is missing: put the products on the most similar fixture. If the rail is missing, the Huge suit trousers lie on the shelf.
Accessories: the Baltimore trainers stand singly on the table, the Carmello belt on the shelf, never on the rail or the mannequin.`,
  },
};
