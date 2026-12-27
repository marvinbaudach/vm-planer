import { CameraControls } from "@react-three/drei";
import { useThree } from "@react-three/fiber";
import type { StoreFormat } from "@vm-planner/core";
import { useEffect, useRef, type ComponentRef } from "react";
import { PerspectiveCamera } from "three";
import type { CameraPresetId } from "../../state/app-state.ts";
import { MOUSE_BUTTONS, TOUCHES } from "./controls-config.ts";
import {
  cameraPose,
  FIELD_OF_VIEW_DEG,
  maxDistanceM,
  maxPolarAngleFor,
  MAX_POLAR_ANGLE,
  MIN_DISTANCE_M,
} from "./presets.ts";

type Props = {
  format: StoreFormat;
  preset: CameraPresetId;
  /** Changes on every preset request, so choosing the active preset again re-frames it. */
  request: number;
};

/**
 * Orbit controls plus the presets (the detail view of a fixture included):
 * whenever the preset, the format or the request counter changes the camera
 * flies to the preset's pose (the first pose is set without a transition). The viewport is read from the store at
 * that moment, so resizing the window does not undo the user's orbit.
 */
export function CameraRig({ format, preset, request }: Props) {
  const controls = useRef<ComponentRef<typeof CameraControls>>(null);
  const hasFramed = useRef(false);
  const getState = useThree((state) => state.get);

  useEffect(() => {
    const current = controls.current;
    if (!current) return;
    const { camera, size } = getState();
    const fovDeg =
      camera instanceof PerspectiveCamera ? camera.fov : FIELD_OF_VIEW_DEG;
    const { position, target } = cameraPose(format, preset, {
      fovDeg,
      aspect: size.width / Math.max(1, size.height),
    });
    // Before the move, so the new pose is not clamped to the previous pose's limit.
    current.maxPolarAngle = maxPolarAngleFor({ position, target });
    void current.setLookAt(...position, ...target, hasFramed.current);
    hasFramed.current = true;
  }, [format, preset, request, getState]);

  return (
    <CameraControls
      ref={controls}
      makeDefault
      mouseButtons={MOUSE_BUTTONS}
      touches={TOUCHES}
      minDistance={MIN_DISTANCE_M}
      maxDistance={maxDistanceM(format)}
      maxPolarAngle={MAX_POLAR_ANGLE}
    />
  );
}
