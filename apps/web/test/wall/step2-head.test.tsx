import {
  DEFAULT_FIGURE,
  MANNEQUIN_HEAD_SLOT,
  type Fixture,
  type Product,
} from "@vm-planner/wall";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Held } from "../../src/wall/step2/held.ts";
import { SketchFixture } from "../../src/wall/step2/SketchFixture.tsx";
import { SlotWare } from "../../src/wall/step2/SlotWare.tsx";
import { COLLECTION } from "./test-collection.ts";

// Which piece a slot takes is the rules' business, not this file's: only this piece fits the head.
const FITS = "fits";
vi.mock("@vm-planner/wall", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@vm-planner/wall")>()),
  slotTakes: (type: string, index: number, productId: string) =>
    type === "mannequin" && index === MANNEQUIN_HEAD_SLOT && productId === FITS,
}));

afterEach(cleanup);

const noop = (): void => undefined;

/** A mannequin built by hand with three slots, whatever `createFixture` makes. */
const mannequin = (head: Fixture["slots"][number] = null): Fixture => ({
  id: "m",
  type: "mannequin",
  origin: "added",
  x: 0.2,
  width: 0.1,
  depth: "wall",
  columns: 1,
  rows: 3,
  slots: [null, null, head],
});

const PRODUCTS: readonly Product[] = [];

function mount(
  fixture: Fixture,
  extra: {
    readonly slotIndex?: number;
    readonly selectedFixtureId?: string;
    readonly held?: Held | null;
  } = {},
): void {
  render(
    <SketchFixture
      fixture={fixture}
      figure={DEFAULT_FIGURE}
      products={PRODUCTS}
      selection={
        extra.slotIndex === undefined
          ? null
          : {
              fixtureId: extra.selectedFixtureId ?? fixture.id,
              slotIndex: extra.slotIndex,
            }
      }
      held={extra.held ?? null}
      aim={null}
      refusal={null}
      over={null}
      faded={false}
      raised={false}
      onPoint={noop}
      onOver={noop}
      onHold={noop}
      onSelect={noop}
      onPlace={noop}
      onMoveGarment={noop}
      onClear={noop}
      onQuantity={noop}
      onGrab={noop}
    />,
  );
}

const cell = (index: number): HTMLElement | null =>
  document.querySelector(`[data-cell="${String(index)}"]`);
const button = (index: number): HTMLElement | null =>
  document.querySelector(`[data-slot="${String(index)}"]`);

describe("a mannequin's head slot in step 2", () => {
  it("is not there while it is empty and nothing is held", () => {
    mount(mannequin());
    expect(cell(MANNEQUIN_HEAD_SLOT)).toBeNull();
    expect(button(MANNEQUIN_HEAD_SLOT)).toBeNull();
    expect(screen.getAllByRole("button")).toHaveLength(2);
  });

  it("leaves the other two slots as they are", () => {
    mount(mannequin());
    expect(cell(0)).not.toBeNull();
    expect(cell(1)).not.toBeNull();
  });

  it("is there when it holds a piece", () => {
    mount(
      mannequin({
        productId: "boss-suede-jacket",
        display: "worn",
        quantity: 1,
      }),
    );
    expect(button(MANNEQUIN_HEAD_SLOT)).not.toBeNull();
  });

  it("is there when it is the selected slot", () => {
    mount(mannequin(), { slotIndex: MANNEQUIN_HEAD_SLOT });
    expect(button(MANNEQUIN_HEAD_SLOT)?.getAttribute("aria-pressed")).toBe(
      "true",
    );
  });

  it("is not there when another slot is selected", () => {
    mount(mannequin(), { slotIndex: 0 });
    expect(button(MANNEQUIN_HEAD_SLOT)).toBeNull();
  });

  it("is not there when the head of another fixture is the selected slot", () => {
    mount(mannequin(), {
      slotIndex: MANNEQUIN_HEAD_SLOT,
      selectedFixtureId: "other",
    });
    expect(cell(MANNEQUIN_HEAD_SLOT)).toBeNull();
    expect(button(MANNEQUIN_HEAD_SLOT)).toBeNull();
  });

  it.each(["rail", "table"] as const)(
    "is no business of a %s, whose third slot is always there",
    (type) => {
      mount({
        ...mannequin(),
        id: type,
        type,
        columns: 3,
        rows: 1,
        slots: [null, null, null],
      });
      expect(cell(0)).not.toBeNull();
      expect(cell(1)).not.toBeNull();
      expect(cell(MANNEQUIN_HEAD_SLOT)).not.toBeNull();
    },
  );

  it.each(["hover", "drag"] as const)(
    "is there while a piece it takes is held by %s",
    (by) => {
      mount(mannequin(), { held: { productId: FITS, by } });
      expect(button(MANNEQUIN_HEAD_SLOT)).not.toBeNull();
    },
  );

  it.each(["hover", "drag"] as const)(
    "is not there while a piece it refuses is held by %s",
    (by) => {
      mount(mannequin(), { held: { productId: "boss-suede-jacket", by } });
      expect(button(MANNEQUIN_HEAD_SLOT)).toBeNull();
    },
  );
});

describe("a piece drawn on a mannequin's head in step 2", () => {
  const placement = {
    productId: "boss-suede-jacket",
    display: "worn",
    quantity: 1,
  } as const;
  const product = COLLECTION.find(({ id }) => id === "boss-suede-jacket");

  it("stands contained on the lower edge of the box; elsewhere a worn piece is cropped", () => {
    const { container, rerender } = render(
      <SlotWare placement={placement} product={product} tone="ghost" head />,
    );
    const head = container.querySelector("img");
    expect(head?.className).toContain("object-contain");
    expect(head?.style.objectPosition).toBe("50% 100%");
    rerender(<SlotWare placement={placement} product={product} tone="ghost" />);
    const body = container.querySelector("img");
    expect(body?.className).toContain("object-cover");
  });
});
