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

const room: Room = { widthCm: 1400, depthCm: 1000, heightCm: 400 };
const SHELF_LEVELS_CM = [40, 80, 125, 165];

const fixtures: Fixture[] = [
  // Window: two mannequins and a plinth, facing the street (+z).
  mannequin({
    id: "window-mq-1",
    zone: "window",
    x: -470,
    z: 450,
    rotationY: 0,
  }),
  mannequin({
    id: "window-mq-2",
    zone: "window",
    x: 410,
    z: 450,
    rotationY: 0,
  }),
  table(
    { id: "window-plinth", zone: "window", x: -330, z: 440, rotationY: 0 },
    { widthCm: 120, depthCm: 60, heightCm: 45, slots: 3 },
  ),
  // Entrance: within 300 cm of the door (x = 0, front wall), facing into the store.
  mannequin({
    id: "entrance-mq",
    zone: "entrance",
    x: 150,
    z: 330,
    rotationY: 180,
  }),
  rail(
    { id: "entrance-rail", zone: "entrance", x: -200, z: 330, rotationY: 180 },
    { lengthCm: 150, barHeightCm: 180, spacingCm: 25 },
  ),
  table(
    { id: "entrance-table", zone: "entrance", x: 0, z: 250, rotationY: 180 },
    { widthCm: 160, depthCm: 80, heightCm: 80, slots: 4 },
  ),
  // Back wall.
  rail(
    {
      id: "back-rail-1",
      zone: "wall-back",
      x: -400,
      z: backWallZ(room, RAIL_DEPTH_CM),
      rotationY: 0,
    },
    { lengthCm: 225, barHeightCm: 180, spacingCm: 25 },
  ),
  rail(
    {
      id: "back-rail-2",
      zone: "wall-back",
      x: -150,
      z: backWallZ(room, RAIL_DEPTH_CM),
      rotationY: 0,
    },
    { lengthCm: 225, barHeightCm: 180, spacingCm: 25 },
  ),
  wallShelf(
    {
      id: "back-shelf",
      zone: "wall-back",
      x: 150,
      z: backWallZ(room, WALL_SHELF_DEPTH_CM),
      rotationY: 0,
    },
    { widthCm: 160, levelHeightsCm: SHELF_LEVELS_CM, slotsPerLevel: 4 },
  ),
  // Left wall: a double hang.
  rail(
    {
      id: "left-rail-upper",
      zone: "wall-left",
      x: leftWallX(room, RAIL_DEPTH_CM),
      z: -300,
      rotationY: 90,
    },
    { lengthCm: 225, barHeightCm: 220, spacingCm: 25 },
  ),
  rail(
    {
      id: "left-rail-lower",
      zone: "wall-left",
      x: leftWallX(room, RAIL_DEPTH_CM),
      z: -300,
      rotationY: 90,
    },
    { lengthCm: 225, barHeightCm: 120, spacingCm: 25 },
  ),
  // Right wall.
  rail(
    {
      id: "right-rail",
      zone: "wall-right",
      x: rightWallX(room, RAIL_DEPTH_CM),
      z: -300,
      rotationY: -90,
    },
    { lengthCm: 225, barHeightCm: 180, spacingCm: 25 },
  ),
  wallShelf(
    {
      id: "right-shelf",
      zone: "wall-right",
      x: rightWallX(room, WALL_SHELF_DEPTH_CM),
      z: 100,
      rotationY: -90,
    },
    { widthCm: 120, levelHeightsCm: SHELF_LEVELS_CM, slotsPerLevel: 3 },
  ),
  // Centre.
  table(
    { id: "center-table-1", zone: "center", x: -200, z: -50, rotationY: 0 },
    { widthCm: 160, depthCm: 80, heightCm: 80, slots: 4 },
  ),
  table(
    { id: "center-table-2", zone: "center", x: 200, z: -50, rotationY: 0 },
    { widthCm: 160, depthCm: 80, heightCm: 80, slots: 4 },
  ),
];

export const flagship: StoreFormat = {
  id: "flagship",
  name: "Flagship",
  room,
  openings: [
    {
      wall: "front",
      kind: "window",
      offsetCm: 80,
      widthCm: 420,
      heightCm: 300,
    },
    { wall: "front", kind: "door", offsetCm: 600, widthCm: 200, heightCm: 270 },
    {
      wall: "front",
      kind: "window",
      offsetCm: 900,
      widthCm: 420,
      heightCm: 300,
    },
  ],
  openWalls: [],
  fixtures,
  ceilingTrack: ceilingTrackFor(room, fixtures),
};
