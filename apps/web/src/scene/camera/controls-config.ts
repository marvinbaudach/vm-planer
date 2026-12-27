import { CameraControlsImpl } from "@react-three/drei";

const { ACTION } = CameraControlsImpl;

/**
 * Orbit and dolly only. Truck (the default for the right button and for two
 * fingers) moves target and camera in the screen plane, which lets the camera
 * leave the room or sink below the floor; `maxPolarAngle` only bounds it
 * relative to the target.
 */
export const MOUSE_BUTTONS = {
  left: ACTION.ROTATE,
  middle: ACTION.DOLLY,
  right: ACTION.NONE,
  wheel: ACTION.DOLLY,
} as const;

export const TOUCHES = {
  one: ACTION.TOUCH_ROTATE,
  two: ACTION.TOUCH_DOLLY,
  three: ACTION.NONE,
} as const;
