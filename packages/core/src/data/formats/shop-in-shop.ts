import { RAIL_DEPTH_CM, WALL_SHELF_DEPTH_CM } from "../../footprint.ts";
import type { Fixture, Room, StoreFormat } from "../../schemas/format.ts";
import { ceilingTrackFor } from "../ceiling-track.ts";
import {
  backWallZ,
  leftWallX,
  mannequin,
  rail,
  wallShelf,
} from "../fixture-builders.ts";

const room: Room = { widthCm: 500, depthCm: 400, heightCm: 300 };

/** No window, no right wall and no centre: front and right are open aisle sides. */
const fixtures: Fixture[] = [
  // Entrance: within 150 cm of the open front, facing into the shop.
  mannequin({
    id: "entrance-mq",
    zone: "entrance",
    x: 80,
    z: 140,
    rotationY: 180,
  }),
  rail(
    { id: "entrance-rail", zone: "entrance", x: -100, z: 150, rotationY: 180 },
    { lengthCm: 100, barHeightCm: 180, spacingCm: 25 },
  ),
  // Back wall.
  rail(
    {
      id: "back-rail",
      zone: "wall-back",
      x: -30,
      z: backWallZ(room, RAIL_DEPTH_CM),
      rotationY: 0,
    },
    { lengthCm: 200, barHeightCm: 180, spacingCm: 25 },
  ),
  wallShelf(
    {
      id: "back-shelf",
      zone: "wall-back",
      x: 170,
      z: backWallZ(room, WALL_SHELF_DEPTH_CM),
      rotationY: 0,
    },
    { widthCm: 100, levelHeightsCm: [40, 85, 125], slotsPerLevel: 2 },
  ),
  // Left wall.
  rail(
    {
      id: "left-rail",
      zone: "wall-left",
      x: leftWallX(room, RAIL_DEPTH_CM),
      z: 0,
      rotationY: 90,
    },
    { lengthCm: 150, barHeightCm: 150, spacingCm: 25 },
  ),
];

export const shopInShop: StoreFormat = {
  id: "shop-in-shop",
  name: "Shop-in-Shop",
  room,
  openings: [],
  openWalls: ["front", "right"],
  fixtures,
  ceilingTrack: ceilingTrackFor(room, fixtures),
};
