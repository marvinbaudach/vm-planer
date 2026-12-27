import {
  PerspectiveCamera,
  type Camera,
  type WebGLRenderer,
  Vector2,
} from "three";
import { WebGLPathTracer } from "three-gpu-pathtracer";
import type { Scene as SceneSpec } from "../../../src/schemas/scene.ts";
import { CAMERA_FAR, CAMERA_NEAR, PHOTO_SETTINGS } from "./photo.ts";

/** A tracer that renders whole samples, with the fixed settings of the comparison. */
export function createPathTracer(gl: WebGLRenderer): WebGLPathTracer {
  const tracer = new WebGLPathTracer(gl);
  tracer.bounces = PHOTO_SETTINGS.bounces;
  tracer.tiles.set(PHOTO_SETTINGS.tiles, PHOTO_SETTINGS.tiles);
  tracer.textureSize.set(
    PHOTO_SETTINGS.textureSizePx,
    PHOTO_SETTINGS.textureSizePx,
  );
  tracer.renderDelay = 0;
  tracer.minSamples = 0;
  tracer.fadeDuration = 0;
  tracer.rasterizeScene = false;
  tracer.dynamicLowRes = false;
  return tracer;
}

/** The camera of `scene.camera`, at the aspect of the output (the field of view is vertical). */
export function createPhotoCamera(
  spec: SceneSpec["camera"],
  width: number,
  height: number,
): Camera {
  const camera = new PerspectiveCamera(
    spec.fovDeg,
    width / height,
    CAMERA_NEAR,
    CAMERA_FAR,
  );
  camera.position.set(...spec.position);
  camera.lookAt(...spec.target);
  camera.updateMatrixWorld();
  return camera;
}

const syncPixel = new Float32Array(4);

/**
 * Blocks until the GPU has finished the work submitted so far. WebGL calls return immediately, so
 * without this a timestamp measures submission, not rendering. A one-pixel readback of the
 * accumulation target is a reliable barrier; `finish()` alone is not in every browser.
 */
export function syncGpu(gl: WebGLRenderer, tracer: WebGLPathTracer): void {
  gl.getContext().finish();
  gl.readRenderTargetPixels(tracer.target, 0, 0, 1, 1, syncPixel);
}

/** Throws when the drawing buffer is not the size of the photo (R3F resizes it with the window). */
export function assertDrawingBufferSize(
  gl: WebGLRenderer,
  width: number,
  height: number,
): void {
  const size = gl.getDrawingBufferSize(new Vector2());
  if (size.x !== width || size.y !== height) {
    throw new Error(
      `the canvas was resized to ${size.x}x${size.y} during the render (expected ${width}x${height}); render again`,
    );
  }
}

type Disposable = { dispose: () => void };

const isDisposable = (value: unknown): value is Disposable =>
  typeof value === "object" &&
  value !== null &&
  "dispose" in value &&
  typeof value.dispose === "function";

function field(owner: unknown, key: string): unknown {
  return typeof owner === "object" && owner !== null && key in owner
    ? (owner as Record<string, unknown>)[key]
    : undefined;
}

/** Fields of the path tracer's material that hold GPU textures and are not freed by `dispose()`. */
const MATERIAL_RESOURCES = [
  "bvh",
  "attributesArray",
  "materialIndexAttribute",
  "materials",
  "textures",
  "envMapInfo",
  "iesProfiles",
] as const;

/**
 * `WebGLPathTracer.dispose()` frees only the main renderer's targets and its quad. This also frees
 * the low-resolution renderer's targets, the textures behind the material's uniforms (BVH,
 * vertex attributes, texture array, environment importance map, lights) and the background
 * textures, all of which are private fields of three-gpu-pathtracer 0.0.28. Anything that is
 * missing or has no `dispose()` is skipped.
 */
export function disposePathTracer(tracer: WebGLPathTracer): void {
  const material = field(field(tracer, "_pathTracer"), "material");
  for (const key of MATERIAL_RESOURCES) {
    const resource = field(material, key);
    if (isDisposable(resource)) resource.dispose();
  }
  // The lights struct has no dispose(); its data lives in one texture.
  const lightsTexture = field(field(material, "lights"), "tex");
  if (isDisposable(lightsTexture)) lightsTexture.dispose();
  for (const key of [
    "_lowResPathTracer",
    "_colorBackground",
    "_internalBackground",
  ]) {
    const resource = field(tracer, key);
    if (isDisposable(resource)) resource.dispose();
  }
  tracer.dispose();
}
