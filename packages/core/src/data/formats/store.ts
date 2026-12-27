import { RAIL_DEPTH_CM, WALL_SHELF_DEPTH_CM } from "../../footprint.ts";
import type { Fixture, Room, StoreFormat } from "../../schemas/format.ts";
import { ceilingTrackFor } from "../ceiling-track.ts";
import {
  backWallZ,
  leftWallX,
  mannequin,
  rail,
  rightWallX,
  table,
  wallShelf,
} from "../fixture-builders.ts";

const room: Room = { widthCm: 900, depthCm: 700, heightCm: 320 };

const fixtures: Fixture[] = [
  // Window: facing the street (+z).
  mannequin({ id: "window-mq", zone: "window", x: -300, z: 310, rotationY: 0 }),
  table(
    { id: "window-plinth", zone: "window", x: -130, z: 315, rotationY: 0 },
    { widthCm: 100, depthCm: 50, heightCm: 45, slots: 2 },
  ),
  // Entrance: within 300 cm of the door (x = 200, front wall), facing into the store.
  mannequin({
    id: "entrance-mq",
    zone: "entrance",
    x: 340,
    z: 270,
    rotationY: 180,
  }),
  rail(
    { id: "entrance-rail", zone: "entrance", x: 180, z: 250, rotationY: 180 },
    { lengthCm: 100, barHeightCm: 180, spacingCm: 25 },
  ),
  // Back wall.
  rail(
    {
      id: "back-rail",
      zone: "wall-back",
      x: -250,
      z: backWallZ(room, RAIL_DEPTH_CM),
      rotationY: 0,
    },
    { lengthCm: 225, barHeightCm: 180, spacingCm: 25 },
  ),
  wallShelf(
    {
      id: "back-shelf",
      zone: "wall-back",
      x: 100,
      z: backWallZ(room, WALL_SHELF_DEPTH_CM),
      rotationY: 0,
    },
    { widthCm: 120, levelHeightsCm: [40, 80, 125, 165], slotsPerLevel: 3 },
  ),
  // Side walls.
  rail(
    {
      id: "left-rail",
      zone: "wall-left",
      x: leftWallX(room, RAIL_DEPTH_CM),
      z: -100,
      rotationY: 90,
    },
    { lengthCm: 200, barHeightCm: 180, spacingCm: 25 },
  ),
  rail(
    {
      id: "right-rail",
      zone: "wall-right",
      x: rightWallX(room, RAIL_DEPTH_CM),
      z: -100,
      rotationY: -90,
    },
    { lengthCm: 200, barHeightCm: 180, spacingCm: 25 },
  ),
  // Centre.
  table(
    { id: "center-table", zone: "center", x: 0, z: 0, rotationY: 0 },
    { widthCm: 140, depthCm: 70, heightCm: 80, slots: 4 },
  ),
];

export const store: StoreFormat = {
  id: "store",
  name: "Store",
  room,
  openings: [
    {
      wall: "front",
      kind: "window",
      offsetCm: 60,
      widthCm: 380,
      heightCm: 260,
    },
    { wall: "front", kind: "door", offsetCm: 560, widthCm: 180, heightCm: 250 },
  ],
  openWalls: [],
  fixtures,
  ceilingTrack: ceilingTrackFor(room, fixtures),
};
