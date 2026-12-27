import { useState } from "react";
import { Object3D } from "three";
import type { Mood } from "../../state/app-state.ts";
import type { DerivedView } from "../../state/derive.ts";
import {
  BOUNCE_DIRECTION,
  BOUNCE_DISTANCE_M,
  KEY_SHADOW_NEAR_M,
  KEY_SHADOW_RADIUS,
  LIGHT_DECAY,
  SHADOW_BIAS,
  SHADOW_MAP_SIZE,
  SHADOW_NORMAL_BIAS,
  SPOT_SHADOW_FAR_M,
  SPOT_SHADOW_NEAR_M,
} from "./constants.ts";
import { keyLightPlacement } from "./key-light.ts";
import { kelvinToHex } from "./kelvin.ts";
import { moodLighting } from "./moods.ts";
import { Backdrop } from "../room/Backdrop.tsx";
import { planSpots, type SpotPlan } from "./spots.ts";

type SpotProps = { plan: SpotPlan };

/** One track spot. Its target is an object of its own, because a spot only aims at a node in the scene. */
function TrackSpot({ plan }: SpotProps) {
  const [target] = useState(() => new Object3D());
  return (
    <>
      <spotLight
        position={[...plan.position]}
        target={target}
        color={plan.color}
        intensity={plan.intensityCd}
        angle={plan.angleRad}
        penumbra={plan.penumbra}
        decay={LIGHT_DECAY}
        castShadow={plan.castShadow}
        shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
        shadow-bias={SHADOW_BIAS}
        shadow-normalBias={SHADOW_NORMAL_BIAS}
        shadow-camera-near={SPOT_SHADOW_NEAR_M}
        shadow-camera-far={SPOT_SHADOW_FAR_M}
      />
      <primitive object={target} position={[...plan.target]} />
    </>
  );
}

type Props = {
  view: DerivedView;
  mood: Mood;
};

/**
 * The backdrop, the hemisphere fill, the ceiling-track spots of the format with the mood's
 * intensity, colour and aim, and in the daylight mood the key light from the
 * front of the store.
 * The spots stay mounted across moods; only their parameters change.
 */
export function Lights({ view, mood }: Props) {
  const plans = planSpots(view.format, view.heroTargets, mood);
  const { key, hemisphere, backdrop, bounce } = moodLighting(mood);
  const placement = keyLightPlacement(view.format.room);
  const extent = placement.shadowExtent;
  const [bounceX, bounceY, bounceZ] = BOUNCE_DIRECTION;
  return (
    <>
      <Backdrop sky={backdrop.sky} ground={backdrop.ground} />
      <hemisphereLight
        color={hemisphere.sky}
        groundColor={hemisphere.ground}
        intensity={hemisphere.intensity}
      />
      {plans.map((plan) => (
        <TrackSpot key={plan.index} plan={plan} />
      ))}
      {bounce && (
        <directionalLight
          position={[
            bounceX * BOUNCE_DISTANCE_M,
            bounceY * BOUNCE_DISTANCE_M,
            bounceZ * BOUNCE_DISTANCE_M,
          ]}
          color={bounce.color}
          intensity={bounce.intensity}
        />
      )}
      {key && (
        <directionalLight
          // The shadow camera's projection is only built with the shadow map,
          // so a new room needs a new light to get its own frustum.
          key={view.format.id}
          position={[...placement.position]}
          color={kelvinToHex(key.kelvin)}
          intensity={key.intensity}
          castShadow
          shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
          shadow-bias={SHADOW_BIAS}
          shadow-normalBias={SHADOW_NORMAL_BIAS}
          shadow-radius={KEY_SHADOW_RADIUS}
          shadow-camera-left={-extent}
          shadow-camera-right={extent}
          shadow-camera-top={extent}
          shadow-camera-bottom={-extent}
          shadow-camera-near={KEY_SHADOW_NEAR_M}
          shadow-camera-far={placement.far}
        />
      )}
    </>
  );
}
