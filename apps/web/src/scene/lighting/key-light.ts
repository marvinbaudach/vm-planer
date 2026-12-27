import type { Room } from "@vm-planner/core";
import { KEY_DIRECTION, KEY_DISTANCE_FACTOR } from "./constants.ts";
import { cmToM, type Tuple3 } from "../units.ts";

export type KeyLightPlacement = {
  /** Metres; the light looks at the room centre on the floor. */
  position: Tuple3;
  /** Half-size of the square the shadow camera covers, in metres. */
  shadowExtent: number;
  far: number;
};

/** The daylight key light: from the front of the store (+Z), above and slightly to the side. */
export function keyLightPlacement(room: Room): KeyLightPlacement {
  const size = cmToM(Math.max(room.widthCm, room.depthCm, room.heightCm));
  const length = Math.hypot(...KEY_DIRECTION);
  const distance = size * KEY_DISTANCE_FACTOR;
  const [dx, dy, dz] = KEY_DIRECTION;
  return {
    position: [
      (dx / length) * distance,
      (dy / length) * distance,
      (dz / length) * distance,
    ],
    // The room's diagonal, halved, covers it from any direction with room to spare.
    shadowExtent: Math.hypot(cmToM(room.widthCm), cmToM(room.depthCm)) / 2,
    far: distance * 2.5,
  };
}
