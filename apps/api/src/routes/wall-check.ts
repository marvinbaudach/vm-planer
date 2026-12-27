import { standardsOf } from "@vm-planner/wall";
import type { Hono } from "hono";
import { checkRender } from "../wall/check.ts";
import { MAX_SKETCH_BYTES, MAX_WORKING_PHOTO_BYTES } from "../wall/config.ts";
import { readRenderForm, resultParts } from "../wall/render-upload.ts";
import {
  assertWorkingPhoto,
  photoPart,
  wallBodyLimit,
} from "../wall/upload.ts";
import { NO_STORE, admit, logged, type WallRouteDeps } from "./wall-common.ts";

/**
 * `POST /wall/render/check`: the parts of a render's
 * result request, but `photo` is the finished picture. The model compares the render with the
 * sketch and the stocking list and the answer is the verdict and its findings. The server keeps
 * nothing; the log line carries counts, never the texts.
 */
export function registerCheckRoute(route: Hono, deps: WallRouteDeps): void {
  route.post(
    "/wall/render/check",
    logged("renderCheck", deps),
    deps.access,
    wallBodyLimit(MAX_WORKING_PHOTO_BYTES + MAX_SKETCH_BYTES),
    async (c) => {
      const form = await readRenderForm(c);
      const picture = new Uint8Array(
        await photoPart(form, MAX_WORKING_PHOTO_BYTES).arrayBuffer(),
      );
      const { sketch, spec } = await resultParts(form);
      await assertWorkingPhoto(picture);
      admit(deps.limiters.renderCheck, deps.resolveIp(c));
      c.set("wallCall", { model: deps.model.model, requestId: undefined });
      const { verdict, findings, stats } = await checkRender({
        picture,
        sketch,
        spec,
        standards: standardsOf(spec.collection),
        model: deps.model,
      });
      c.set("wallChecked", {
        verdict,
        findings: findings.length,
        attempts: stats.attempts,
      });
      return c.json({ verdict, findings }, 200, NO_STORE);
    },
  );
}
