import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  adoptDetected,
  boxOf,
  fixtureBox,
  floorLine,
  isConfirmedEmpty,
  maxReachableStep,
  standsOnFloor,
} from "@vm-planner/wall";
import { describe, expect, it, vi } from "vitest";
import type { StoreApi } from "zustand";
import { App } from "../../src/wall/App.tsx";
import {
  SAMPLE_DATA_URL,
  SAMPLE_PHOTO_URL,
  SampleError,
  loadSample,
  sampleFailureCode,
  type Sample,
  type SampleDeps,
} from "../../src/wall/sample.ts";
import { createWallStore, type WallState } from "../../src/wall/store.ts";
import { pngBlob } from "./fake-api.ts";
import { button, installBrowserStubs } from "./step1-mount.tsx";
import { createWorld, type World } from "./world.ts";

installBrowserStubs();

const publicFile = (name: string): string =>
  join(import.meta.dirname, "../../public/wall/sample", name);
const realData = (): unknown =>
  JSON.parse(readFileSync(publicFile("sample.json"), "utf8"));

/** What `loadSample` gives from the real `sample.json`, with a stubbed photo. */
async function realSample(): Promise<Sample> {
  const files = new Map<string, Response>([
    [SAMPLE_PHOTO_URL, new Response("webp")],
    [SAMPLE_DATA_URL, new Response(JSON.stringify(realData()))],
  ]);
  return loadSample({
    fetch: (url) =>
      Promise.resolve(files.get(url) ?? new Response(null, { status: 404 })),
    toPng: () => Promise.resolve(pngBlob("sample-photo")),
  });
}

function mountWith(loader: () => Promise<Sample>): {
  readonly world: World;
  readonly store: StoreApi<WallState>;
} {
  const world = createWorld();
  let counter = 0;
  const store = createWallStore({
    storage: () => world.storage,
    newId: () => {
      counter += 1;
      return `id-${String(counter)}`;
    },
    api: world.api,
    images: world.images,
    prepareRender: world.prepare.prepare,
    brandPicture: ({ picture }) => Promise.resolve(picture),
    loadSample: loader,
  });
  render(<App store={store} images={world.images} />);
  return { world, store };
}

describe("the sample project", () => {
  it("lands in step 2 with the four fixtures and two mannequins, the photo as the cleared photo, and no model call", async () => {
    const { world, store } = mountWith(realSample);
    expect(
      screen.getByText(
        "Ohne eigenes Foto: ein leerer Shop mit zwei Stangen, Regal und Tisch, dazu zwei Puppen.",
      ),
    ).toBeTruthy();
    await userEvent.setup().click(button("Beispiel laden"));
    await waitFor(() => {
      expect(store.getState().step).toBe(2);
    });
    const { project } = store.getState();
    expect(project.fixtures.map((fixture) => fixture.type)).toEqual([
      "rail",
      "table",
      "shelf",
      "rail",
      "mannequin",
      "mannequin",
    ]);
    expect(project.fixtures.map((fixture) => fixture.depth)).toEqual([
      "wall",
      "front",
      "wall",
      "wall",
      "wall",
      "front",
    ]);
    expect(project.detected.map((entry) => entry.empty)).toEqual([
      true,
      true,
      true,
      true,
    ]);
    expect(project.region).not.toBeNull();
    expect(project.clearedPhotoUrl).toBe(project.photoUrl);
    expect(isConfirmedEmpty(project)).toBe(true);
    expect(maxReachableStep(project)).toBeGreaterThanOrEqual(2);
    const stored = await world.images.get(project.photoUrl ?? "");
    expect(await stored?.text()).toBe("sample-photo");
    expect(world.api.preparePhotoCalls).toHaveLength(0);
    expect(world.api.detectCalls).toHaveLength(0);
    expect(world.api.clearCalls).toHaveLength(0);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Aufbau",
    );
  });

  it("starts with the brand's wordmark in the centre niche, shown, and «Neu beginnen» leaves none", async () => {
    const { store } = mountWith(realSample);
    await store.getState().loadSample();
    expect(store.getState().project.sign).toEqual({
      x: 0.532,
      y: 0.262,
      size: 0.035,
      shown: true,
    });
    expect(store.getState().history.past).toHaveLength(0);
    store.getState().startOver();
    expect(store.getState().project.sign).toBeUndefined();
  });

  it("writes no sign for a sample that has none, and drops the one of an earlier sample", async () => {
    const withoutSign = async (): Promise<Sample> => {
      const sample = await realSample();
      return {
        photo: sample.photo,
        region: sample.region,
        detected: sample.detected,
        added: sample.added,
      };
    };
    const { store } = mountWith(withoutSign);
    store.setState({
      project: {
        ...store.getState().project,
        sign: { x: 0.3, y: 0.3, size: 0.05, shown: true },
      },
    });
    await store.getState().loadSample();
    expect(store.getState().project.sign).toBeUndefined();
  });

  it("replaces a project that was there, and removes its photos", async () => {
    const { world, store } = mountWith(realSample);
    const before = await world.images.put(pngBlob("old"));
    store.setState({
      project: { ...store.getState().project, photoUrl: before },
    });
    await store.getState().loadSample();
    expect(world.images.keys()).not.toContain(before);
    expect(store.getState().project.fixtures).toHaveLength(6);
  });

  it("starts with two empty mannequins that are not in the photo, and a second load does not double them", async () => {
    const { store } = mountWith(realSample);
    await store.getState().loadSample();
    await store.getState().loadSample();
    const { project, history } = store.getState();
    expect(project.detected).toHaveLength(4);
    const mannequins = project.fixtures.filter(
      (fixture) => fixture.type === "mannequin",
    );
    expect(mannequins.map((fixture) => fixture.depth)).toEqual([
      "wall",
      "front",
    ]);
    for (const mannequin of mannequins) {
      expect(mannequin.origin).toBe("added");
      expect(mannequin.slots).toEqual([null, null, null]);
      expect(project.detected.map((entry) => entry.id)).not.toContain(
        mannequin.id,
      );
    }
    expect(history.past).toHaveLength(0);
  });

  it("stands the mannequin on the rails' floor, inside the frame and left of the left rail", async () => {
    const { store } = mountWith(realSample);
    await store.getState().loadSample();
    const { fixtures, region } = store.getState().project;
    const mannequin = fixtures.find(
      ({ type, depth }) => type === "mannequin" && depth === "wall",
    );
    const rail = fixtures.find(({ type }) => type === "rail");
    if (mannequin === undefined || rail === undefined || region === null) {
      throw new Error("The sample has no mannequin, rail or frame");
    }
    const box = fixtureBox(mannequin);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.top + box.height).toBeLessThanOrEqual(1);
    const railBox = fixtureBox(rail);
    expect(box.left + box.width).toBeLessThan(railBox.left);
    // The floor is the photo's: the detected fixtures give it, the region's bottom edge does not.
    const floor = floorLine(
      adoptDetected({ ...store.getState().project, fixtures: [] }).fixtures,
    );
    expect(floor).toBeLessThan(1);
    expect(standsOnFloor(mannequin)).toBe(true);
    expect(boxOf(mannequin).y + boxOf(mannequin).height).toBeCloseTo(floor, 6);
    // The same spot as photo fractions: the pillar left of the rail, on the wooden floor.
    const photoCentre = region.x + (box.left + box.width / 2) * region.width;
    expect(photoCentre).toBeGreaterThan(0.0625);
    expect(photoCentre).toBeLessThan(0.1875);
    const photoFloor = region.y + floor * region.height;
    expect(photoFloor).toBeCloseTo(0.69, 1);
  });

  it("stands the second mannequin in front, on the floor line, inside the frame and over the right rail's end", async () => {
    const { store } = mountWith(realSample);
    await store.getState().loadSample();
    const { fixtures, region } = store.getState().project;
    const mannequin = fixtures.find(
      ({ type, depth }) => type === "mannequin" && depth === "front",
    );
    const rail = fixtures.filter(({ type }) => type === "rail").at(-1);
    if (mannequin === undefined || rail === undefined || region === null) {
      throw new Error("The sample has no front mannequin, rail or frame");
    }
    const floor = floorLine(
      adoptDetected({ ...store.getState().project, fixtures: [] }).fixtures,
    );
    expect(floor).toBeLessThan(1);
    // The stored bottom edge is the floor line; the sketch draws a fixture in front lower.
    expect(boxOf(mannequin).y + boxOf(mannequin).height).toBeCloseTo(floor, 6);
    const box = fixtureBox(mannequin);
    expect(box.left).toBeGreaterThanOrEqual(0);
    expect(box.left + box.width).toBeLessThanOrEqual(1 + 1e-9);
    expect(box.top).toBeGreaterThanOrEqual(0);
    expect(box.top + box.height).toBeLessThanOrEqual(1 + 1e-9);
    const railBox = fixtureBox(rail);
    expect(box.left).toBeGreaterThan(railBox.left);
    expect(box.left).toBeLessThan(railBox.left + railBox.width);
    const centre = box.left + box.width / 2;
    expect(centre).toBeCloseTo(0.928, 2);
  });

  it("can be removed like an added fixture, and undo brings it back", async () => {
    const { store } = mountWith(realSample);
    await store.getState().loadSample();
    const id = store
      .getState()
      .project.fixtures.find(({ type }) => type === "mannequin")?.id;
    expect(id).toBeDefined();
    store.getState().removeFixture(id ?? "");
    expect(store.getState().project.fixtures).toHaveLength(5);
    store.getState().undo();
    expect(store.getState().project.fixtures).toHaveLength(6);
  });

  it("says so when the files cannot be fetched, and stays in step 1", async () => {
    const { store } = mountWith(() => Promise.reject(new Error("offline")));
    await userEvent.setup().click(button("Beispiel laden"));
    await screen.findByText("Keine Verbindung zum Server.");
    expect(store.getState().step).toBe(1);
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "network",
    });
  });

  it("loads the sample again on «Nochmal versuchen» after a failed sample, and opens no picker", async () => {
    let calls = 0;
    const { store } = mountWith(() => {
      calls += 1;
      return calls === 1 ? Promise.reject(new Error("offline")) : realSample();
    });
    const user = userEvent.setup();
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    await user.click(button("Beispiel laden"));
    await screen.findByText("Keine Verbindung zum Server.");
    expect(store.getState().photoFailedFromSample).toBe(true);

    await user.click(button("Nochmal versuchen"));
    await waitFor(() => {
      expect(store.getState().step).toBe(2);
    });
    expect(calls).toBe(2);
    expect(click).not.toHaveBeenCalled();
  });

  it("keeps the file picker as the retry of a failed photo upload, also after a failed sample", async () => {
    const { store } = mountWith(() => Promise.reject(new Error("offline")));
    const user = userEvent.setup();
    await user.click(button("Beispiel laden"));
    await screen.findByText("Keine Verbindung zum Server.");
    await store
      .getState()
      .choosePhoto(new File(["gif"], "a.gif", { type: "image/gif" }));
    await screen.findByText(/Dieses Format geht nicht/);
    expect(store.getState().photoFailedFromSample).toBe(false);
    const click = vi.spyOn(HTMLInputElement.prototype, "click");
    await user.click(button("Nochmal versuchen"));
    expect(click).toHaveBeenCalledTimes(1);
  });

  it("says that the files could not be loaded when the server answers with a status", async () => {
    const { store } = mountWith(() =>
      loadSample({
        fetch: () => Promise.resolve(new Response("gone", { status: 404 })),
        toPng: () => Promise.resolve(pngBlob()),
      }),
    );
    await userEvent.setup().click(button("Beispiel laden"));
    await screen.findByText("Das Beispiel konnte nicht geladen werden.");
    expect(screen.queryByText("Keine Verbindung zum Server.")).toBeNull();
    expect(store.getState().step).toBe(1);
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "sample_unavailable",
    });
  });

  it("says that the files are damaged when they do not read", async () => {
    const { store } = mountWith(() =>
      loadSample({
        fetch: (url) =>
          Promise.resolve(
            url === SAMPLE_DATA_URL
              ? new Response("{ not json")
              : new Response("webp"),
          ),
        toPng: () => Promise.resolve(pngBlob()),
      }),
    );
    await userEvent.setup().click(button("Beispiel laden"));
    await screen.findByText(
      "Die Beispieldateien sind beschädigt oder nicht lesbar.",
    );
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "sample_damaged",
    });
  });

  it("says so when the browser cannot store the photo", async () => {
    const { world, store } = mountWith(realSample);
    world.images.failNextPut();
    await store.getState().loadSample();
    expect(store.getState().photoActivity).toEqual({
      status: "failed",
      code: "storage",
    });
    expect(store.getState().project.photoUrl).toBeNull();
  });
});

describe("loadSample", () => {
  it("rejects when a file is missing or the data is wrong", async () => {
    const toPng = vi.fn(() => Promise.resolve(pngBlob()));
    await expect(
      loadSample({
        fetch: () => Promise.resolve(new Response(null, { status: 404 })),
        toPng,
      }),
    ).rejects.toThrow();
    await expect(
      loadSample({
        fetch: (url) =>
          Promise.resolve(
            url === SAMPLE_DATA_URL
              ? new Response(JSON.stringify({ region: {}, detected: [] }))
              : new Response("x"),
          ),
        toPng,
      }),
    ).rejects.toThrow();
    expect(toPng).not.toHaveBeenCalled();
  });

  const files = (data: BodyInit, status = 200): SampleDeps["fetch"] => {
    return (url) =>
      Promise.resolve(
        url === SAMPLE_DATA_URL
          ? new Response(data, { status })
          : new Response("webp"),
      );
  };
  const png = (): Promise<Blob> => Promise.resolve(pngBlob());

  it("leaves a fetch that rejects as it is: that is the connection", async () => {
    const offline = new TypeError("Failed to fetch");
    const error = await loadSample({
      fetch: () => Promise.reject(offline),
      toPng: png,
    }).catch((caught: unknown) => caught);
    expect(error).toBe(offline);
    expect(sampleFailureCode(error)).toBe("network");
  });

  it("says unavailable for a status that is not ok, from either file", async () => {
    const data = JSON.stringify(realData());
    for (const fetch of [
      files(data, 500),
      (url: string) =>
        Promise.resolve(
          new Response(url === SAMPLE_PHOTO_URL ? "x" : data, {
            status: url === SAMPLE_PHOTO_URL ? 404 : 200,
          }),
        ),
    ]) {
      const error = await loadSample({ fetch, toPng: png }).catch(
        (caught: unknown) => caught,
      );
      expect(error).toBeInstanceOf(SampleError);
      expect(sampleFailureCode(error)).toBe("sample_unavailable");
    }
  });

  it("says damaged for data that does not parse or fit, and for a picture that cannot be turned", async () => {
    const data = JSON.stringify(realData());
    const cases: readonly SampleDeps[] = [
      { fetch: files("{ not json"), toPng: png },
      {
        fetch: files(JSON.stringify({ region: {}, detected: [] })),
        toPng: png,
      },
      {
        fetch: files(data),
        toPng: () => Promise.reject(new Error("cannot decode")),
      },
    ];
    for (const deps of cases) {
      const error = await loadSample(deps).catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(SampleError);
      expect(sampleFailureCode(error)).toBe("sample_damaged");
    }
  });
});

describe("the sample's files", () => {
  it("starts the BOSS sign at the reduced size and height", () => {
    const data = realData() as {
      sign: { x: number; y: number; size: number; shown: boolean };
    };
    expect(data.sign).toEqual({ x: 0.532, y: 0.262, size: 0.035, shown: true });
  });

  it("keep the photo within 450 kB, and the fixtures inside the frame", () => {
    expect(statSync(publicFile("backplate.webp")).size).toBeLessThanOrEqual(
      450 * 1000,
    );
    const data = realData() as {
      region: { x: number; y: number; width: number; height: number };
      detected: {
        x: number;
        width: number;
        y: number;
        height: number;
        empty?: boolean;
      }[];
    };
    expect(data.detected).toHaveLength(4);
    // The fixtures were written for an older, narrower frame; they stay on the same photo pixels.
    const was = { x: 0.2002, width: 0.6738 };
    const wasPlaces = [
      [0.0217, 0.2536],
      [0.1609, 0.6348],
      [0.3319, 0.3203],
      [0.7138, 0.2645],
    ] as const;
    data.detected.forEach((entry, index) => {
      const [x, width] = wasPlaces[index] ?? [0, 0];
      expect(data.region.x + entry.x * data.region.width).toBeCloseTo(
        was.x + x * was.width,
        3,
      );
      expect(entry.width * data.region.width).toBeCloseTo(width * was.width, 3);
    });
    for (const entry of data.detected) {
      // The photo shows every fixture bare, so a clear holds its pixels.
      expect(entry.empty).toBe(true);
      expect(entry.x + entry.width).toBeLessThanOrEqual(1);
      expect(entry.y + entry.height).toBeLessThanOrEqual(1);
    }
  });
});
