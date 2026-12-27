import { Environment, OrbitControls, SoftShadows } from "@react-three/drei";
import { extend, useFrame } from "@react-three/fiber";
import {
  Bloom,
  EffectComposer,
  N8AO,
  ToneMapping,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import { useState } from "react";
import { DoubleSide, Object3D } from "three";
import { PhysicalSpotLight } from "three-gpu-pathtracer";
import { spotIntensityCd, type Scene } from "../../../src/schemas/scene.ts";
import { Garment } from "../shared/Garment.tsx";
import { Hanger } from "../shared/Hanger.tsx";
import { garmentPosition } from "../shared/layout.ts";
import { Rail } from "../shared/Rail.tsx";
import { publicUrl } from "../shared/fetch-json.ts";
import type { PhotoCallbacks, PhotoJob } from "./photo.ts";
import { PhotoRenderer } from "./PhotoRenderer.tsx";

extend({ PhysicalSpotLight });

const DEG = Math.PI / 180;
const BLOOM_INTENSITY = 0.15;
const BLOOM_THRESHOLD = 0.9;
const SHADOW_MAP_SIZE = 2048;
const LIGHT_DECAY = 2;

type Props = {
  scene: Scene;
  hdriAvailable: boolean;
  spotOn: boolean;
  sheenOn: boolean;
  softShadows: boolean;
  /** Spot intensity multiplier on top of the documented watts-to-candela conversion. */
  multiplier: number;
  /** Non-null while a photo renders; the live post-processing stack is then off. */
  photo: PhotoJob | null;
  photoCallbacks: PhotoCallbacks;
  onFrame: () => void;
};

/** The planned live stack: HDRI environment, soft shadows, N8AO, subtle bloom and AgX tone mapping. */
export function LiveScene({
  scene,
  hdriAvailable,
  spotOn,
  sheenOn,
  softShadows,
  multiplier,
  photo,
  photoCallbacks,
  onFrame,
}: Props) {
  const [spotTarget] = useState(() => {
    const target = new Object3D();
    target.position.set(...scene.spot.target);
    return target;
  });

  useFrame(onFrame);

  return (
    <>
      {hdriAvailable && (
        <Environment
          files={publicUrl(scene.hdri.file)}
          environmentIntensity={scene.hdri.intensity}
        />
      )}
      {softShadows && <SoftShadows />}

      <physicalSpotLight
        position={scene.spot.position}
        target={spotTarget}
        visible={spotOn}
        color={scene.spot.color}
        angle={scene.spot.angleDeg * DEG}
        penumbra={scene.spot.penumbra}
        radius={scene.spot.radiusM}
        intensity={spotIntensityCd(scene.spot.powerW, multiplier)}
        decay={LIGHT_DECAY}
        castShadow
        shadow-mapSize={[SHADOW_MAP_SIZE, SHADOW_MAP_SIZE]}
        shadow-bias={-0.0004}
      />
      <primitive object={spotTarget} />

      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[scene.floor.widthM, scene.floor.depthM]} />
        <meshStandardMaterial color={scene.floor.color} roughness={0.8} />
      </mesh>
      <mesh position={[0, scene.wall.heightM / 2, scene.wall.z]} receiveShadow>
        <planeGeometry args={[scene.wall.widthM, scene.wall.heightM]} />
        <meshStandardMaterial
          color={scene.wall.color}
          roughness={0.9}
          side={DoubleSide}
        />
      </mesh>
      <Rail
        lengthM={scene.rail.lengthM}
        heightM={scene.rail.heightM}
        radiusM={scene.rail.radiusM}
        z={scene.rail.z}
        wallZ={scene.wall.z}
      />
      {scene.garments.map((garment) => {
        const position = garmentPosition(scene, garment.x);
        return (
          <group key={garment.url}>
            <group position={position}>
              <Hanger hookRiseM={scene.rail.hookRiseM} />
            </group>
            <Garment
              url={publicUrl(garment.url)}
              position={position}
              sheenOn={sheenOn}
            />
          </group>
        );
      })}

      <OrbitControls makeDefault target={scene.camera.target} />

      <PhotoRenderer
        job={photo}
        camera={scene.camera}
        timeBudgetS={scene.render.timeBudgetS}
        sampleTarget={scene.render.sampleTarget}
        {...photoCallbacks}
      />
      {!photo && (
        <EffectComposer multisampling={0}>
          <N8AO aoRadius={0.35} distanceFalloff={1} intensity={2} />
          <Bloom
            mipmapBlur
            intensity={BLOOM_INTENSITY}
            luminanceThreshold={BLOOM_THRESHOLD}
          />
          <ToneMapping mode={ToneMappingMode.AGX} />
        </EffectComposer>
      )}
    </>
  );
}
