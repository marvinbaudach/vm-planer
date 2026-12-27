import type { Look } from "@vm-planner/core";

/**
 * The GLB to try for a look. It is always attempted: until it loads, and when
 * the file is missing or broken, the look is dressed on the procedural
 * mannequin (see `LookOnMannequin`), with one warning per URL.
 */
export function lookModelUrl(look: Look): string {
  return look.modelUrl;
}
