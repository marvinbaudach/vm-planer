/** Types and settings shared by the photo renderer, the bench page and its panels. */

/** The camera planes of the live view; the photo camera uses the same ones. */
export const CAMERA_NEAR = 0.05;
export const CAMERA_FAR = 50;

/** Path tracer settings. Fixed, so a Blender comparison stays fair; the settings panel shows them. */
export const PHOTO_SETTINGS = {
  /** Light-transport depth, the same as the Blender script's `MAX_BOUNCES`. */
  bounces: 5,
  /** Edge of the square texture array the tracer packs all textures into (three-gpu-pathtracer defaults to 1024). */
  textureSizePx: 2048,
  /** One tile, so one `renderSample()` call adds one whole sample (the default 3 x 3 adds a ninth). */
  tiles: 1,
  /** Time one frame spends sampling before it hands control back, so the page stays responsive. */
  sliceMs: 12,
} as const;

export type PhotoProgress = {
  phase: "building" | "compiling" | "sampling" | "done";
  seconds: number;
  samples: number;
};

/** Everything that shapes the image, copied when the run starts. */
export type PhotoSettings = {
  multiplier: number;
  spotOn: boolean;
  sheenOn: boolean;
  softShadows: boolean;
  hdriOn: boolean;
};

export type PhotoResult = {
  pngUrl: string;
  /** Rendering time from the first accumulated sample on; the shader compile before it is `warmupSeconds`. */
  seconds: number;
  warmupSeconds: number;
  samples: number;
  stoppedBy: "time budget" | "sample target";
  width: number;
  height: number;
  settings: PhotoSettings;
};

/** One render run. A new object starts a new run, so keep the identity while it is active. */
export type PhotoJob = {
  width: number;
  height: number;
  settings: PhotoSettings;
};

export type PhotoCallbacks = {
  onProgress: (progress: PhotoProgress) => void;
  onDone: (result: PhotoResult) => void;
  onFailed: (message: string) => void;
};
