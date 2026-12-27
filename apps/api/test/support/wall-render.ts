import type { WallLogEntry } from "../../src/routes/wall.ts";
import {
  fakeImageService,
  type FakeImageServiceOptions,
} from "./fake-image-service.ts";
import { formOf, gradientPng, plainPng, type Rgb } from "./images.ts";
import { wallHarness } from "./wall.ts";

export const WIDTH = 1200;
export const HEIGHT = 800;
export const REGION = { x: 0.375, y: 0.375, width: 0.25, height: 0.25 };
// The frame in pixels: 450..750 across, 300..500 down.
export const FRAME = { left: 450, top: 300, width: 300, height: 200 };
// The crop sent to the service: the frame plus 15 % of its size on each side. The photo's
// borders are too far away for the crop to reach them.
export const CROP = { left: 405, top: 270, width: 390, height: 260 };
export const LIGHT = { kelvin: 3000, intensity: 80 };
export const SKETCH_COLOUR: Rgb = [10, 200, 10];
export const RESULT_COLOUR: Rgb = [200, 10, 10];
export const MODEL_PATH = "/marketing-studio/image";
/** The real path: the fake provider would answer without the service. */
export const REAL = {
  MODEL_PROVIDER: "anthropic",
  ANTHROPIC_API_KEY: "unused",
};

export type Parts = {
  photo?: Uint8Array;
  sketch?: Uint8Array;
  refs?: readonly Uint8Array[];
  spec?: unknown;
  refType?: string;
};

export async function renderForm(parts: Parts = {}): Promise<FormData> {
  const refs = parts.refs ?? [];
  const form = formOf({
    photo: parts.photo ?? (await gradientPng(WIDTH, HEIGHT)),
    sketch: parts.sketch ?? (await plainPng(300, 200, SKETCH_COLOUR)),
    spec: JSON.stringify(
      parts.spec ?? {
        region: REGION,
        light: LIGHT,
        refs: refs.map((_ref, index) => `Product ${String(index + 1)}`),
      },
    ),
  });
  for (const ref of refs) {
    form.append(
      "ref",
      new File([ref], "ref.bin", { type: parts.refType ?? "image/png" }),
    );
  }
  return form;
}

export async function setup(
  service: Partial<FakeImageServiceOptions> = {},
  extra: { onResult?: (entry: WallLogEntry) => void } = {},
) {
  const image = fakeImageService({
    result: await plainPng(CROP.width, CROP.height, RESULT_COLOUR),
    ...service,
  });
  const harness = wallHarness({
    env: REAL,
    wall: {
      higgsfield: image.client,
      newIdempotencyKey: () => "key-1",
      render: { downloadOptions: image.downloadOptions },
    },
    ...(extra.onResult === undefined ? {} : { onWallResult: extra.onResult }),
  });
  return { image, harness };
}

export async function codeOf(response: Response): Promise<string> {
  const body = (await response.json()) as { error: { code: string } };
  return body.error.code;
}

export function pixelOf(
  image: { data: Buffer; width: number },
  x: number,
  y: number,
): number[] {
  const at = (y * image.width + x) * 4;
  return [...image.data.subarray(at, at + 4)];
}
