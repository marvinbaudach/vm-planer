import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { SlotWare } from "../../src/wall/step2/SlotWare.tsx";
import { ACCESSORY_SLOT_CM } from "../../src/wall/step2/ware-fit.ts";
import { TEST_BAG } from "./test-accessories.ts";

afterEach(cleanup);

const standing = {
  productId: TEST_BAG.id,
  display: "standing",
  quantity: 1,
} as const;

describe("a standing accessory carried over a slot", () => {
  it("is its photo alone in a box of the bag's proportions, on the slot's floor", () => {
    const { container } = render(
      <SlotWare placement={standing} product={TEST_BAG} tone="ghost" />,
    );
    const box = container.querySelector<HTMLElement>("[data-standing]");
    expect(box?.style.aspectRatio).toBe("34 / 26");
    expect(box?.style.width).toBe(`${String((34 / ACCESSORY_SLOT_CM) * 100)}%`);
    expect(box?.style.bottom).toBe("0px");
    const photo = container.querySelector("img");
    expect(photo?.className).toContain("object-contain");
    expect(photo?.style.objectPosition).toBe("50% 100%");
    expect(photo?.getAttribute("src")).toBe(TEST_BAG.imageUrl);
  });

  it("draws no swatch bar, and nothing for a product that is no accessory", () => {
    const { container, rerender } = render(
      <SlotWare placement={standing} product={TEST_BAG} tone="lifted" />,
    );
    expect(container.querySelector("span.border-sketch")).toBeNull();
    rerender(
      <SlotWare placement={standing} product={undefined} tone="lifted" />,
    );
    expect(container.querySelector("[data-standing]")).toBeNull();
    expect(container.querySelector("img")).toBeNull();
  });
});
