import { EXAMPLE_PROJECT } from "@vm-planner/wall";
import { describe, expect, it } from "vitest";
import { createWallApi, type WallApi } from "../../src/wall/api.ts";
import { setLang } from "../../src/wall/lang.ts";
import { inEnglish } from "./english.ts";

const REGION = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const LIGHT = { kelvin: 3200, intensity: 80 };
const PNG = new Uint8Array([137, 80, 78, 71]);

type Call = { readonly url: string; readonly body: unknown };

function setup(answer: unknown): { api: WallApi; calls: Call[] } {
  const calls: Call[] = [];
  const api = createWallApi({
    fetch: (input, init) => {
      calls.push({
        url: typeof input === "string" ? input : "not a string",
        body: init?.body,
      });
      return Promise.resolve(
        new Response(JSON.stringify(answer), {
          status: 200,
          headers: { "content-type": "application/json" },
        }),
      );
    },
  });
  return { api, calls };
}

const blob = (): Blob => new Blob([PNG], { type: "image/png" });

const check = (api: WallApi) =>
  api.checkRender({
    picture: blob(),
    sketch: blob(),
    region: REGION,
    light: LIGHT,
    arrangement: [],
  });

const specOf = (call: Call | undefined): Record<string, unknown> =>
  JSON.parse((call?.body as FormData).get("spec") as string) as Record<
    string,
    unknown
  >;

describe("the language of a model request", () => {
  inEnglish();

  it("goes into the stocking's body in English and stays out of it in German", async () => {
    const { api, calls } = setup({ placements: [], notes: [] });
    await api.arrange("Only coats.", EXAMPLE_PROJECT.fixtures, "boss");
    setLang("de");
    await api.arrange("Nur Mäntel.", EXAMPLE_PROJECT.fixtures, "boss");
    expect(JSON.parse(calls[0]?.body as string)).toEqual({
      guideline: "Only coats.",
      fixtures: EXAMPLE_PROJECT.fixtures,
      collection: "boss",
      lang: "en",
    });
    expect(JSON.parse(calls[1]?.body as string)).not.toHaveProperty("lang");
  });

  it("goes into the check's spec in English and stays out of it in German", async () => {
    const { api, calls } = setup({ verdict: "ok", findings: [] });
    await check(api);
    setLang("de");
    await check(api);
    expect(specOf(calls[0])).toHaveProperty("lang", "en");
    expect(specOf(calls[1])).not.toHaveProperty("lang");
  });

  it("keeps the render spec free of it", async () => {
    const { api, calls } = setup({ jobId: "job-1" });
    await api
      .render({
        photo: blob(),
        sketch: blob(),
        refs: [],
        region: REGION,
        light: LIGHT,
      })
      .catch(() => undefined);
    expect(specOf(calls[0])).not.toHaveProperty("lang");
  });
});
