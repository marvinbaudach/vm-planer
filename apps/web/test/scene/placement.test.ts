import {
  catalog,
  deriveSlots,
  FORMATS,
  rotateY,
  type Fixture,
  type Product,
  type Slot,
} from "@vm-planner/core";
import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { createInitialState } from "../../src/state/app-state.ts";
import { derive } from "../../src/state/derive.ts";
import { garmentSpecFor } from "../../src/scene/garments/garment-spec.ts";
import {
  dressedFixtureIds,
  fixtureOfSlot,
  HANGING_YAW_DEG,
  placementTransform,
} from "../../src/scene/placement.ts";
import { fixtureTransform } from "../../src/scene/units.ts";

const product = (id: string): Product => {
  const found = catalog.products.find((p) => p.id === id);
  if (!found) throw new Error(`no product ${id}`);
  return found;
};

describe("placementTransform", () => {
  it("puts every slot's item at the slot position, converted to metres", () => {
    for (const format of Object.values(FORMATS)) {
      for (const slot of deriveSlots(format)) {
        const fixture = fixtureOfSlot(format, slot) as Fixture;
        const { position } = placementTransform(slot, fixture);
        expect(position[0] * 100).toBeCloseTo(slot.position.x, 6);
        expect(position[1] * 100).toBeCloseTo(slot.position.y, 6);
        expect(position[2] * 100).toBeCloseTo(slot.position.z, 6);
      }
    }
  });

  it("turns hanging garments a quarter turn from the fixture, all the same way", () => {
    for (const format of Object.values(FORMATS)) {
      const hanging = deriveSlots(format).filter((s) => s.kind === "hanging");
      for (const slot of hanging) {
        const fixture = fixtureOfSlot(format, slot) as Fixture;
        const { rotationY } = placementTransform(slot, fixture);
        expect(rotationY).toBeCloseTo(
          ((fixture.rotationY + HANGING_YAW_DEG) * Math.PI) / 180,
          9,
        );
      }
    }
  });

  it("lays a hanging garment's flat face along the rail's front-back axis", () => {
    const format = FORMATS.flagship;
    const slot = deriveSlots(format).find((s) => s.kind === "hanging") as Slot;
    const fixture = fixtureOfSlot(format, slot) as Fixture;
    const { rotationY } = placementTransform(slot, fixture);
    const garmentWidthAxis = new Vector3(1, 0, 0).applyAxisAngle(
      new Vector3(0, 1, 0),
      rotationY,
    );
    const railFront = rotateY(0, 1, fixture.rotationY);
    expect(
      Math.abs(
        garmentWidthAxis.x * railFront.x + garmentWidthAxis.z * railFront.z,
      ),
    ).toBeCloseTo(1, 6);
  });

  it("keeps folded stacks and mannequins square to their fixture", () => {
    for (const format of Object.values(FORMATS)) {
      for (const slot of deriveSlots(format).filter(
        (s) => s.kind !== "hanging",
      )) {
        const fixture = fixtureOfSlot(format, slot) as Fixture;
        expect(placementTransform(slot, fixture).rotationY).toBeCloseTo(
          fixtureTransform(fixture).rotationY,
          9,
        );
      }
    }
  });
});

describe("garmentSpecFor", () => {
  it("uses the hanging template of a template product", () => {
    expect(garmentSpecFor(product("coat-camel"), "hanging")).toEqual({
      mode: "hanging",
      templateId: "hanging-jacket",
      color: "#B08A5E",
    });
  });

  it("uses the folded stack for a folded slot", () => {
    expect(garmentSpecFor(product("knit-cream"), "folded")).toMatchObject({
      mode: "folded",
      templateId: "folded-stack",
    });
  });

  it("tries a model first and keeps the template as the fallback", () => {
    const withModel: Product = {
      ...product("coat-camel"),
      assets: {
        ...product("coat-camel").assets,
        hanging: {
          kind: "model",
          url: "assets/products/coat-camel/hanging.glb",
        },
      },
    };
    expect(garmentSpecFor(withModel, "hanging")).toEqual({
      mode: "hanging",
      templateId: "hanging-jacket",
      modelUrl: "assets/products/coat-camel/hanging.glb",
      color: "#B08A5E",
    });
  });

  it("falls back to the category's template when the asset has none", () => {
    const bare: Product = {
      ...product("trousers-navy"),
      assets: { thumbnailUrl: "x.webp" },
    };
    expect(garmentSpecFor(bare, "hanging").templateId).toBe("hanging-trousers");
  });
});

describe("dressedFixtureIds", () => {
  it("names exactly the mannequin fixtures that hold a look", () => {
    const view = derive(createInitialState());
    const ids = dressedFixtureIds(view);
    expect(ids.size).toBe(view.byLook.size);
    expect(ids.size).toBeGreaterThan(0);
    for (const id of ids) {
      const fixture = view.format.fixtures.find((f) => f.id === id);
      expect(fixture?.type).toBe("mannequin");
    }
  });
});
