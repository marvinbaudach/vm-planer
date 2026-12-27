import {
  collectionById,
  createFixture,
  placeProduct,
  type CollectionId,
  type Figure,
  type Fixture,
  type Project,
  type RenderCheck,
  type RenderVersion,
  type VersionSign,
} from "@vm-planner/wall";
import type { StoreApi } from "zustand";
import { describe, expect, it } from "vitest";
import type { WallState } from "../../src/wall/store.ts";
import { pngBlob } from "./fake-api.ts";
import { createWorld, persist, placedRail, putGatedProject } from "./world.ts";

const LIGHT = { kelvin: 3500, intensity: 80 };

// A man's brand and a woman's brand: the figure is the only thing that differs.
const MAN: CollectionId = "boss";
const WOMAN: CollectionId = "maxmara";

const SIGN = (collectionId: CollectionId): VersionSign => ({
  collectionId,
  x: 0.2,
  y: 0.1,
  size: 0.052,
});

const snapshotFixtures = (): Fixture[] => [
  placeProduct(
    createFixture({
      id: "snap-rail",
      type: "rail",
      origin: "added",
      x: 0.5,
      width: 0.2,
    }),
    0,
    "boss-suede-jacket",
  ),
];

type Snapshot = RenderVersion["snapshot"];

/** A step 3 store whose project is `project`'s brand and holds one version, `snapshot`. */
async function open(
  project: CollectionId | undefined,
  snapshot: Partial<Snapshot> = {},
  check?: RenderCheck,
): Promise<{
  readonly world: ReturnType<typeof createWorld>;
  readonly store: StoreApi<WallState>;
}> {
  const world = createWorld({});
  const version: RenderVersion = {
    id: "v1",
    createdAt: "2026-12-02T10:00:00.000Z",
    imageUrl: await world.images.put(pngBlob("render-v1")),
    ...(check === undefined ? {} : { check }),
    snapshot: { fixtures: snapshotFixtures(), light: LIGHT, ...snapshot },
  };
  const gated: Project = await putGatedProject(world.images, {
    fixtures: [placedRail()],
    versions: [version],
    collectionId: project,
  });
  persist(world, { step: 3, project: gated });
  return { world, store: world.newStore() };
}

const figureOf = (id: CollectionId): Figure => collectionById(id).figure;

describe("the figure handed to the sketch", () => {
  it("differs between the two test brands", () => {
    expect(figureOf(MAN)).toBe("man");
    expect(figureOf(WOMAN)).toBe("woman");
  });

  it("is the live brand's for a render, and the default brand's when the project names none", async () => {
    const named = await open(WOMAN);
    await named.store.getState().render();
    expect(named.world.prepare.calls[0]?.figure).toBe("woman");
    expect(named.world.api.renderCalls[0]?.collection).toBe(WOMAN);
    const plain = await open(undefined);
    await plain.store.getState().render();
    expect(plain.world.prepare.calls[0]?.figure).toBe(figureOf("boss"));
    expect(plain.world.prepare.calls[0]?.figure).toBe("man");
  });

  it("is the brand a version was rendered for when the check runs, not the live one", async () => {
    const { world, store } = await open(WOMAN, { collectionId: MAN });
    await store.getState().checkVersion("v1");
    expect(world.prepare.calls[0]?.figure).toBe("man");
    expect(world.api.checkCalls[0]?.collection).toBe(MAN);
  });

  it("is the brand of the version's wordmark when the snapshot keeps no brand", async () => {
    const { world, store } = await open(WOMAN, { sign: SIGN(MAN) });
    await store.getState().checkVersion("v1");
    expect(world.prepare.calls[0]?.figure).toBe("man");
    expect(world.api.checkCalls[0]?.collection).toBe(MAN);
  });

  it("is the live brand's for a version stored before either was kept", async () => {
    const { world, store } = await open(WOMAN);
    await store.getState().checkVersion("v1");
    expect(world.prepare.calls[0]?.figure).toBe("woman");
    expect(world.api.checkCalls[0]?.collection).toBe(WOMAN);
  });

  it("follows the version being corrected, and the new version keeps that brand", async () => {
    const { world, store } = await open(
      WOMAN,
      { collectionId: MAN },
      {
        verdict: "major",
        findings: [
          {
            kind: "misplaced_piece",
            severity: "major",
            text: "Abweichung",
            fix: "Hang the coat on the rail.",
          },
        ],
      },
    );
    await store.getState().render({ correct: "v1" });
    expect(world.prepare.calls[0]?.figure).toBe("man");
    expect(world.api.renderCalls[0]?.collection).toBe(MAN);
    expect(store.getState().project.versions[0]?.snapshot.collectionId).toBe(
      MAN,
    );
  });

  it("is kept on the snapshot of a plain render", async () => {
    const { store } = await open(WOMAN);
    await store.getState().render();
    expect(store.getState().project.versions[0]?.snapshot.collectionId).toBe(
      WOMAN,
    );
  });
});
