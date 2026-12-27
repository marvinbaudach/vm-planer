import type { Project, RenderVersion } from "@vm-planner/wall";
import {
  render,
  screen,
  within,
  type BoundFunctions,
  type queries,
} from "@testing-library/react";
import type { StoreApi } from "zustand";
import { App } from "../../src/wall/App.tsx";
import type { WallState } from "../../src/wall/store.ts";
import type { FakeApiHandlers } from "./fake-api.ts";
import { pngBlob } from "./fake-api.ts";
import {
  createWorld,
  persist,
  placedRail,
  putGatedProject,
  type World,
} from "./world.ts";

export type Step3 = {
  readonly world: World;
  readonly store: StoreApi<WallState>;
  /** The blob each object URL stands for. */
  readonly urls: Map<string, Blob>;
};

/**
 * Renders the app on step 3 with a stored project that passes the gates and holds the given
 * versions (their images in the store). Object URLs are unique per blob, so a test can tell
 * which picture an `img` shows.
 */
export async function mountStep3(
  handlers: FakeApiHandlers = {},
  versionIds: readonly string[] = [],
  overrides: Partial<Project> = {},
  /** Further fields of single versions by id, for example a `check`. */
  versionExtras: Readonly<Record<string, Partial<RenderVersion>>> = {},
): Promise<Step3> {
  const urls = new Map<string, Blob>();
  URL.createObjectURL = (blob) => {
    const url = `blob:step3-${String(urls.size)}`;
    urls.set(url, blob as Blob);
    return url;
  };
  URL.revokeObjectURL = () => undefined;
  const world = createWorld(handlers);
  const versions: RenderVersion[] = [];
  for (const id of versionIds) {
    versions.push({
      id,
      createdAt: "2026-11-25T10:00:00.000Z",
      imageUrl: await world.images.put(pngBlob(`render-${id}`)),
      snapshot: {
        fixtures: [placedRail()],
        light: { kelvin: 3000, intensity: 60 },
      },
      ...versionExtras[id],
    });
  }
  const project = await putGatedProject(world.images, {
    fixtures: [placedRail()],
    versions,
    ...overrides,
  });
  persist(world, { step: 3, project });
  const store = world.newStore();
  render(<App store={store} images={world.images} />);
  return { world, store, urls };
}

export const inMain = (): BoundFunctions<typeof queries> =>
  within(screen.getByRole("main"));

export const inSidebar = (): BoundFunctions<typeof queries> =>
  within(screen.getByRole("complementary"));
