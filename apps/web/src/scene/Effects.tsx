import {
  Bloom,
  EffectComposer,
  N8AO,
  ToneMapping,
} from "@react-three/postprocessing";
import { ToneMappingMode } from "postprocessing";
import {
  AO_DISTANCE_FALLOFF,
  AO_INTENSITY,
  AO_RADIUS_M,
  BLOOM_INTENSITY,
  BLOOM_THRESHOLD,
  EFFECTS_MULTISAMPLING,
  TONE_MAPPING,
} from "./lighting/constants.ts";

const TONE_MAPPING_MODES = {
  NEUTRAL: ToneMappingMode.NEUTRAL,
  AGX: ToneMappingMode.AGX,
} as const;

/**
 * Ambient occlusion, subtle bloom and tone mapping. The canvas renders flat
 * (no renderer tone mapping), so the tone mapping is applied exactly once, here.
 */
export function Effects() {
  return (
    <EffectComposer multisampling={EFFECTS_MULTISAMPLING}>
      <N8AO
        aoRadius={AO_RADIUS_M}
        distanceFalloff={AO_DISTANCE_FALLOFF}
        intensity={AO_INTENSITY}
      />
      <Bloom
        mipmapBlur
        intensity={BLOOM_INTENSITY}
        luminanceThreshold={BLOOM_THRESHOLD}
      />
      <ToneMapping mode={TONE_MAPPING_MODES[TONE_MAPPING]} />
    </EffectComposer>
  );
}
