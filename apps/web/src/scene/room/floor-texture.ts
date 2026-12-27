import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from "three";
import {
  FLOOR_SEED,
  FLOOR_TEXTURE_PX,
  FLOOR_TILE_PERIODS,
  OAK_GRAIN_ALPHA,
  OAK_GRAIN_LINES,
  OAK_HUE,
  OAK_HUE_SPREAD,
  OAK_JOINT_COLOR,
  OAK_JOINT_PX,
  OAK_LIGHTNESS,
  OAK_LIGHTNESS_SPREAD,
  OAK_SATURATION,
  OAK_SATURATION_SPREAD,
  PLANK_LENGTH_CM,
  PLANK_WIDTH_CM,
} from "./constants.ts";
import {
  herringboneTileCm,
  herringbonePlanks,
  type HerringboneSpec,
  type Plank,
} from "./herringbone.ts";

const SPEC: HerringboneSpec = {
  plankWidthCm: PLANK_WIDTH_CM,
  plankLengthCm: PLANK_LENGTH_CM,
  periods: FLOOR_TILE_PERIODS,
  seed: FLOOR_SEED,
};

/** Side of one tile of the floor texture, in cm. */
export const FLOOR_TILE_CM = herringboneTileCm(SPEC);

/** Offsets that bring the part of a plank outside the tile back inside. */
const WRAP_STEPS = [-1, 0, 1] as const;

/** A plank's grain: a few faint lines along its length, from its own tone. */
function grainOf(tone: number, count: number): number[] {
  return Array.from(
    { length: count },
    (_, i) =>
      // A cheap deterministic spread; only the look matters.
      (Math.sin((tone + i + 1) * 12.9898) * 43_758.5453) % 1,
  );
}

function paintPlank(
  context: CanvasRenderingContext2D,
  plank: Plank,
  pxPerCm: number,
  tilePx: number,
): void {
  const length = plank.lengthCm * pxPerCm;
  const width = plank.widthCm * pxPerCm;
  const spread = (plank.tone - 0.5) * 2;
  const hue = OAK_HUE + spread * OAK_HUE_SPREAD;
  const saturation =
    OAK_SATURATION + Math.sin(plank.tone * 40) * OAK_SATURATION_SPREAD;
  const lightness =
    OAK_LIGHTNESS + Math.cos(plank.tone * 61) * OAK_LIGHTNESS_SPREAD;
  const grain = grainOf(plank.tone, OAK_GRAIN_LINES);
  for (const dx of WRAP_STEPS) {
    for (const dy of WRAP_STEPS) {
      context.save();
      context.translate(
        plank.centerXCm * pxPerCm + dx * tilePx,
        plank.centerYCm * pxPerCm + dy * tilePx,
      );
      context.rotate(plank.angleRad);
      context.fillStyle = `hsl(${String(hue)} ${String(saturation)}% ${String(lightness)}%)`;
      context.fillRect(
        -length / 2 + OAK_JOINT_PX / 2,
        -width / 2 + OAK_JOINT_PX / 2,
        length - OAK_JOINT_PX,
        width - OAK_JOINT_PX,
      );
      grain.forEach((offset, index) => {
        const dark = index % 2 === 0;
        context.fillStyle = dark
          ? `rgb(80 55 25 / ${String(OAK_GRAIN_ALPHA)})`
          : `rgb(255 245 225 / ${String(OAK_GRAIN_ALPHA)})`;
        context.fillRect(
          -length / 2 + OAK_JOINT_PX,
          offset * (width / 2 - OAK_JOINT_PX),
          length - 2 * OAK_JOINT_PX,
          Math.max(1, width / 24),
        );
      });
      context.restore();
    }
  }
}

let cachedCanvas: HTMLCanvasElement | undefined;

/** The painted tile; drawn once, on first use, and shared by every floor. */
function floorCanvas(): HTMLCanvasElement {
  if (cachedCanvas) return cachedCanvas;
  const canvas = document.createElement("canvas");
  canvas.width = FLOOR_TEXTURE_PX;
  canvas.height = FLOOR_TEXTURE_PX;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("A 2D canvas is not available.");
  context.fillStyle = OAK_JOINT_COLOR;
  context.fillRect(0, 0, FLOOR_TEXTURE_PX, FLOOR_TEXTURE_PX);
  const pxPerCm = FLOOR_TEXTURE_PX / FLOOR_TILE_CM;
  for (const plank of herringbonePlanks(SPEC)) {
    paintPlank(context, plank, pxPerCm, FLOOR_TEXTURE_PX);
  }
  cachedCanvas = canvas;
  return canvas;
}

/** A floor texture for a room of the given size, in cm, with the tile at its true size. */
export function createFloorTexture(
  roomWidthCm: number,
  roomDepthCm: number,
  anisotropy: number,
): CanvasTexture {
  const texture = new CanvasTexture(floorCanvas());
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.repeat.set(roomWidthCm / FLOOR_TILE_CM, roomDepthCm / FLOOR_TILE_CM);
  texture.anisotropy = anisotropy;
  return texture;
}
