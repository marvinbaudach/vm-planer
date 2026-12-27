import type { BrandProduct, Collection } from "./index.ts";
import { imageFor } from "./image-for.ts";

/**
 * Ralph Lauren: a real brand, classic menswear. ASSUMPTION: its `standards` (mannequin, shoes,
 * trousers on a rail) and the navy of the wordmark plate are not read from any photograph of Ralph
 * Lauren; they are a plausible guess that a photograph from the user replaces later, one sentence
 * each. Articles are read from ralphlauren.de on 2 Dec 2026. The Navy Blazer (style 319250) and the
 * Polo Coat (style 357157) replaced two less typical articles the same day; they are read from
 * search snippets of the shop, whose pages refuse automated reading, so the details are assumptions.
 */
export const RALPHLAUREN: Collection = {
  id: "ralphlauren",
  brand: "Ralph Lauren",
  wordmark: {
    imageUrl: "/wall/brand/ralphlauren.svg",
    aspect: 14.0402,
    ink: "#ffffff",
    plate: "#14213d",
  },
  style: "Klassiker · Herren",
  figure: "man",
  standards: {
    mannequin:
      "a matte cream shop mannequin of a man, full body, headless with a turned dark wood neck cap, standing upright",
    mannequinShoes: "brown leather penny loafers",
    trousersHanging: "folded once over the bar of a dark wooden hanger",
  },
  products: [
    {
      id: "ralphlauren-blazer",
      name: "Navy Blazer",
      category: "blazer",
      colorName: "Classic Navy",
      fabric: "Wolltwill",
      fabricLook: "wool twill, fine diagonal rib, matte",
      imageUrl: imageFor("ralphlauren-blazer"),
      swatch: "#151722",
      en: {
        name: "Navy blazer",
        colorName: "Classic navy",
        fabric: "Wool twill",
      },
    },
    {
      id: "ralphlauren-suede-jacket",
      name: "Wildlederjacke Bayport",
      category: "jacket",
      colorName: "Collection-Navy",
      fabric: "Schafswildleder",
      fabricLook: "sheep suede, soft napped surface, matte",
      imageUrl: imageFor("ralphlauren-suede-jacket"),
      swatch: "#1e2232",
      en: {
        name: "Bayport suede jacket",
        colorName: "Collection navy",
        fabric: "Sheep suede",
      },
    },
    {
      id: "ralphlauren-cable-knit",
      name: "Zopfmusterpullover",
      category: "knit",
      colorName: "Strahlend Navy",
      fabric: "Baumwolle",
      fabricLook:
        "cotton knit with a raised cable pattern, matte, ribbed edges",
      imageUrl: imageFor("ralphlauren-cable-knit"),
      swatch: "#10214d",
      en: {
        name: "Cable-knit sweater",
        colorName: "Bright navy",
        fabric: "Cotton",
      },
    },
    {
      id: "ralphlauren-polo",
      name: "Piqué-Poloshirt",
      category: "top",
      colorName: "Regatta-Orange/Royal",
      fabric: "Baumwollpiqué",
      fabricLook: "cotton piqué, fine waffle texture, matte",
      imageUrl: imageFor("ralphlauren-polo"),
      swatch: "#e14a04",
      en: {
        name: "Piqué polo shirt",
        colorName: "Regatta orange/royal",
        fabric: "Cotton piqué",
      },
    },
    {
      id: "ralphlauren-crew-knit",
      name: "Woll-Kaschmir-Pullover",
      category: "knit",
      colorName: "Andover-Creme",
      fabric: "Wolle und Kaschmir",
      fabricLook: "wool-cashmere knit, soft and fine, matte, ribbed edges",
      imageUrl: imageFor("ralphlauren-crew-knit"),
      swatch: "#c8b69d",
      en: {
        name: "Wool-cashmere sweater",
        colorName: "Andover cream",
        fabric: "Wool and cashmere",
      },
    },
    {
      id: "ralphlauren-bedford-chino",
      name: "Chino Bedford",
      category: "trousers",
      colorName: "Khaki/Sandbraun",
      fabric: "Stretch-Baumwolle",
      fabricLook: "stretch cotton twill, smooth and matte",
      imageUrl: imageFor("ralphlauren-bedford-chino"),
      swatch: "#8d6e49",
      en: {
        name: "Bedford chino",
        colorName: "Khaki/sand brown",
        fabric: "Stretch cotton",
      },
    },
    {
      id: "ralphlauren-prewashed-chino",
      name: "Vorgewaschene Chino",
      category: "trousers",
      colorName: "Tintenblau",
      fabric: "Stretch-Baumwolle",
      fabricLook:
        "pre-washed stretch cotton twill, soft, slightly faded, matte",
      imageUrl: imageFor("ralphlauren-prewashed-chino"),
      swatch: "#273045",
      en: {
        name: "Pre-washed chino",
        colorName: "Ink blue",
        fabric: "Stretch cotton",
      },
    },
    {
      id: "ralphlauren-coat",
      name: "Polo Coat Kamelhaar",
      category: "coat",
      colorName: "Kamel",
      fabric: "Kamelhaar",
      fabricLook: "camel hair, soft brushed nap, warm and matte",
      imageUrl: imageFor("ralphlauren-coat"),
      swatch: "#946037",
      en: {
        name: "Camel hair polo coat",
        colorName: "Camel",
        fabric: "Camel hair",
      },
    },
    {
      id: "ralphlauren-loafers",
      name: "Pennyloafer Alston",
      category: "shoes",
      colorName: "Dunkelbraun",
      fabric: "Veloursleder",
      fabricLook:
        "dark-chocolate suede, a slim penny loafer with an apron moc toe, a saddle strap and a thin welted leather sole",
      imageUrl: imageFor("ralphlauren-loafers"),
      swatch: "#341f15",
      en: {
        name: "Alston penny loafers",
        colorName: "Dark brown",
        fabric: "Suede",
      },
    },
    {
      id: "ralphlauren-belt",
      name: "Ledergürtel mit Messingschnalle",
      category: "belt",
      colorName: "Braun",
      fabric: "Genarbtes Leder",
      fabricLook:
        "oxblood-brown tumbled leather with stitched edges, closed by a solid polished brass frame buckle with one pin",
      imageUrl: imageFor("ralphlauren-belt"),
      swatch: "#3b1613",
      en: {
        name: "Leather belt with brass buckle",
        colorName: "Brown",
        fabric: "Grained leather",
      },
    },
  ] satisfies readonly BrandProduct[],
  guideline: `Markenvorgabe Ralph Lauren · Klassiker · Herren

Stangen: Das erste Teil hängt frontal, alle weiteren seitlich und dicht. Jedes Teil hängt dreifach, keine Stange bleibt halb leer. Reihenfolge von links: Navy Blazer, Wildlederjacke Bayport, Polo Coat Kamelhaar.
Regale und Tische: Zopfmusterpullover, Woll-Kaschmir-Pullover und Piqué-Poloshirt liegen gefaltet als Stapel von drei Teilen, in Farbreihen auf jedem Boden. Chino Bedford und Vorgewaschene Chino liegen als Stapel daneben. Jeder Regalboden und der Tisch tragen Ware; Stapel dürfen sich wiederholen.
Puppe: Sie trägt den Navy Blazer mit der Chino Bedford.
Menge: Dicht und üppig. Auf Tisch und Regal etwa drei Viertel der Plätze belegen, kein Möbel bleibt leer, Teile dürfen sich wiederholen.
Wenig Platz: Zuerst Navy Blazer, Chino Bedford und Zopfmusterpullover zeigen, dann Piqué-Poloshirt und Wildlederjacke Bayport, dann den Rest.
Fehlt ein Möbel: Die Ware auf das ähnlichste Möbel legen. Fehlt die Stange, liegen die Pullover und Polos im Regal vorn.
Accessoires: Die Pennyloafer Alston und der Ledergürtel mit Messingschnalle stehen einzeln auf dem Tisch oder im Regal, nie an der Stange oder an der Puppe.`,
  en: {
    style: "Classics · Men",
    guideline: `Brand guideline Ralph Lauren · Classics · Men

Rails: the first piece hangs front-on, all others side-on and close together. Each piece hangs three times, no rail stays half empty. Order from the left: Navy blazer, Bayport suede jacket, Camel hair polo coat.
Shelves and tables: Cable-knit sweater, Wool-cashmere sweater and Piqué polo shirt lie folded in stacks of three pieces, in colour rows on every level. Bedford chino and Pre-washed chino lie as stacks next to them. Every shelf level and the table carry products; stacks may repeat.
Mannequin: he wears the Navy blazer with the Bedford chino.
Quantity: dense and abundant. Fill about three quarters of the positions on table and shelf, no fixture stays empty, pieces may repeat.
Little space: show the Navy blazer, Bedford chino and Cable-knit sweater first, then the Piqué polo shirt and the Bayport suede jacket, then the rest.
A fixture is missing: put the products on the most similar fixture. If the rail is missing, the sweaters and polos lie at the front of the shelf.
Accessories: the Alston penny loafers and the Leather belt with brass buckle stand singly on the table or on the shelf, never on the rail or the mannequin.`,
  },
};
