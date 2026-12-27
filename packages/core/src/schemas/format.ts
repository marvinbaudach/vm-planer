import { z } from "zod";
import {
  BandSchema,
  SlotKindSchema,
  STORE_FORMAT_IDS,
  Vec3Schema,
  WallSchema,
  ZoneSchema,
  type Wall,
} from "../vocab.ts";

const PositiveCm = z.number().positive();
const PositiveCount = z.number().int().min(1);

export const RoomSchema = z.object({
  widthCm: PositiveCm,
  depthCm: PositiveCm,
  heightCm: PositiveCm,
});

export const OpeningSchema = z.object({
  wall: WallSchema,
  kind: z.enum(["window", "door"]),
  offsetCm: z.number().min(0),
  widthCm: PositiveCm,
  heightCm: PositiveCm,
});

const fixtureBase = {
  id: z.string().min(1),
  zone: ZoneSchema,
  position: Vec3Schema,
  /** Degrees about +Y, three.js convention. */
  rotationY: z.number(),
};

export const RailFixtureSchema = z.object({
  ...fixtureBase,
  type: z.literal("rail"),
  params: z.object({
    lengthCm: PositiveCm,
    barHeightCm: PositiveCm,
    spacingCm: PositiveCm,
  }),
});

export const WallShelfFixtureSchema = z.object({
  ...fixtureBase,
  type: z.literal("wallShelf"),
  params: z.object({
    widthCm: PositiveCm,
    levelHeightsCm: z.array(PositiveCm).min(1),
    slotsPerLevel: PositiveCount,
  }),
});

export const TableFixtureSchema = z.object({
  ...fixtureBase,
  type: z.literal("table"),
  params: z.object({
    widthCm: PositiveCm,
    depthCm: PositiveCm,
    heightCm: PositiveCm,
    slots: PositiveCount,
  }),
});

export const MannequinFixtureSchema = z.object({
  ...fixtureBase,
  type: z.literal("mannequin"),
  params: z.object({}),
});

export const FixtureSchema = z.discriminatedUnion("type", [
  RailFixtureSchema,
  WallShelfFixtureSchema,
  TableFixtureSchema,
  MannequinFixtureSchema,
]);

/** Length of a wall: front and back run along the width, left and right along the depth. */
const wallLengthCm = (room: Room, wall: Wall): number =>
  wall === "front" || wall === "back" ? room.widthCm : room.depthCm;

export const StoreFormatSchema = z
  .object({
    id: z.enum(STORE_FORMAT_IDS),
    name: z.string().min(1),
    room: RoomSchema,
    openings: z.array(OpeningSchema),
    /** Walls that are not built, e.g. the aisle sides of a shop-in-shop. */
    openWalls: z.array(WallSchema),
    fixtures: z.array(FixtureSchema),
    ceilingTrack: z.object({ positions: z.array(Vec3Schema) }),
  })
  .superRefine((format, ctx) => {
    const seen = new Set<string>();
    format.fixtures.forEach((fixture, i) => {
      if (seen.has(fixture.id)) {
        ctx.addIssue({
          code: "custom",
          path: ["fixtures", i, "id"],
          message: `Fixture id "${fixture.id}" is used twice.`,
        });
      }
      seen.add(fixture.id);
    });
    format.openings.forEach((opening, i) => {
      const length = wallLengthCm(format.room, opening.wall);
      if (opening.offsetCm + opening.widthCm > length) {
        ctx.addIssue({
          code: "custom",
          path: ["openings", i],
          message: `Opening ${String(opening.offsetCm)}..${String(opening.offsetCm + opening.widthCm)} cm exceeds the ${opening.wall} wall (${String(length)} cm).`,
        });
      }
    });
  });

export const SlotSchema = z.object({
  id: z.string(),
  fixtureId: z.string(),
  zone: ZoneSchema,
  band: BandSchema,
  row: z.string(),
  order: z.number().int().min(0),
  kind: SlotKindSchema,
  position: Vec3Schema,
  referenceHeightCm: z.number(),
});

export type Room = z.infer<typeof RoomSchema>;
export type Opening = z.infer<typeof OpeningSchema>;
export type Fixture = z.infer<typeof FixtureSchema>;
export type RailFixture = z.infer<typeof RailFixtureSchema>;
export type WallShelfFixture = z.infer<typeof WallShelfFixtureSchema>;
export type TableFixture = z.infer<typeof TableFixtureSchema>;
export type MannequinFixture = z.infer<typeof MannequinFixtureSchema>;
export type StoreFormat = z.infer<typeof StoreFormatSchema>;
export type Slot = z.infer<typeof SlotSchema>;
