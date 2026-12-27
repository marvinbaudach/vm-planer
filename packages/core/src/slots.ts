import { compareCodeUnits } from "./compare.ts";
import {
  bandOf,
  hangingReferenceHeight,
  MANNEQUIN_REFERENCE_HEIGHT_CM,
  rotateY,
  roundCm,
  shelfReferenceHeight,
  tableReferenceHeight,
} from "./geometry.ts";
import type {
  Fixture,
  MannequinFixture,
  RailFixture,
  Slot,
  StoreFormat,
  TableFixture,
  WallShelfFixture,
} from "./schemas/format.ts";
import type { SlotKind } from "./vocab.ts";

type SlotSpec = {
  level: number;
  order: number;
  kind: SlotKind;
  /** Offset along the fixture's local X axis. */
  localX: number;
  /** Height of the anchor point above the fixture origin. */
  anchorY: number;
  referenceHeightCm: number;
};

function build(fixture: Fixture, spec: SlotSpec): Slot {
  const offset = rotateY(spec.localX, 0, fixture.rotationY);
  return {
    id: `${fixture.id}:${String(spec.level)}:${String(spec.order)}`,
    fixtureId: fixture.id,
    zone: fixture.zone,
    band: bandOf(spec.referenceHeightCm),
    row: `${fixture.id}:${String(spec.level)}`,
    order: spec.order,
    kind: spec.kind,
    position: {
      x: roundCm(fixture.position.x + offset.x),
      y: roundCm(fixture.position.y + spec.anchorY),
      z: roundCm(fixture.position.z + offset.z),
    },
    referenceHeightCm: spec.referenceHeightCm,
  };
}

/** `count` slots spread evenly across `width`, centred on the fixture. */
function spreadX(width: number, count: number, index: number): number {
  return -width / 2 + (width * (index + 0.5)) / count;
}

/** Absorbs floating-point error such as 0.3 / 0.1 = 2.9999999999999996. */
const RAIL_COUNT_EPSILON = 1e-9;

function railSlots(fixture: RailFixture): Slot[] {
  const { lengthCm, barHeightCm, spacingCm } = fixture.params;
  const count = Math.max(
    1,
    Math.floor(lengthCm / spacingCm + RAIL_COUNT_EPSILON),
  );
  return Array.from({ length: count }, (_, i) =>
    build(fixture, {
      level: 0,
      order: i,
      kind: "hanging",
      localX: -(count * spacingCm) / 2 + spacingCm * (i + 0.5),
      anchorY: barHeightCm,
      referenceHeightCm: hangingReferenceHeight(barHeightCm),
    }),
  );
}

function shelfSlots(fixture: WallShelfFixture): Slot[] {
  const { widthCm, levelHeightsCm, slotsPerLevel } = fixture.params;
  const levels = [...levelHeightsCm].sort((a, b) => a - b);
  return levels.flatMap((levelHeight, level) =>
    Array.from({ length: slotsPerLevel }, (_, i) =>
      build(fixture, {
        level,
        order: i,
        kind: "folded",
        localX: spreadX(widthCm, slotsPerLevel, i),
        anchorY: levelHeight,
        referenceHeightCm: shelfReferenceHeight(levelHeight),
      }),
    ),
  );
}

function tableSlots(fixture: TableFixture): Slot[] {
  const { widthCm, heightCm, slots } = fixture.params;
  return Array.from({ length: slots }, (_, i) =>
    build(fixture, {
      level: 0,
      order: i,
      kind: "folded",
      localX: spreadX(widthCm, slots, i),
      anchorY: heightCm,
      referenceHeightCm: tableReferenceHeight(heightCm),
    }),
  );
}

function mannequinSlots(fixture: MannequinFixture): Slot[] {
  return [
    build(fixture, {
      level: 0,
      order: 0,
      kind: "mannequin",
      localX: 0,
      anchorY: 0,
      referenceHeightCm: MANNEQUIN_REFERENCE_HEIGHT_CM,
    }),
  ];
}

function fixtureSlots(fixture: Fixture): Slot[] {
  switch (fixture.type) {
    case "rail":
      return railSlots(fixture);
    case "wallShelf":
      return shelfSlots(fixture);
    case "table":
      return tableSlots(fixture);
    case "mannequin":
      return mannequinSlots(fixture);
  }
}

/** Slots of a format, sorted by fixture id, then row, then order. */
export function deriveSlots(format: StoreFormat): Slot[] {
  return format.fixtures
    .flatMap(fixtureSlots)
    .sort(
      (a, b) =>
        compareCodeUnits(a.fixtureId, b.fixtureId) ||
        compareCodeUnits(a.row, b.row) ||
        a.order - b.order,
    );
}
