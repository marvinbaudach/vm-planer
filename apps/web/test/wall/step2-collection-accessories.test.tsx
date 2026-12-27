import { collectionById } from "@vm-planner/wall";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Collection } from "../../src/wall/step2/Collection.tsx";

afterEach(cleanup);

type BrandId = "boss" | "maxmara" | "ralphlauren" | "akris";

/** The two lists of the block: the garments and, under their heading, the accessories. */
const showBrand = (id: BrandId): readonly HTMLElement[] => {
  const { brand, products } = collectionById(id);
  render(
    <Collection
      brand={brand}
      products={products}
      slotSelected={false}
      onPlace={() => undefined}
      onHold={() => undefined}
    />,
  );
  return screen.getAllByRole("list");
};

describe("the collection list", () => {
  it.each(["boss", "maxmara", "ralphlauren", "akris"] as const)(
    "shows the eight garments of %s first and its two accessories under «Accessoires»",
    (id) => {
      const lists = showBrand(id);
      expect(lists).toHaveLength(2);
      const [garments, accessories] = lists as [HTMLElement, HTMLElement];
      expect(within(garments).getAllByRole("listitem")).toHaveLength(8);
      expect(within(accessories).getAllByRole("listitem")).toHaveLength(2);
      const heading = screen.getByRole("heading", { name: "Accessoires" });
      expect(accessories.getAttribute("aria-labelledby")).toBe(heading.id);
      expect(
        garments.compareDocumentPosition(heading) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(
        heading.compareDocumentPosition(accessories) &
          Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    },
  );

  it("names the accessories of BOSS in the second list", () => {
    const [, accessories] = showBrand("boss") as [HTMLElement, HTMLElement];
    expect(within(accessories).queryByText("Sneaker Baltimore")).not.toBeNull();
    expect(within(accessories).queryByText("Gürtel Carmello")).not.toBeNull();
  });
});
