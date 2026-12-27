import type {
  Fixture,
  RailFixture,
  TableFixture,
  WallShelfFixture,
} from "@vm-planner/core";
import { WALL_SHELF_DEPTH_CM } from "@vm-planner/core";
import {
  MANNEQUIN_ARM_SPACING_CM,
  MANNEQUIN_BASE_HEIGHT_CM,
  MANNEQUIN_BASE_RADIUS_CM,
  MANNEQUIN_HIP_HEIGHT_CM,
  MANNEQUIN_LEG_SPACING_CM,
  MANNEQUIN_SHOULDER_HEIGHT_CM,
  RAIL_BAR_RADIUS_CM,
  RAIL_FOOT_DEPTH_CM,
  RAIL_FOOT_HEIGHT_CM,
  RAIL_FOOT_WIDTH_CM,
  RAIL_UPRIGHT_RADIUS_CM,
  SHELF_BOARD_THICKNESS_CM,
  SHELF_LINE_PROTRUSION_CM,
  SHELF_LINE_WIDTH_CM,
  SHELF_PANEL_OVERHANG_CM,
  SHELF_PANEL_THICKNESS_CM,
  SHELF_PLINTH_HEIGHT_CM,
  SHELF_PLINTH_SETBACK_CM,
  TABLE_BODY_INSET_CM,
  TABLE_TOP_THICKNESS_CM,
} from "./dimensions.ts";
import type { FixturePart } from "./parts.ts";

const QUARTER_TURN = Math.PI / 2;

export function railParts(fixture: RailFixture): FixturePart[] {
  const { lengthCm, barHeightCm } = fixture.params;
  const ends = [-lengthCm / 2, lengthCm / 2];
  const uprights = ends.map((x): FixturePart => ({
    shape: {
      kind: "cylinder",
      radiusTopCm: RAIL_UPRIGHT_RADIUS_CM,
      radiusBottomCm: RAIL_UPRIGHT_RADIUS_CM,
      heightCm: barHeightCm,
    },
    material: "metal",
    positionCm: [x, barHeightCm / 2, 0],
  }));
  const feet = ends.map((x): FixturePart => ({
    shape: {
      kind: "box",
      sizeCm: [RAIL_FOOT_WIDTH_CM, RAIL_FOOT_HEIGHT_CM, RAIL_FOOT_DEPTH_CM],
    },
    material: "metal",
    positionCm: [x, RAIL_FOOT_HEIGHT_CM / 2, 0],
  }));
  const bar: FixturePart = {
    shape: {
      kind: "cylinder",
      radiusTopCm: RAIL_BAR_RADIUS_CM,
      radiusBottomCm: RAIL_BAR_RADIUS_CM,
      heightCm: lengthCm,
    },
    material: "metal",
    positionCm: [0, barHeightCm, 0],
    rotation: [0, 0, QUARTER_TURN],
  };
  return [...uprights, ...feet, bar];
}

/**
 * A wall shelf is a niche: a softly glowing back, white sides and top, a thin
 * line of light along the mouth, dark boards on a dark plinth.
 */
export function wallShelfParts(fixture: WallShelfFixture): FixturePart[] {
  const { widthCm, levelHeightsCm } = fixture.params;
  const top = Math.max(...levelHeightsCm);
  const panelHeight = top + SHELF_PANEL_OVERHANG_CM;
  const sideOffset = widthCm / 2 + SHELF_PANEL_THICKNESS_CM / 2;
  const mouthZ = WALL_SHELF_DEPTH_CM / 2;
  const lineZ = mouthZ + SHELF_LINE_PROTRUSION_CM / 2;
  const boards = levelHeightsCm.map((level): FixturePart => ({
    shape: {
      kind: "box",
      sizeCm: [widthCm, SHELF_BOARD_THICKNESS_CM, WALL_SHELF_DEPTH_CM],
    },
    material: "board",
    // The board's top surface is the slot anchor.
    positionCm: [0, level - SHELF_BOARD_THICKNESS_CM / 2, 0],
  }));
  const plinth: FixturePart = {
    shape: {
      kind: "box",
      sizeCm: [
        widthCm,
        SHELF_PLINTH_HEIGHT_CM,
        WALL_SHELF_DEPTH_CM - 2 * SHELF_PLINTH_SETBACK_CM,
      ],
    },
    material: "board",
    positionCm: [0, SHELF_PLINTH_HEIGHT_CM / 2, 0],
  };
  const back: FixturePart = {
    shape: {
      kind: "box",
      sizeCm: [widthCm, panelHeight, SHELF_PANEL_THICKNESS_CM],
    },
    material: "glow",
    positionCm: [
      0,
      panelHeight / 2,
      -WALL_SHELF_DEPTH_CM / 2 + SHELF_PANEL_THICKNESS_CM / 2,
    ],
  };
  const sides = [-1, 1].map((sign): FixturePart => ({
    shape: {
      kind: "box",
      sizeCm: [SHELF_PANEL_THICKNESS_CM, panelHeight, WALL_SHELF_DEPTH_CM],
    },
    material: "white",
    positionCm: [sign * sideOffset, panelHeight / 2, 0],
  }));
  const roof: FixturePart = {
    shape: {
      kind: "box",
      sizeCm: [
        widthCm + 2 * SHELF_PANEL_THICKNESS_CM,
        SHELF_PANEL_THICKNESS_CM,
        WALL_SHELF_DEPTH_CM,
      ],
    },
    material: "white",
    positionCm: [0, panelHeight + SHELF_PANEL_THICKNESS_CM / 2, 0],
  };
  const sideLines = [-1, 1].map((sign): FixturePart => ({
    shape: {
      kind: "box",
      sizeCm: [SHELF_LINE_WIDTH_CM, panelHeight, SHELF_LINE_PROTRUSION_CM],
    },
    material: "line",
    positionCm: [sign * sideOffset, panelHeight / 2, lineZ],
  }));
  const roofLine: FixturePart = {
    shape: {
      kind: "box",
      sizeCm: [
        widthCm + 2 * SHELF_PANEL_THICKNESS_CM,
        SHELF_LINE_WIDTH_CM,
        SHELF_LINE_PROTRUSION_CM,
      ],
    },
    material: "line",
    positionCm: [0, panelHeight + SHELF_PANEL_THICKNESS_CM / 2, lineZ],
  };
  return [...boards, plinth, back, ...sides, roof, ...sideLines, roofLine];
}

/** A table is a solid white island: a body, and a top that overhangs it a little. */
export function tableParts(fixture: TableFixture): FixturePart[] {
  const { widthCm, depthCm, heightCm } = fixture.params;
  const bodyHeight = heightCm - TABLE_TOP_THICKNESS_CM;
  const top: FixturePart = {
    shape: {
      kind: "box",
      sizeCm: [widthCm, TABLE_TOP_THICKNESS_CM, depthCm],
    },
    material: "island",
    // The top surface is the slot anchor.
    positionCm: [0, heightCm - TABLE_TOP_THICKNESS_CM / 2, 0],
  };
  const body: FixturePart = {
    shape: {
      kind: "box",
      sizeCm: [
        widthCm - 2 * TABLE_BODY_INSET_CM,
        bodyHeight,
        depthCm - 2 * TABLE_BODY_INSET_CM,
      ],
    },
    material: "island",
    positionCm: [0, bodyHeight / 2, 0],
  };
  return [top, body];
}

const LEG_RADIUS_TOP_CM = 7.5;
const LEG_RADIUS_BOTTOM_CM = 4.5;
const ARM_RADIUS_CM = 3.5;
const TORSO_RADIUS_TOP_CM = 17;
const TORSO_RADIUS_BOTTOM_CM = 15;
/** A torso is wider than it is deep. */
const TORSO_SCALE: readonly [number, number, number] = [1.15, 1, 0.7];
const NECK_HEIGHT_CM = 10;
const NECK_RADIUS_CM = 4.5;
const HEAD_RADIUS_CM = 10;
const HEAD_SCALE: readonly [number, number, number] = [0.9, 1.25, 1];
const ARM_LENGTH_CM = 60;

/** A procedural stand figure: base, legs, torso, neck, head and arms; faces local +Z. */
export function mannequinParts(): FixturePart[] {
  const legHeight = MANNEQUIN_HIP_HEIGHT_CM - MANNEQUIN_BASE_HEIGHT_CM;
  const torsoHeight = MANNEQUIN_SHOULDER_HEIGHT_CM - MANNEQUIN_HIP_HEIGHT_CM;
  const base: FixturePart = {
    shape: {
      kind: "cylinder",
      radiusTopCm: MANNEQUIN_BASE_RADIUS_CM,
      radiusBottomCm: MANNEQUIN_BASE_RADIUS_CM,
      heightCm: MANNEQUIN_BASE_HEIGHT_CM,
    },
    material: "metal",
    positionCm: [0, MANNEQUIN_BASE_HEIGHT_CM / 2, 0],
  };
  const legs = [-1, 1].map((sign): FixturePart => ({
    shape: {
      kind: "cylinder",
      radiusTopCm: LEG_RADIUS_TOP_CM,
      radiusBottomCm: LEG_RADIUS_BOTTOM_CM,
      heightCm: legHeight,
    },
    material: "mannequin",
    positionCm: [
      sign * MANNEQUIN_LEG_SPACING_CM,
      MANNEQUIN_BASE_HEIGHT_CM + legHeight / 2,
      0,
    ],
  }));
  const torso: FixturePart = {
    shape: {
      kind: "cylinder",
      radiusTopCm: TORSO_RADIUS_TOP_CM,
      radiusBottomCm: TORSO_RADIUS_BOTTOM_CM,
      heightCm: torsoHeight,
    },
    material: "mannequin",
    positionCm: [0, MANNEQUIN_HIP_HEIGHT_CM + torsoHeight / 2, 0],
    scale: TORSO_SCALE,
  };
  const neck: FixturePart = {
    shape: {
      kind: "cylinder",
      radiusTopCm: NECK_RADIUS_CM,
      radiusBottomCm: NECK_RADIUS_CM,
      heightCm: NECK_HEIGHT_CM,
    },
    material: "mannequin",
    positionCm: [0, MANNEQUIN_SHOULDER_HEIGHT_CM + NECK_HEIGHT_CM / 2, 0],
  };
  const head: FixturePart = {
    shape: { kind: "sphere", radiusCm: HEAD_RADIUS_CM },
    material: "mannequin",
    positionCm: [
      0,
      MANNEQUIN_SHOULDER_HEIGHT_CM + NECK_HEIGHT_CM + HEAD_RADIUS_CM,
      0,
    ],
    scale: HEAD_SCALE,
  };
  const arms = [-1, 1].map((sign): FixturePart => ({
    shape: {
      kind: "cylinder",
      radiusTopCm: ARM_RADIUS_CM,
      radiusBottomCm: ARM_RADIUS_CM,
      heightCm: ARM_LENGTH_CM,
    },
    material: "mannequin",
    positionCm: [
      sign * MANNEQUIN_ARM_SPACING_CM,
      MANNEQUIN_SHOULDER_HEIGHT_CM - ARM_LENGTH_CM / 2,
      0,
    ],
  }));
  return [base, ...legs, torso, neck, head, ...arms];
}

/** The parts of a fixture in its own frame; `fixtureTransform` places them. */
export function fixtureParts(fixture: Fixture): FixturePart[] {
  switch (fixture.type) {
    case "rail":
      return railParts(fixture);
    case "wallShelf":
      return wallShelfParts(fixture);
    case "table":
      return tableParts(fixture);
    case "mannequin":
      return mannequinParts();
  }
}
