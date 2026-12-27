// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { EXAMPLE_PROJECT } from "@vm-planner/wall";
import {
  ARRANGE_TIMEOUT_MS,
  CHECK_TIMEOUT_MS,
  VIDEO_DEADLINE_MS,
  VIDEO_POLL_FAILURES,
  VIDEO_POLL_INTERVAL_MS,
  VIDEO_START_TIMEOUT_MS,
  createWallApi,
  type ApiErrorCode,
  type WallApi,
} from "../../src/wall/api.ts";

type Call = {
  readonly url: string;
  readonly method: string | undefined;
  readonly form: FormData;
  readonly body: unknown;
  readonly headers: HeadersInit | undefined;
  readonly signal: AbortSignal | undefined;
};

const REGION = { x: 0.2, y: 0.1, width: 0.5, height: 0.6 };
const PNG_BYTES = new Uint8Array([137, 80, 78, 71]);

const pngResponse = (): Response =>
  new Response(PNG_BYTES, {
    status: 200,
    headers: { "content-type": "image/png" },
  });

const jsonResponse = (status: number, body: unknown): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });

function setup(respond: () => Response | Promise<Response>): {
  readonly api: WallApi;
  readonly calls: Call[];
} {
  const calls: Call[] = [];
  const api = createWallApi({
    fetch: (input, init) => {
      calls.push({
        url: typeof input === "string" ? input : "not a string",
        method: init?.method,
        form: init?.body as FormData,
        body: init?.body,
        headers: init?.headers,
        signal: init?.signal ?? undefined,
      });
      return Promise.resolve(respond());
    },
  });
  return { api, calls };
}

const photo = (): Blob => new Blob([PNG_BYTES], { type: "image/png" });
const upload = (): File =>
  new File([PNG_BYTES], "shop.jpg", { type: "image/jpeg" });

describe("preparePhoto", () => {
  it("posts the file as the part photo and returns the png", async () => {
    const { api, calls } = setup(pngResponse);
    const result = await api.preparePhoto(upload());
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("/api/wall/photo");
    expect(calls[0]?.method).toBe("POST");
    const part = calls[0]?.form.get("photo");
    expect(part).toBeInstanceOf(File);
    expect((part as File).name).toBe("shop.jpg");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.value.type).toBe("image/png");
      expect(new Uint8Array(await result.value.arrayBuffer())).toEqual(
        PNG_BYTES,
      );
    }
  });

  it("counts a body that is not a png as model_failed", async () => {
    const { api } = setup(
      () =>
        new Response("<html></html>", {
          status: 200,
          headers: { "content-type": "text/html" },
        }),
    );
    expect(await api.preparePhoto(upload())).toEqual({
      ok: false,
      code: "model_failed",
    });
  });

  it("counts an empty png body as model_failed", async () => {
    const { api } = setup(
      () =>
        new Response(new Uint8Array(0), {
          status: 200,
          headers: { "content-type": "image/png" },
        }),
    );
    expect(await api.preparePhoto(upload())).toEqual({
      ok: false,
      code: "model_failed",
    });
  });
});

describe("detect", () => {
  it("posts photo and region and returns the detected entries", async () => {
    const entries = [
      { type: "rail", x: 0.2, width: 0.3 },
      { type: "cabinet", x: 0.6, width: 0.1 },
    ];
    const { api, calls } = setup(() =>
      jsonResponse(200, { detected: entries }),
    );
    const result = await api.detect(photo(), REGION);
    expect(calls[0]?.url).toBe("/api/wall/detect");
    expect(calls[0]?.form.get("photo")).toBeInstanceOf(Blob);
    expect(JSON.parse(calls[0]?.form.get("region") as string)).toEqual(REGION);
    expect(calls[0]?.form.has("detected")).toBe(false);
    expect(result).toEqual({ ok: true, value: entries });
  });

  it("passes the box of an entry on, and accepts entries without one", async () => {
    const entries = [
      { type: "rail", x: 0.2, width: 0.3, y: 0.1, height: 0.5 },
      { type: "cabinet", x: 0.6, width: 0.1 },
    ];
    const { api } = setup(() => jsonResponse(200, { detected: entries }));
    expect(await api.detect(photo(), REGION)).toEqual({
      ok: true,
      value: entries,
    });
  });

  it("passes a reported empty true on and drops a value that is not a boolean, the entry stays", async () => {
    const { api } = setup(() =>
      jsonResponse(200, {
        detected: [
          {
            type: "rail",
            x: 0.1,
            width: 0.2,
            y: 0.1,
            height: 0.5,
            empty: true,
          },
          { type: "rail", x: 0.4, width: 0.2, empty: "yes" },
        ],
      }),
    );
    const result = await api.detect(photo(), REGION);
    expect(result.ok && result.value.map((entry) => entry.empty)).toEqual([
      true,
      undefined,
    ]);
  });

  it("passes a valid outline on", async () => {
    const outline = [
      [
        [0.2, 0.1],
        [0.5, 0.1],
        [0.5, 0.6],
      ],
    ];
    const { api } = setup(() =>
      jsonResponse(200, {
        detected: [
          { type: "rail", x: 0.2, width: 0.3, y: 0.1, height: 0.5, outline },
        ],
      }),
    );
    const result = await api.detect(photo(), REGION);
    expect(result.ok && result.value[0]?.outline).toEqual(outline);
  });

  it("passes a measured depth on and drops an invalid one, the entry stays", async () => {
    const { api } = setup(() =>
      jsonResponse(200, {
        detected: [
          {
            type: "table",
            x: 0.1,
            width: 0.3,
            y: 0.5,
            height: 0.3,
            depth: "front",
          },
          {
            type: "rail",
            x: 0.5,
            width: 0.2,
            y: 0.1,
            height: 0.3,
            depth: "behind",
          },
          { type: "shelf", x: 0.8, width: 0.1 },
        ],
      }),
    );
    const result = await api.detect(photo(), REGION);
    const value = result.ok ? result.value : [];
    expect(value.map((entry) => entry.depth)).toEqual([
      "front",
      undefined,
      undefined,
    ]);
    expect(value).toHaveLength(3);
    expect(value[1]).toMatchObject({ type: "rail", x: 0.5, width: 0.2 });
  });

  it.each([
    [
      "a ring of two points",
      [
        [
          [0.1, 0.1],
          [0.2, 0.2],
        ],
      ],
    ],
    [
      "a coordinate outside the frame",
      [
        [
          [0, 0],
          [1.5, 0],
          [0, 1],
        ],
      ],
    ],
    ["no rings", []],
    ["something else", "outline"],
  ])("drops an outline with %s and keeps the entry", async (_name, outline) => {
    const { api } = setup(() =>
      jsonResponse(200, {
        detected: [
          { type: "rail", x: 0.2, width: 0.3, outline },
          { type: "cabinet", x: 0.6, width: 0.1 },
        ],
      }),
    );
    const result = await api.detect(photo(), REGION);
    expect(result.ok).toBe(true);
    const value = result.ok ? result.value : [];
    expect(value).toHaveLength(2);
    expect(value[0]).toMatchObject({ type: "rail", x: 0.2, width: 0.3 });
    expect(value[0]?.outline).toBeUndefined();
  });

  it("accepts an empty list", async () => {
    const { api } = setup(() => jsonResponse(200, { detected: [] }));
    expect(await api.detect(photo(), REGION)).toEqual({ ok: true, value: [] });
  });

  it.each([
    ["no json", new Response("nope", { status: 200 })],
    ["a wrong shape", jsonResponse(200, { detected: "x" })],
    [
      "an unknown type",
      jsonResponse(200, { detected: [{ type: "sofa", x: 0, width: 0.1 }] }),
    ],
  ])("counts %s as model_failed", async (_name, response) => {
    const { api } = setup(() => response);
    expect(await api.detect(photo(), REGION)).toEqual({
      ok: false,
      code: "model_failed",
    });
  });
});

describe("clear", () => {
  it("posts photo, region and detected without the ids to start the job", async () => {
    const { api, calls } = setup(pngResponse);
    await api.clear(
      photo(),
      REGION,
      [
        {
          id: "a",
          type: "rail",
          x: 0.2,
          width: 0.3,
          y: 0.1,
          height: 0.5,
          keep: true,
        },
        { id: "b", type: "shelf", x: 0.6, width: 0.1, keep: false },
      ],
      true,
    );
    expect(calls[0]?.url).toBe("/api/wall/clear");
    expect(calls[0]?.form.get("removeUnlisted")).toBe("true");
    expect(calls[0]?.form.get("photo")).toBeInstanceOf(Blob);
    expect(JSON.parse(calls[0]?.form.get("region") as string)).toEqual(REGION);
    expect(JSON.parse(calls[0]?.form.get("detected") as string)).toEqual([
      { type: "rail", x: 0.2, width: 0.3, y: 0.1, height: 0.5, keep: true },
      { type: "shelf", x: 0.6, width: 0.1, keep: false },
    ]);
  });

  it("sends the box and the empty flag of an entry that has them, and nothing extra for one that has not", async () => {
    const { api, calls } = setup(pngResponse);
    await api.clear(
      photo(),
      REGION,
      [
        {
          id: "a",
          type: "rail",
          x: 0.2,
          width: 0.3,
          y: 0.1,
          height: 0.5,
          empty: true,
          keep: true,
        },
        { id: "b", type: "shelf", x: 0.6, width: 0.1, keep: false },
      ],
      false,
    );
    expect(JSON.parse(calls[0]?.form.get("detected") as string)).toEqual([
      {
        type: "rail",
        x: 0.2,
        width: 0.3,
        y: 0.1,
        height: 0.5,
        empty: true,
        keep: true,
      },
      { type: "shelf", x: 0.6, width: 0.1, keep: false },
    ]);
  });

  it("does not send the outline", async () => {
    const { api, calls } = setup(pngResponse);
    await api.clear(
      photo(),
      REGION,
      [
        {
          id: "a",
          type: "rail",
          x: 0.2,
          width: 0.3,
          keep: true,
          outline: [
            [
              [0.2, 0.1],
              [0.5, 0.1],
              [0.5, 0.6],
            ],
          ],
        },
      ],
      false,
    );
    expect(JSON.parse(calls[0]?.form.get("detected") as string)).toEqual([
      { type: "rail", x: 0.2, width: 0.3, keep: true },
    ]);
  });

  it("sends removeUnlisted as false for the default of merchandise only", async () => {
    const { api, calls } = setup(pngResponse);
    await api.clear(photo(), REGION, [], false);
    expect(calls[0]?.form.get("removeUnlisted")).toBe("false");
  });
});

describe("render", () => {
  const LIGHT = { kelvin: 3500, intensity: 80 };
  const webp = (label: string): Blob =>
    new Blob([label], { type: "image/webp" });

  it("posts photo, sketch, one ref part per product and the spec to start the job", async () => {
    const { api, calls } = setup(pngResponse);
    await api.render({
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [
        { name: "Wollmantel", blob: webp("boss-suede-jacket") },
        { name: "Anzugsakko Huge", blob: webp("boss-suit-jacket") },
      ],
    });
    expect(calls[0]?.url).toBe("/api/wall/render");
    expect(calls[0]?.method).toBe("POST");
    const form = calls[0]?.form as FormData;
    expect([...form.keys()]).toEqual(["photo", "sketch", "ref", "ref", "spec"]);
    expect(form.get("photo")).toBeInstanceOf(Blob);
    expect(form.get("sketch")).toBeInstanceOf(Blob);
    const refs = form.getAll("ref") as File[];
    expect(refs.map((ref) => ref.type)).toEqual(["image/webp", "image/webp"]);
    expect(refs.map((ref) => ref.name)).toEqual(["ref-1.webp", "ref-2.webp"]);
    expect(JSON.parse(form.get("spec") as string)).toEqual({
      region: REGION,
      light: LIGHT,
      refs: ["Wollmantel", "Anzugsakko Huge"],
    });
  });

  it("sends the arrangement in the spec, and none when the request has none", async () => {
    const arrangement = [
      {
        type: "rail" as const,
        origin: "detected" as const,
        pieces: [
          {
            product: "Wollmantel",
            display: "hanging_front" as const,
            quantity: 3,
          },
        ],
      },
    ];
    const { api, calls } = setup(pngResponse);
    const request = {
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [],
    };
    await api.render({ ...request, arrangement });
    await api.render(request);
    const specs = calls.map(
      (call) => JSON.parse(call.form.get("spec") as string) as object,
    );
    expect(specs[0]).toEqual({
      region: REGION,
      light: LIGHT,
      refs: [],
      arrangement,
    });
    expect(specs[1]).not.toHaveProperty("arrangement");
  });

  it("sends the look of every ref that has one as products, and none when no ref has one", async () => {
    const { api, calls } = setup(pngResponse);
    const base = {
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
    };
    await api.render({
      ...base,
      refs: [
        {
          name: "Polo-Pullover Lancione",
          blob: webp("boss-knit-polo"),
          look: "chunky cable-knit cashmere",
        },
        { name: "Veloursjacke Malbano", blob: webp("boss-suede-jacket") },
      ],
    });
    await api.render({
      ...base,
      refs: [{ name: "Veloursjacke Malbano", blob: webp("boss-suede-jacket") }],
    });
    const specs = calls.map(
      (call) => JSON.parse(call.form.get("spec") as string) as object,
    );
    expect(specs[0]).toEqual({
      region: REGION,
      light: LIGHT,
      refs: ["Polo-Pullover Lancione", "Veloursjacke Malbano"],
      products: [
        { name: "Polo-Pullover Lancione", look: "chunky cable-knit cashmere" },
      ],
    });
    expect(specs[1]).not.toHaveProperty("products");
  });

  it("sends a ref's colour name in products, with or without a look", async () => {
    const { api, calls } = setup(pngResponse);
    await api.render({
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [
        {
          name: "Oversize-T-Shirt",
          blob: webp("tee"),
          colorName: "Kreideweiss",
        },
        {
          name: "Polo-Pullover Lancione",
          blob: webp("boss-knit-polo"),
          look: "chunky cable-knit cashmere",
          colorName: "Creme",
        },
      ],
    });
    const spec = JSON.parse(calls[0]?.form.get("spec") as string) as {
      products: unknown;
    };
    expect(spec.products).toEqual([
      { name: "Oversize-T-Shirt", colorName: "Kreideweiss" },
      {
        name: "Polo-Pullover Lancione",
        look: "chunky cable-knit cashmere",
        colorName: "Creme",
      },
    ]);
  });

  it("sends the corrections in the spec only when there are any", async () => {
    const { api, calls } = setup(pngResponse);
    const request = {
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [],
    };
    await api.render({
      ...request,
      corrections: ["Remove the cardigan.", "Hang the coat on the new rail."],
    });
    await api.render({ ...request, corrections: [] });
    await api.render(request);
    const specs = calls.map(
      (call) => JSON.parse(call.form.get("spec") as string) as object,
    );
    expect(specs[0]).toHaveProperty("corrections", [
      "Remove the cardigan.",
      "Hang the coat on the new rail.",
    ]);
    expect(specs[1]).not.toHaveProperty("corrections");
    expect(specs[2]).not.toHaveProperty("corrections");
  });

  it("sends setup: true and the note in the spec when the request has them, and neither otherwise", async () => {
    const { api, calls } = setup(pngResponse);
    const request = {
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [],
    };
    await api.render({ ...request, setup: true, note: "Rotate the rail." });
    await api.render({ ...request, setup: false, note: "" });
    const specs = calls.map(
      (call) => JSON.parse(call.form.get("spec") as string) as object,
    );
    expect(specs[0]).toEqual({
      region: REGION,
      light: LIGHT,
      refs: [],
      setup: true,
      note: "Rotate the rail.",
    });
    expect(specs[1]).not.toHaveProperty("setup");
    expect(specs[1]).not.toHaveProperty("note");
  });

  it("sends the collection in the spec when the request has one, and none otherwise", async () => {
    const { api, calls } = setup(pngResponse);
    const request = {
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [],
    };
    await api.render({ ...request, collection: "maxmara" });
    await api.render(request);
    const specs = calls.map(
      (call) => JSON.parse(call.form.get("spec") as string) as object,
    );
    expect(specs[0]).toHaveProperty("collection", "maxmara");
    expect(specs[1]).not.toHaveProperty("collection");
  });

  it("sends no ref part and an empty list of names when nothing needs a reference", async () => {
    const { api, calls } = setup(pngResponse);
    await api.render({
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [],
    });
    const form = calls[0]?.form as FormData;
    expect(form.getAll("ref")).toEqual([]);
    expect(JSON.parse(form.get("spec") as string)).toEqual({
      region: REGION,
      light: LIGHT,
      refs: [],
    });
  });

  it("maps the error codes and passes the caller's abort on", async () => {
    const { api, calls } = setup(() =>
      jsonResponse(503, { error: { code: "not_configured", message: "x" } }),
    );
    const controller = new AbortController();
    const request = {
      photo: photo(),
      sketch: photo(),
      region: REGION,
      light: LIGHT,
      refs: [],
    };
    expect(await api.render(request, controller.signal)).toEqual({
      ok: false,
      code: "not_configured",
    });
    controller.abort();
    expect(calls[0]?.signal?.aborted).toBe(true);
  });
});

describe("checkRender", () => {
  const LIGHT = { kelvin: 3500, intensity: 80 };
  const CHECK = {
    verdict: "major",
    findings: [
      {
        kind: "misplaced_piece",
        severity: "major",
        text: "Der Veloursjacke Malbano hängt am falschen Möbel.",
        fix: "Hang the coat on the new rail.",
      },
    ],
  };
  const request = {
    picture: photo(),
    sketch: photo(),
    region: REGION,
    light: LIGHT,
    arrangement: [
      {
        type: "rail" as const,
        origin: "added" as const,
        pieces: [
          {
            product: "Wollmantel",
            display: "hanging_front" as const,
            quantity: 3,
          },
        ],
      },
    ],
  };

  it("posts the picture, the sketch and the spec, and reads the check", async () => {
    const { api, calls } = setup(() => jsonResponse(200, CHECK));
    const result = await api.checkRender(request);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe("/api/wall/render/check");
    expect(calls[0]?.method).toBe("POST");
    const form = calls[0]?.form as FormData;
    expect([...form.keys()]).toEqual(["photo", "sketch", "spec"]);
    expect(form.get("photo")).toBeInstanceOf(Blob);
    expect(form.get("sketch")).toBeInstanceOf(Blob);
    expect(JSON.parse(form.get("spec") as string)).toEqual({
      region: REGION,
      light: LIGHT,
      refs: [],
      arrangement: request.arrangement,
    });
    expect(result).toEqual({ ok: true, value: CHECK });
  });

  it("sends the collection in the check's spec when the request has one, and none otherwise", async () => {
    const { api, calls } = setup(() => jsonResponse(200, CHECK));
    await api.checkRender({ ...request, collection: "maxmara" });
    await api.checkRender(request);
    const specs = calls.map(
      (call) => JSON.parse(call.form.get("spec") as string) as object,
    );
    expect(specs[0]).toHaveProperty("collection", "maxmara");
    expect(specs[1]).not.toHaveProperty("collection");
  });

  it("reads a check without findings", async () => {
    const { api } = setup(() =>
      jsonResponse(200, { verdict: "ok", findings: [] }),
    );
    expect(await api.checkRender(request)).toEqual({
      ok: true,
      value: { verdict: "ok", findings: [] },
    });
  });

  it.each([
    [
      "an unknown kind",
      { verdict: "major", findings: [{ ...CHECK.findings[0], kind: "other" }] },
    ],
    [
      "a text that is too long",
      {
        verdict: "major",
        findings: [{ ...CHECK.findings[0], text: "x".repeat(141) }],
      },
    ],
    [
      "nine findings",
      {
        verdict: "major",
        findings: Array.from({ length: 9 }, () => CHECK.findings[0]),
      },
    ],
    ["no verdict", { findings: [] }],
    ["something else", { placements: [] }],
  ])("counts %s as model_failed", async (_name, body) => {
    const { api } = setup(() => jsonResponse(200, body));
    expect(await api.checkRender(request)).toEqual({
      ok: false,
      code: "model_failed",
    });
  });

  it("counts a body that is no JSON as model_failed", async () => {
    const { api } = setup(() => new Response("nope", { status: 200 }));
    expect(await api.checkRender(request)).toEqual({
      ok: false,
      code: "model_failed",
    });
  });

  it.each([
    [400, "invalid_input"],
    [401, "unauthorized"],
    [413, "photo_too_large"],
    [502, "model_failed"],
    [504, "model_timeout"],
  ] as const)("maps status %i to %s", async (status, code) => {
    const { api } = setup(() => jsonResponse(status, { error: { code } }));
    expect(await api.checkRender(request)).toEqual({ ok: false, code });
  });

  it("carries the seconds of a 429 and passes the caller's abort on", async () => {
    const { api, calls } = setup(() =>
      jsonResponse(429, {
        error: { code: "rate_limited", retryAfterSeconds: 90 },
      }),
    );
    const controller = new AbortController();
    expect(await api.checkRender(request, controller.signal)).toEqual({
      ok: false,
      code: "rate_limited",
      retryAfterSeconds: 90,
    });
    controller.abort();
    expect(calls[0]?.signal?.aborted).toBe(true);
  });

  it("gives up after 100 seconds", async () => {
    vi.useFakeTimers();
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation((ms) => {
        const controller = new AbortController();
        setTimeout(() => {
          controller.abort(new DOMException("timed out", "TimeoutError"));
        }, ms);
        return controller.signal;
      });
    try {
      const api = createWallApi({
        fetch: (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new Error("aborted"));
            });
          }),
      });
      let result: unknown;
      void api.checkRender(request).then((value) => {
        result = value;
      });
      expect(CHECK_TIMEOUT_MS).toBe(100_000);
      await vi.advanceTimersByTimeAsync(CHECK_TIMEOUT_MS - 1);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(result).toEqual({ ok: false, code: "model_timeout" });
    } finally {
      timeoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("arrange", () => {
  const PROPOSAL = {
    placements: [
      {
        fixtureId: "det-rail",
        slotIndex: 0,
        productId: "boss-suede-jacket",
        display: "hanging_front",
        quantity: 3,
        reason: "Der Veloursjacke Malbano führt die Stange an.",
      },
    ],
    notes: ["Kein Regal vorhanden."],
  };

  it("posts the guideline and the fixtures as JSON", async () => {
    const { api, calls } = setup(() => jsonResponse(200, PROPOSAL));
    const result = await api.arrange(
      "Weniger ist mehr.",
      EXAMPLE_PROJECT.fixtures,
      "akris",
    );
    expect(calls[0]?.url).toBe("/api/wall/arrange");
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.headers).toEqual({ "Content-Type": "application/json" });
    expect(JSON.parse(calls[0]?.body as string)).toEqual({
      guideline: "Weniger ist mehr.",
      fixtures: EXAMPLE_PROJECT.fixtures,
      collection: "akris",
    });
    expect(result).toEqual({ ok: true, value: PROPOSAL });
  });

  it("sends no content type with a form", async () => {
    const { api, calls } = setup(() => jsonResponse(200, { detected: [] }));
    await api.detect(photo(), REGION);
    expect(calls[0]?.headers).toBeUndefined();
  });

  it("gives up after 100 seconds", async () => {
    vi.useFakeTimers();
    // Node's AbortSignal.timeout runs on an internal timer that fake timers do not
    // reach, so it is rebuilt on the faked setTimeout.
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation((ms) => {
        const controller = new AbortController();
        setTimeout(() => {
          controller.abort(new DOMException("timed out", "TimeoutError"));
        }, ms);
        return controller.signal;
      });
    try {
      const api = createWallApi({
        // Stays pending and rejects when its signal aborts, as a real fetch does.
        fetch: (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new Error("aborted"));
            });
          }),
      });
      let result: unknown;
      void api
        .arrange("", EXAMPLE_PROJECT.fixtures, "maxmara")
        .then((value) => {
          result = value;
        });
      await vi.advanceTimersByTimeAsync(ARRANGE_TIMEOUT_MS - 1);
      expect(result).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(result).toEqual({ ok: false, code: "model_timeout" });
    } finally {
      timeoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });

  it.each([
    ["an empty list", { placements: [], notes: [] }],
    [
      "a reason that is too long",
      {
        placements: [{ ...PROPOSAL.placements[0], reason: "x".repeat(141) }],
        notes: [],
      },
    ],
    ["something else", { detected: [] }],
  ])("counts %s as model_failed", async (_name, body) => {
    const { api } = setup(() => jsonResponse(200, body));
    expect(await api.arrange("", EXAMPLE_PROJECT.fixtures, "maxmara")).toEqual({
      ok: false,
      code: "model_failed",
    });
  });

  it("maps the error body and the timeout", async () => {
    const limited = setup(() =>
      jsonResponse(429, {
        error: { code: "rate_limited", message: "x", retryAfterSeconds: 120 },
      }),
    );
    expect(
      await limited.api.arrange("", EXAMPLE_PROJECT.fixtures, "maxmara"),
    ).toEqual({
      ok: false,
      code: "rate_limited",
      retryAfterSeconds: 120,
    });
    const slow = setup(() =>
      jsonResponse(504, { error: { code: "model_timeout" } }),
    );
    expect(
      await slow.api.arrange("", EXAMPLE_PROJECT.fixtures, "maxmara"),
    ).toEqual({
      ok: false,
      code: "model_timeout",
    });
  });
});

describe("video", () => {
  const FOREGROUND = { mannequin: false, table: true };
  const MP4_BYTES = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
  const JOB_ID = "01a21e6b-2b81-7048-a66c-9bc5a274a5b4";
  const mp4Response = (type = "video/mp4", body: BodyInit = MP4_BYTES) =>
    new Response(body, { status: 200, headers: { "content-type": type } });
  const started = (): Response => jsonResponse(202, { jobId: JOB_ID });
  const pending = (): Response => jsonResponse(202, { status: "pending" });
  const tick = async (): Promise<void> => {
    await vi.advanceTimersByTimeAsync(VIDEO_POLL_INTERVAL_MS);
  };

  type Reply = Response | Error;

  /** The start answers first, then each poll the next reply; DELETE answers 204. */
  function scripted(...polls: readonly Reply[]) {
    const queue = [...polls];
    const calls: { url: string; method: string; init: RequestInit }[] = [];
    const api = createWallApi({
      fetch: (input, init) => {
        const method = init?.method ?? "GET";
        calls.push({
          url: typeof input === "string" ? input : "not a string",
          method,
          init: init ?? {},
        });
        if (method === "DELETE") {
          return Promise.resolve(new Response(null, { status: 204 }));
        }
        if (method === "POST") return Promise.resolve(started());
        const reply = queue.shift() ?? pending();
        return reply instanceof Error
          ? Promise.reject(reply)
          : Promise.resolve(reply);
      },
    });
    const count = (method: string): number =>
      calls.filter((call) => call.method === method).length;
    return { api, calls, count };
  }

  /** Runs `api.video` under fake timers; `settled()` is the result once it is there. */
  function run(api: WallApi, signal?: AbortSignal) {
    let result: unknown;
    void api.video(photo(), FOREGROUND, signal).then((value) => {
      result = value;
    });
    return { settled: () => result };
  }

  it("posts the image as a part named image.png and the foreground as JSON, then polls and returns the mp4", async () => {
    vi.useFakeTimers();
    try {
      const { api, calls } = scripted(
        pending(),
        pending(),
        mp4Response("video/mp4; codecs=avc1"),
      );
      const call = run(api);
      await vi.advanceTimersByTimeAsync(0);
      expect(calls).toHaveLength(1);
      expect(calls[0]?.url).toBe("/api/wall/video");
      expect(calls[0]?.method).toBe("POST");
      const form = calls[0]?.init.body as FormData;
      expect([...form.keys()]).toEqual(["image", "foreground"]);
      expect((form.get("image") as File).name).toBe("image.png");
      expect(JSON.parse(form.get("foreground") as string)).toEqual(FOREGROUND);
      // The pause comes before every poll, the first one included.
      await vi.advanceTimersByTimeAsync(VIDEO_POLL_INTERVAL_MS - 1);
      expect(calls).toHaveLength(1);
      await tick();
      await tick();
      expect(call.settled()).toBeUndefined();
      await tick();
      const result = call.settled() as { ok: boolean; value: Blob };
      expect(result.ok).toBe(true);
      expect(result.value.type).toBe("video/mp4");
      expect(result.value.size).toBe(MP4_BYTES.length);
      const polls = calls.slice(1);
      expect(polls).toHaveLength(3);
      for (const poll of polls) {
        expect(poll.method).toBe("GET");
        expect(poll.url).toBe(`/api/wall/video/${JOB_ID}`);
        expect(poll.init.cache).toBe("no-store");
      }
    } finally {
      vi.useRealTimers();
    }
  });

  it.each([
    ["another content type", () => mp4Response("image/png")],
    ["no content type", () => new Response(MP4_BYTES)],
    ["an empty body", () => mp4Response("video/mp4", new Uint8Array())],
  ])("counts %s as model_failed", async (_name, respond) => {
    vi.useFakeTimers();
    try {
      const { api } = scripted(respond());
      const call = run(api);
      await tick();
      expect(call.settled()).toEqual({ ok: false, code: "model_failed" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("counts a start answer without a job id as model_failed and polls nothing", async () => {
    const { api, calls } = setup(() => jsonResponse(202, { nope: 1 }));
    expect(await api.video(photo(), FOREGROUND)).toEqual({
      ok: false,
      code: "model_failed",
    });
    expect(calls).toHaveLength(1);
  });

  it("maps a failed start and polls nothing", async () => {
    const { api, calls } = setup(() =>
      jsonResponse(429, {
        error: { code: "rate_limited", message: "x", retryAfterSeconds: 600 },
      }),
    );
    expect(await api.video(photo(), FOREGROUND)).toEqual({
      ok: false,
      code: "rate_limited",
      retryAfterSeconds: 600,
    });
    expect(calls).toHaveLength(1);
  });

  it("ends the polling on a final error and sends no cancel", async () => {
    vi.useFakeTimers();
    try {
      const { api, calls, count } = scripted(
        pending(),
        jsonResponse(422, { error: { code: "content_rejected" } }),
      );
      const call = run(api);
      await tick();
      await tick();
      expect(call.settled()).toEqual({ ok: false, code: "content_rejected" });
      await vi.advanceTimersByTimeAsync(VIDEO_DEADLINE_MS);
      expect(calls.filter((c) => c.method === "GET")).toHaveLength(2);
      expect(count("DELETE")).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("tolerates five unanswered polls and gives network on the sixth", async () => {
    vi.useFakeTimers();
    try {
      const down = new TypeError("offline");
      const { api, count } = scripted(
        ...Array.from({ length: VIDEO_POLL_FAILURES + 1 }, () => down),
      );
      const call = run(api);
      for (let poll = 0; poll < VIDEO_POLL_FAILURES; poll += 1) await tick();
      expect(call.settled()).toBeUndefined();
      await tick();
      expect(call.settled()).toEqual({ ok: false, code: "network" });
      expect(count("GET")).toBe(VIDEO_POLL_FAILURES + 1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("resets the count when a poll is answered", async () => {
    vi.useFakeTimers();
    try {
      const down = new TypeError("offline");
      const failing = Array.from({ length: VIDEO_POLL_FAILURES }, () => down);
      const { api } = scripted(
        ...failing,
        pending(),
        ...failing,
        mp4Response(),
      );
      const call = run(api);
      for (let poll = 0; poll < 2 * VIDEO_POLL_FAILURES + 2; poll += 1) {
        await tick();
      }
      const result = call.settled() as { ok: boolean };
      expect(result.ok).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it("starts no poll after the deadline, sends DELETE and gives model_timeout", async () => {
    vi.useFakeTimers();
    try {
      const { api, calls, count } = scripted();
      const call = run(api);
      await vi.advanceTimersByTimeAsync(VIDEO_DEADLINE_MS);
      expect(call.settled()).toBeUndefined();
      await tick();
      expect(call.settled()).toEqual({ ok: false, code: "model_timeout" });
      const cancel = calls.find((c) => c.method === "DELETE");
      expect(cancel?.url).toBe(`/api/wall/video/${JOB_ID}`);
      expect(count("DELETE")).toBe(1);
      const polls = count("GET");
      await vi.advanceTimersByTimeAsync(VIDEO_DEADLINE_MS);
      expect(count("GET")).toBe(polls);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends DELETE with keepalive when the caller aborts while polling", async () => {
    vi.useFakeTimers();
    try {
      const { api, calls, count } = scripted(pending());
      const controller = new AbortController();
      const call = run(api, controller.signal);
      await tick();
      controller.abort();
      await vi.advanceTimersByTimeAsync(0);
      expect(call.settled()).toEqual({ ok: false, code: "network" });
      const cancel = calls.find((c) => c.method === "DELETE");
      expect(cancel?.url).toBe(`/api/wall/video/${JOB_ID}`);
      expect(cancel?.init.keepalive).toBe(true);
      expect(count("DELETE")).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sends no DELETE when the caller aborts during the start", async () => {
    const controller = new AbortController();
    const calls: string[] = [];
    const api = createWallApi({
      fetch: (_input, init) => {
        calls.push(init?.method ?? "GET");
        return new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        });
      },
    });
    const pendingStart = api.video(photo(), FOREGROUND, controller.signal);
    controller.abort();
    expect(await pendingStart).toEqual({ ok: false, code: "network" });
    expect(calls).toEqual(["POST"]);
  });

  it("gives up on a silent start after the start timeout with model_timeout", async () => {
    vi.useFakeTimers();
    const timeoutSpy = vi
      .spyOn(AbortSignal, "timeout")
      .mockImplementation((ms) => {
        const controller = new AbortController();
        setTimeout(() => {
          controller.abort(new DOMException("timed out", "TimeoutError"));
        }, ms);
        return controller.signal;
      });
    try {
      const api = createWallApi({
        fetch: (_input, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener("abort", () => {
              reject(new Error("aborted"));
            });
          }),
      });
      const call = run(api);
      await vi.advanceTimersByTimeAsync(VIDEO_START_TIMEOUT_MS - 1);
      expect(call.settled()).toBeUndefined();
      await vi.advanceTimersByTimeAsync(1);
      expect(call.settled()).toEqual({ ok: false, code: "model_timeout" });
    } finally {
      timeoutSpy.mockRestore();
      vi.useRealTimers();
    }
  });
});

describe("errors", () => {
  const STATUSES: readonly (readonly [number, ApiErrorCode])[] = [
    [400, "invalid_input"],
    [401, "unauthorized"],
    [413, "photo_too_large"],
    [415, "unsupported_photo"],
    [422, "content_rejected"],
    [429, "rate_limited"],
    [500, "internal"],
    [502, "model_failed"],
    [503, "not_configured"],
    [504, "model_timeout"],
  ];

  it.each(STATUSES)(
    "maps status %i with its body to %s",
    async (status, code) => {
      const { api } = setup(() =>
        jsonResponse(status, { error: { code, message: "text" } }),
      );
      expect(await api.preparePhoto(upload())).toEqual({ ok: false, code });
      expect(await api.detect(photo(), REGION)).toEqual({ ok: false, code });
      expect(await api.clear(photo(), REGION, [], false)).toEqual({
        ok: false,
        code,
      });
    },
  );

  it.each(STATUSES)(
    "maps status %i without a usable body to %s",
    async (status, code) => {
      const { api } = setup(() => new Response("gateway", { status }));
      expect(await api.detect(photo(), REGION)).toEqual({ ok: false, code });
    },
  );

  it("carries the seconds of a 429", async () => {
    const { api } = setup(() =>
      jsonResponse(429, {
        error: { code: "rate_limited", message: "x", retryAfterSeconds: 540 },
      }),
    );
    expect(await api.clear(photo(), REGION, [], false)).toEqual({
      ok: false,
      code: "rate_limited",
      retryAfterSeconds: 540,
    });
  });

  it("counts an unknown code on an unknown status as model_failed", async () => {
    const { api } = setup(() =>
      jsonResponse(418, { error: { code: "teapot", message: "x" } }),
    );
    expect(await api.detect(photo(), REGION)).toEqual({
      ok: false,
      code: "model_failed",
    });
  });

  it("gives network when fetch fails", async () => {
    const api = createWallApi({
      fetch: () => Promise.reject(new TypeError("offline")),
    });
    expect(await api.detect(photo(), REGION)).toEqual({
      ok: false,
      code: "network",
    });
  });

  it("passes the caller's abort on to fetch", async () => {
    const controller = new AbortController();
    const { api, calls } = setup(() => jsonResponse(200, { detected: [] }));
    await api.detect(photo(), REGION, controller.signal);
    controller.abort();
    expect(calls[0]?.signal?.aborted).toBe(true);
  });

  it("gives network for an aborted call", async () => {
    const controller = new AbortController();
    const api = createWallApi({
      fetch: (_input, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener("abort", () => {
            reject(new DOMException("aborted", "AbortError"));
          });
        }),
    });
    const pending = api.detect(photo(), REGION, controller.signal);
    controller.abort();
    expect(await pending).toEqual({ ok: false, code: "network" });
  });
});
