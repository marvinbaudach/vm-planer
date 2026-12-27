import type { Hono } from "hono";
import { finishClear } from "../wall/clear.ts";
import {
  CLEAR_MODEL,
  MAX_SKETCH_BYTES,
  MAX_WORKING_PHOTO_BYTES,
  RENDER_MODEL,
  type WallRoute,
} from "../wall/config.ts";
import { WallError } from "../wall/errors.ts";
import { askOnce, cancelJob, failureOf } from "../wall/job.ts";
import { finishRender, renderFake } from "../wall/render.ts";
import { readRenderForm, resultParts } from "../wall/render-upload.ts";
import {
  assertWorkingPhoto,
  optionalDetectedPart,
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

type JobName = "render" | "clear";

/** What differs between the render's job routes and the clear's. */
type JobKind = {
  readonly model: string;
  readonly notConfigured: string;
  /** The request's body limit: the parts the start carried, less the product photos. */
  readonly resultBodyBytes: number;
  /** Whether this server can answer for the job: a key, or the fake provider (render only). */
  readonly configured: (deps: WallRouteDeps) => boolean;
};

const KINDS: Readonly<Record<JobName, JobKind>> = {
  render: {
    model: RENDER_MODEL,
    notConfigured: "Rendering is not set up on this server.",
    resultBodyBytes: MAX_WORKING_PHOTO_BYTES + MAX_SKETCH_BYTES,
    configured: (deps) =>
      deps.fakeRender === true || deps.higgsfield !== undefined,
  },
  clear: {
    model: CLEAR_MODEL,
    notConfigured: "Clearing is not set up on this server.",
    resultBodyBytes: MAX_WORKING_PHOTO_BYTES,
    configured: (deps) => deps.higgsfield !== undefined,
  },
};

const routeOf = (
  name: JobName,
  suffix: "Poll" | "Result" | "Cancel",
): WallRoute => `${name}${suffix}`;

/**
 * The three routes that follow a start (`POST /api/wall/<name>`), for `render` or `clear`:
 *
 * - `GET /wall/<name>/:jobId` asks Higgsfield once: 202 pending or 200 ready.
 * - `POST /wall/<name>/:jobId/result` asks once more and answers the PNG, or 202 pending. The
 *   server keeps no photo, so the request carries what the start carried; collecting twice gives
 *   the same PNG and submits nothing.
 * - `DELETE /wall/<name>/:jobId` cancels, best effort, and answers 204.
 */
export function registerJobRoutes(
  route: Hono,
  deps: WallRouteDeps,
  name: JobName,
): void {
  const kind = KINDS[name];
  const access = deps.access;
  const base = `/wall/${name}/:jobId`;
  const assertConfigured = (): void => {
    if (!kind.configured(deps)) {
      throw new WallError("not_configured", kind.notConfigured);
    }
  };
  const isFake = deps.fakeRender === true && name === "render";

  route.get(base, logged(routeOf(name, "Poll"), deps), access, async (c) => {
    const jobId = jobIdOf(c.req.param("jobId") ?? "");
    assertConfigured();
    admit(deps.limiters[routeOf(name, "Poll")], deps.resolveIp(c));
    c.set("wallCall", { model: kind.model, requestId: jobId });
    if (!isFake && deps.higgsfield !== undefined) {
      const asked = await askOnce(deps.higgsfield, jobId, c.req.raw.signal);
      if (asked.state === "failed") throw failureOf(asked);
      if (asked.state === "pending") {
        return c.json({ status: "pending" }, HTTP_ACCEPTED, NO_STORE);
      }
    }
    return c.json({ status: "ready" }, 200, NO_STORE);
  });

  route.post(
    `${base}/result`,
    logged(routeOf(name, "Result"), deps),
    access,
    wallBodyLimit(kind.resultBodyBytes),
    async (c) => {
      const jobId = jobIdOf(c.req.param("jobId") ?? "");
      const form = await (name === "render" ? readRenderForm(c) : readForm(c));
      const photo = new Uint8Array(
        await photoPart(form, MAX_WORKING_PHOTO_BYTES).arrayBuffer(),
      );
      const signal = c.req.raw.signal;
      const client = deps.higgsfield;
      let collect: () => Promise<Buffer | undefined>;
      if (name === "render") {
        // Run after the limiter: the sketch is fully decoded here.
        collect = async () => {
          const { sketch, spec } = await resultParts(form);
          return isFake || client === undefined
            ? renderFake(photo, sketch, spec.region)
            : finishRender(jobId, photo, spec, {
                ...deps.render,
                client,
                signal,
                onPlaced: (alignment, edgeShifts) => {
                  c.set("wallAlignment", alignment);
                  c.set("wallEdgeShifts", edgeShifts);
                },
              });
        };
      } else {
        const region = regionPart(form);
        const detected = optionalDetectedPart(form);
        collect = () =>
          client === undefined
            ? Promise.resolve(undefined)
            : finishClear(jobId, photo, region, detected, {
                ...deps.clear,
                client,
                signal,
              });
      }
      await assertWorkingPhoto(photo);
      assertConfigured();
      admit(deps.limiters[routeOf(name, "Result")], deps.resolveIp(c));
      c.set("wallCall", { model: kind.model, requestId: jobId });
      const png = await collect();
      if (png === undefined) {
        return c.json({ status: "pending" }, HTTP_ACCEPTED, NO_STORE);
      }
      return c.body(new Uint8Array(png), 200, {
        "Content-Type": "image/png",
        ...NO_STORE,
      });
    },
  );

  route.delete(
    base,
    logged(routeOf(name, "Cancel"), deps),
    access,
    async (c) => {
      const jobId = jobIdOf(c.req.param("jobId") ?? "");
      assertConfigured();
      admit(deps.limiters[routeOf(name, "Cancel")], deps.resolveIp(c));
      c.set("wallCall", { model: kind.model, requestId: jobId });
      if (!isFake && deps.higgsfield !== undefined) {
        await cancelJob(jobId, deps.higgsfield);
      }
      return c.body(null, HTTP_NO_CONTENT);
    },
  );
}
