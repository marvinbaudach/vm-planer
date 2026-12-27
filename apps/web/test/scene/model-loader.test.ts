import { afterEach, describe, expect, it, vi } from "vitest";
import { Group } from "three";
import { createModelCache } from "../../src/scene/garments/model-loader.ts";

afterEach(() => {
  vi.restoreAllMocks();
});

describe("createModelCache", () => {
  it("loads a URL once and hands every caller the same result", async () => {
    const scene = new Group();
    const load = vi.fn(() => Promise.resolve(scene));
    const modelFor = createModelCache(load, "the template");
    const first = modelFor("cache-ok.glb");
    expect(modelFor("cache-ok.glb")).toBe(first);
    expect(await first).toEqual({ status: "ready", scene });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it("settles a failed load as `failed` instead of rejecting, and warns once per URL", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const load = vi.fn(() => Promise.reject(new Error("404")));
    const modelFor = createModelCache(load, "the dressed mannequin");
    const url = "cache-missing.glb";
    expect(await modelFor(url)).toEqual({ status: "failed" });
    expect(await modelFor(url)).toEqual({ status: "failed" });
    // A second cache loading the same URL warns no second time.
    expect(await createModelCache(load, "the template")(url)).toEqual({
      status: "failed",
    });
    expect(load).toHaveBeenCalledTimes(2);
    expect(warn).toHaveBeenCalledTimes(1);
    const message = String(warn.mock.calls[0]?.[0]);
    expect(message).toContain(url);
    expect(message).toContain("the dressed mannequin");
  });
});
