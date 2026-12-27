import {
  CollectionIdSchema,
  DEFAULT_COLLECTION_ID,
  FixtureSchema,
  LangSchema,
  collectionById,
} from "@vm-planner/wall";
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { arrangeWall } from "../wall/arrange.ts";
import { startClear } from "../wall/clear.ts";
import {
  MAX_ARRANGE_BODY_BYTES,
  MAX_ARRANGE_FIXTURES,
  MAX_ARRANGE_GUIDELINE_CHARS,
  MAX_ARRANGE_SLOTS,
  MAX_REF_BYTES,
  MAX_REFS,
  MAX_SKETCH_BYTES,
  MAX_UPLOAD_BYTES,
  MAX_WORKING_PHOTO_BYTES,
  VIDEO_MODEL,
} from "../wall/config.ts";
import { detectFixtures } from "../wall/detect.ts";
import { WallError } from "../wall/errors.ts";
import { FAKE_RENDER_JOB_ID } from "../wall/fake-job.ts";
import { FAKE_VIDEO_JOB_ID, FAKE_VIDEO_MP4 } from "../wall/fake-video.ts";
import { inspectImage, toWorkingPhoto } from "../wall/photo.ts";
import { startRender } from "../wall/render.ts";
import { readRenderForm, renderParts } from "../wall/render-upload.ts";
import { cancelVideo, pollVideo, startVideo } from "../wall/video.ts";
import { readVideoForm } from "../wall/video-upload.ts";
import {
  assertWorkingPhoto,
  detectedPart,
  removeUnlistedPart,
  photoPart,
  readForm,
  regionPart,
  wallBodyLimit,
} from "../wall/upload.ts";
import {
  HTTP_ACCEPTED,
  HTTP_NO_CONTENT,
  NO_STORE,
  admit,
  jobIdOf,
  logged,
  type WallRouteDeps,
} from "./wall-common.ts";
import { registerCheckRoute } from "./wall-check.ts";
import { registerJobRoutes } from "./wall-jobs.ts";

export type { WallLogEntry, WallRouteDeps } from "./wall-common.ts";

/** The body of `arrange`; what the fixtures' `slots` hold is ignored. */
const ArrangeRequestSchema = z
  .object({
    guideline: z.string().max(MAX_ARRANGE_GUIDELINE_CHARS),
    fixtures: z.array(FixtureSchema).min(1).max(MAX_ARRANGE_FIXTURES),
    /** The collection by id; the products come from the api's own catalogue. An unknown id is a 400. */
    collection: CollectionIdSchema.default(DEFAULT_COLLECTION_ID),
    /** The page's language: the reasons and notes come back in it. */
    lang: LangSchema.default("de"),
  })
  .refine(
    ({ fixtures }) =>
      new Set(fixtures.map((fixture) => fixture.id)).size === fixtures.length,
    "The fixture ids must be unique.",
  )
  .refine(
    ({ fixtures }) => {
      const slots = fixtures.reduce(
        (sum, fixture) => sum + fixture.columns * fixture.rows,
        0,
      );
      return slots >= 1 && slots <= MAX_ARRANGE_SLOTS;
    },
    `The fixtures must hold 1 to ${String(MAX_ARRANGE_SLOTS)} slots in total.`,
  );

/**
 * The wall routes, all behind the access cookie. Each one runs in this order:
 * auth (401), body size (413), the parts (400), the photo check, the limiter
 * (429), then the work. The one exception is `render`, whose sketch, product
 * photos and spec (400) are checked after the limiter, because checking them
 * decodes the images.
 */
export function wallRoute(deps: WallRouteDeps): Hono {
  const route = new Hono();
  const access = deps.access;

  route.post(
    "/wall/photo",
    logged("photo", deps),
    access,
    wallBodyLimit(MAX_UPLOAD_BYTES),
    async (c) => {
      const form = await readForm(c);
      const file = photoPart(form, MAX_UPLOAD_BYTES);
      const bytes = new Uint8Array(await file.arrayBuffer());
      await inspectImage(bytes);
      admit(deps.limiters.photo, deps.resolveIp(c));
      const png = await toWorkingPhoto(bytes);
      return c.body(new Uint8Array(png), 200, { "Content-Type": "image/png" });
    },
  );

  route.post(
    "/wall/detect",
    logged("detect", deps),
    access,
    wallBodyLimit(MAX_WORKING_PHOTO_BYTES),
    async (c) => {
      const form = await readForm(c);
      const photo = new Uint8Array(
        await photoPart(form, MAX_WORKING_PHOTO_BYTES).arrayBuffer(),
      );
      const region = regionPart(form);
      await assertWorkingPhoto(photo);
      admit(deps.limiters.detect, deps.resolveIp(c));
      const detected = await detectFixtures(photo, region, deps.model, {
        outliner: deps.outliner,
        depth: deps.depth,
        signal: c.req.raw.signal,
      });
      if (deps.outliner !== undefined) {
        c.set(
          "wallOutlines",
          detected.filter((entry) => entry.outline !== undefined).length,
        );
      }
      if (deps.depth !== undefined) {
        c.set(
          "wallDepths",
          detected.filter((entry) => entry.depth !== undefined).length,
        );
      }
      return c.json({ detected });
    },
  );

  route.post(
    "/wall/clear",
    logged("clear", deps),
    access,
    wallBodyLimit(MAX_WORKING_PHOTO_BYTES),
    async (c) => {
      const form = await readForm(c);
      const photo = new Uint8Array(
        await photoPart(form, MAX_WORKING_PHOTO_BYTES).arrayBuffer(),
      );
      const region = regionPart(form);
      const detected = detectedPart(form);
      const removeUnlisted = removeUnlistedPart(form);
      await assertWorkingPhoto(photo);
      if (deps.higgsfield === undefined) {
        throw new WallError(
          "not_configured",
          "Clearing is not set up on this server.",
        );
      }
      admit(deps.limiters.clear, deps.resolveIp(c));
      const jobId = await startClear(photo, region, detected, removeUnlisted, {
        client: deps.higgsfield,
        newIdempotencyKey: deps.newIdempotencyKey,
        signal: c.req.raw.signal,
        onCall: (info) => {
          c.set("wallCall", info);
        },
      });
      return c.json({ jobId }, HTTP_ACCEPTED);
    },
  );

  route.post(
    "/wall/render",
    logged("render", deps),
    access,
    wallBodyLimit(
      MAX_WORKING_PHOTO_BYTES + MAX_SKETCH_BYTES + MAX_REFS * MAX_REF_BYTES,
    ),
    async (c) => {
      const form = await readRenderForm(c);
      const photo = new Uint8Array(
        await photoPart(form, MAX_WORKING_PHOTO_BYTES).arrayBuffer(),
      );
      await assertWorkingPhoto(photo);
      if (deps.fakeRender !== true && deps.higgsfield === undefined) {
        throw new WallError(
          "not_configured",
          "Rendering is not set up on this server.",
        );
      }
      admit(deps.limiters.render, deps.resolveIp(c));
      // After the limiter: the sketch and the refs are fully decoded here.
      const { sketch, refs, spec } = await renderParts(form);
      const jobId =
        deps.fakeRender === true || deps.higgsfield === undefined
          ? FAKE_RENDER_JOB_ID
          : await startRender(photo, sketch, refs, spec, {
              client: deps.higgsfield,
              newIdempotencyKey: deps.newIdempotencyKey,
              signal: c.req.raw.signal,
              onCall: (info) => {
                c.set("wallCall", info);
              },
            });
      return c.json({ jobId }, HTTP_ACCEPTED);
    },
  );

  route.post(
    "/wall/arrange",
    logged("arrange", deps),
    access,
    bodyLimit({
      maxSize: MAX_ARRANGE_BODY_BYTES,
      onError: () => {
        throw new WallError("invalid_input", "The request body is too large.");
      },
    }),
    async (c) => {
      let body: unknown;
      try {
        body = await c.req.json();
      } catch (cause) {
        throw new WallError("invalid_input", "The body must be valid JSON.", {
          cause,
        });
      }
      const request = ArrangeRequestSchema.safeParse(body);
      if (!request.success) {
        throw new WallError(
          "invalid_input",
          request.error.issues[0]?.message ?? "Invalid request.",
        );
      }
      admit(deps.limiters.arrange, deps.resolveIp(c));
      const { placements, notes, stats } = await arrangeWall({
        guideline: request.data.guideline,
        fixtures: request.data.fixtures,
        collection: collectionById(request.data.collection),
        model: deps.model,
        lang: request.data.lang,
      });
      c.set("wallArranged", {
        placed: placements.length,
        dropped: stats.dropped,
        attempts: stats.attempts,
      });
      return c.json({ placements, notes });
    },
  );

  route.post(
    "/wall/video",
    logged("video", deps),
    access,
    wallBodyLimit(MAX_WORKING_PHOTO_BYTES),
    async (c) => {
      const { image, foreground } = await readVideoForm(c);
      await assertWorkingPhoto(image);
      if (deps.fakeRender !== true && deps.higgsfield === undefined) {
        throw new WallError(
          "not_configured",
          "The promo video is not set up on this server.",
        );
      }
      admit(deps.limiters.video, deps.resolveIp(c));
      const jobId =
        deps.fakeRender === true || deps.higgsfield === undefined
          ? FAKE_VIDEO_JOB_ID
          : await startVideo(image, foreground, {
              client: deps.higgsfield,
              newIdempotencyKey: deps.newIdempotencyKey,
              signal: c.req.raw.signal,
              onCall: (info) => {
                c.set("wallCall", info);
              },
            });
      return c.json({ jobId }, HTTP_ACCEPTED);
    },
  );

  route.get(
    "/wall/video/:jobId",
    logged("videoPoll", deps),
    access,
    async (c) => {
      const jobId = jobIdOf(c.req.param("jobId"));
      if (deps.fakeRender !== true && deps.higgsfield === undefined) {
        throw new WallError(
          "not_configured",
          "The promo video is not set up on this server.",
        );
      }
      admit(deps.limiters.videoPoll, deps.resolveIp(c));
      c.set("wallCall", { model: VIDEO_MODEL, requestId: jobId });
      const clip =
        deps.fakeRender === true || deps.higgsfield === undefined
          ? FAKE_VIDEO_MP4
          : await pollVideo(jobId, {
              ...deps.video,
              client: deps.higgsfield,
              signal: c.req.raw.signal,
            });
      if (clip === undefined) {
        return c.json({ status: "pending" }, HTTP_ACCEPTED, NO_STORE);
      }
      return c.body(new Uint8Array(clip), 200, {
        "Content-Type": "video/mp4",
        ...NO_STORE,
      });
    },
  );

  route.delete(
    "/wall/video/:jobId",
    logged("videoCancel", deps),
    access,
    async (c) => {
      const jobId = jobIdOf(c.req.param("jobId"));
      if (deps.fakeRender !== true && deps.higgsfield === undefined) {
        throw new WallError(
          "not_configured",
          "The promo video is not set up on this server.",
        );
      }
      admit(deps.limiters.videoCancel, deps.resolveIp(c));
      c.set("wallCall", { model: VIDEO_MODEL, requestId: jobId });
      if (deps.fakeRender !== true && deps.higgsfield !== undefined) {
        await cancelVideo(jobId, deps.higgsfield);
      }
      return c.body(null, HTTP_NO_CONTENT);
    },
  );
  registerCheckRoute(route, deps);
  registerJobRoutes(route, deps, "render");
  registerJobRoutes(route, deps, "clear");
  return route;
}
