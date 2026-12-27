import { CameraControlsImpl } from "@react-three/drei";
import { describe, expect, it } from "vitest";
import {
  MOUSE_BUTTONS,
  TOUCHES,
} from "../../src/scene/camera/controls-config.ts";

const { ACTION } = CameraControlsImpl;

const TRUCKING: readonly number[] = [
  ACTION.TRUCK,
  ACTION.SCREEN_PAN,
  ACTION.OFFSET,
  ACTION.TOUCH_TRUCK,
  ACTION.TOUCH_SCREEN_PAN,
  ACTION.TOUCH_OFFSET,
  ACTION.TOUCH_DOLLY_TRUCK,
  ACTION.TOUCH_DOLLY_SCREEN_PAN,
  ACTION.TOUCH_DOLLY_OFFSET,
  ACTION.TOUCH_ZOOM_TRUCK,
  ACTION.TOUCH_ZOOM_SCREEN_PAN,
  ACTION.TOUCH_ZOOM_OFFSET,
];

describe("camera controls", () => {
  it("never moves the orbit target, so the camera cannot leave the room or sink below the floor", () => {
    const bound: number[] = [
      ...Object.values(MOUSE_BUTTONS),
      ...Object.values(TOUCHES),
    ];
    for (const action of bound) expect(TRUCKING).not.toContain(action);
  });

  it("still orbits with the left button and one finger and dollies with the wheel and two fingers", () => {
    expect(MOUSE_BUTTONS.left).toBe(ACTION.ROTATE);
    expect(MOUSE_BUTTONS.wheel).toBe(ACTION.DOLLY);
    expect(TOUCHES.one).toBe(ACTION.TOUCH_ROTATE);
    expect(TOUCHES.two).toBe(ACTION.TOUCH_DOLLY);
  });
});
