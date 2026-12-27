import { createFixture, type Fixture, type Product } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { fetchRefs } from "../../src/wall/step3/render-inputs.ts";
import { COLLECTION } from "./test-collection.ts";

const rail = (products: readonly string[]): Fixture => ({
  ...createFixture({
    id: "r",
    type: "rail",
    origin: "added",
    x: 0.1,
    width: 0.5,
  }),
  slots: products.map((productId) => ({
    productId,
    display: "hanging_front" as const,
    quantity: 3,
  })),
});

const blob = (label: string): Blob => new Blob([label], { type: "image/webp" });

describe("fetchRefs", () => {
  it("names each photo's product and carries its fabric look", async () => {
    const refs = await fetchRefs(
      (url) => Promise.resolve(blob(url)),
      [rail(["boss-knit-polo", "boss-suede-jacket"])],
      COLLECTION,
    );
    expect(refs.map(({ name, look }) => [name, look])).toEqual([
      [
        "Polo-Pullover Lancione",
        "extra-fine merino wool knit, soft and matte, fine ribbing",
      ],
      [
        "Veloursjacke Malbano",
        "goat suede, soft napped surface, matte, no shine",
      ],
    ]);
  });

  it("carries each product's colour name", async () => {
    const refs = await fetchRefs(
      (url) => Promise.resolve(blob(url)),
      [rail(["boss-knit-polo", "boss-suede-jacket"])],
      COLLECTION,
    );
    expect(refs.map(({ name, colorName }) => [name, colorName])).toEqual([
      ["Polo-Pullover Lancione", "Natur"],
      ["Veloursjacke Malbano", "Dunkelbraun"],
    ]);
  });

  it("leaves a product whose photo cannot be fetched out, with its look", async () => {
    const refs = await fetchRefs(
      (url) =>
        Promise.resolve(
          url.endsWith("/boss-knit-polo.webp") ? undefined : blob(url),
        ),
      [rail(["boss-knit-polo", "boss-suede-jacket"])],
      COLLECTION,
    );
    expect(refs.map(({ name }) => name)).toEqual(["Veloursjacke Malbano"]);
  });

  it("sends no look for a product that has none", async () => {
    const plain = COLLECTION.map((product): Product => ({
      ...product,
      fabricLook: undefined,
    }));
    const refs = await fetchRefs(
      (url) => Promise.resolve(blob(url)),
      [rail(["boss-suede-jacket"])],
      plain,
    );
    expect(refs).toHaveLength(1);
    expect(refs[0]).not.toHaveProperty("look");
  });
});
