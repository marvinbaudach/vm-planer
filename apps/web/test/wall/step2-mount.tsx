import { EXAMPLE_PROJECT, type Project } from "@vm-planner/wall";
import {
  render,
  screen,
  within,
  type BoundFunctions,
  type queries,
} from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import type { StoreApi } from "zustand";
import { App } from "../../src/wall/App.tsx";
import type { WallState } from "../../src/wall/store.ts";
import type { FakeApiHandlers } from "./fake-api.ts";
import { createWorld, persist, putGatedProject, type World } from "./world.ts";

export type Step2 = {
  readonly world: World;
  readonly store: StoreApi<WallState>;
};

/** The example layout's fixtures with the frame and the cleared photo of a gated project. */
export const exampleOverrides = (): Partial<Project> => ({
  detected: EXAMPLE_PROJECT.detected,
  fixtures: EXAMPLE_PROJECT.fixtures,
});

/**
 * Renders the app on step 2 with a stored project that passes the gates. `URL.createObjectURL`
 * is stubbed by the caller's `beforeEach`.
 */
export async function mountStep2(
  overrides: Partial<Project> = exampleOverrides(),
  handlers: FakeApiHandlers = {},
): Promise<Step2> {
  const world = createWorld(handlers);
  const project = await putGatedProject(world.images, overrides);
  persist(world, { step: 2, project });
  const store = world.newStore();
  render(<App store={store} images={world.images} />);
  return { world, store };
}

/** The stage and the bar's column; the sidebar has its own scope. */
export const inMain = (): BoundFunctions<typeof queries> =>
  within(screen.getByRole("main"));

export const inSidebar = (): BoundFunctions<typeof queries> =>
  within(screen.getByRole("complementary"));

/**
 * Adds a fixture the way the page does: the type's button opens a draft, «Hier absetzen» places
 * it at its start place. `name` is the type's button, such as "Kleiderstange".
 */
export async function addByDraft(user: UserEvent, name: string): Promise<void> {
  await user.click(inSidebar().getByRole("button", { name }));
  await user.click(inSidebar().getByRole("button", { name: "Hier absetzen" }));
}
