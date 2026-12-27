import { fileURLToPath } from "node:url";

/** Directory of the pipeline project, independent of the working directory. */
export const PIPELINE_DIR = fileURLToPath(new URL("..", import.meta.url));
export const PUBLIC_DIR = fileURLToPath(
  new URL("../viewer/public/", import.meta.url),
);
export const MODELS_DIR = fileURLToPath(
  new URL("../viewer/public/models/", import.meta.url),
);
export const HDRI_DIR = fileURLToPath(
  new URL("../viewer/public/hdri/", import.meta.url),
);
