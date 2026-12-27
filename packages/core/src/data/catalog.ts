import type { Catalog } from "../schemas/catalog.ts";

export const CATALOG_VERSION = "2026-11-20.1";

const thumbnail = (id: string): string =>
  `assets/products/${id}/thumbnail.webp`;

/** Placeholder assets: templates only. Real models arrive with the pipeline. */
export const catalog: Catalog = {
  version: CATALOG_VERSION,
  products: [
    {
      id: "coat-camel",
      name: "Camel Wool Coat",
      category: "outerwear",
      color: { hex: "#B08A5E", lightness: 60.1 },
      tags: ["hero"],
      presentations: ["hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-jacket" },
        thumbnailUrl: thumbnail("coat-camel"),
      },
    },
    {
      id: "coat-black",
      name: "Black Car Coat",
      category: "outerwear",
      color: { hex: "#1C1C1E", lightness: 10.3 },
      tags: ["core"],
      presentations: ["hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-jacket" },
        thumbnailUrl: thumbnail("coat-black"),
      },
    },
    {
      id: "jacket-olive",
      name: "Olive Field Jacket",
      category: "outerwear",
      color: { hex: "#5E6142", lightness: 40.1 },
      tags: ["new"],
      presentations: ["hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-jacket" },
        thumbnailUrl: thumbnail("jacket-olive"),
      },
    },
    {
      id: "knit-cream",
      name: "Cream Cable Knit",
      category: "knit",
      color: { hex: "#EDE4D0", lightness: 90.8 },
      tags: ["hero"],
      presentations: ["folded", "hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-top" },
        folded: { templateId: "folded-stack" },
        thumbnailUrl: thumbnail("knit-cream"),
      },
    },
    {
      id: "knit-navy",
      name: "Navy Merino Crew",
      category: "knit",
      color: { hex: "#1F2940", lightness: 16.7 },
      tags: ["core"],
      presentations: ["folded", "hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-top" },
        folded: { templateId: "folded-stack" },
        thumbnailUrl: thumbnail("knit-navy"),
      },
    },
    {
      id: "top-cream",
      name: "Cream Poplin Shirt",
      category: "top",
      color: { hex: "#F1EBDD", lightness: 93.2 },
      tags: ["core"],
      presentations: ["hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-top" },
        thumbnailUrl: thumbnail("top-cream"),
      },
    },
    {
      id: "top-sand",
      name: "Sand Silk Shirt",
      category: "top",
      color: { hex: "#D9C6A5", lightness: 80.7 },
      tags: ["new"],
      presentations: ["hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-top" },
        thumbnailUrl: thumbnail("top-sand"),
      },
    },
    {
      id: "trousers-navy",
      name: "Navy Pleated Trousers",
      category: "trousers",
      color: { hex: "#232B3D", lightness: 17.6 },
      tags: ["core"],
      presentations: ["hanging", "folded"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-trousers" },
        folded: { templateId: "folded-stack" },
        thumbnailUrl: thumbnail("trousers-navy"),
      },
    },
    {
      id: "trousers-sand",
      name: "Sand Wide-Leg Trousers",
      category: "trousers",
      color: { hex: "#CDB896", lightness: 75.7 },
      tags: ["core"],
      presentations: ["hanging", "folded"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-trousers" },
        folded: { templateId: "folded-stack" },
        thumbnailUrl: thumbnail("trousers-sand"),
      },
    },
    {
      id: "dress-black",
      name: "Black Slip Dress",
      category: "dress",
      color: { hex: "#18181A", lightness: 8.3 },
      tags: ["hero"],
      presentations: ["hanging"],
      assets: {
        hanging: { kind: "template", templateId: "hanging-dress" },
        thumbnailUrl: thumbnail("dress-black"),
      },
    },
  ],
  looks: [
    {
      id: "look-city",
      name: "City",
      productIds: ["coat-camel", "knit-cream", "trousers-navy"],
      modelUrl: "assets/looks/look-city.glb",
    },
    {
      id: "look-evening",
      name: "Evening",
      productIds: ["dress-black", "coat-black"],
      modelUrl: "assets/looks/look-evening.glb",
    },
    {
      id: "look-weekend",
      name: "Weekend",
      productIds: ["jacket-olive", "top-sand", "trousers-sand"],
      modelUrl: "assets/looks/look-weekend.glb",
    },
  ],
};
