import {
  act,
  cleanup,
  render,
  screen,
  waitFor,
  within,
  type BoundFunctions,
  type queries,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { StoreApi } from "zustand";
import type { WallState } from "../../src/wall/store.ts";
import { App } from "../../src/wall/App.tsx";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred, pngBlob, type FakeApiHandlers } from "./fake-api.ts";
import { createWorld, persist, placedRail, putGatedProject } from "./world.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:pill-test";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const header = (): BoundFunctions<typeof queries> =>
  within(screen.getByRole("banner"));

/** The page's invisible live region for the render; there is one, in every step. */
const announcer = (): HTMLElement => {
  const found = document.querySelector<HTMLElement>("p[role=status].sr-only");
  if (found === null) {
    throw new Error("no live region for the render");
  }
  return found;
};

async function mountOn(
  step: 1 | 2 | 3,
  handlers: FakeApiHandlers,
): Promise<StoreApi<WallState>> {
  const world = createWorld(handlers);
  persist(world, {
    step,
    project: await putGatedProject(world.images, { fixtures: [placedRail()] }),
  });
  const store = world.newStore();
  render(<App store={store} images={world.images} />);
  return store;
}

describe("the render pill", () => {
  it("says that a render runs, then offers it, and goes to step 3 on a click", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const store = await mountOn(2, { render: () => answer.promise });
    expect(header().queryByText("Render läuft …")).toBeNull();
    expect(header().queryByRole("button", { name: /ansehen/ })).toBeNull();

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = store.getState().render();
    });
    expect(header().getByText("Render läuft …")).toBeTruthy();

    await act(async () => {
      answer.resolve({ ok: true, value: pngBlob("render") });
      await pending;
    });
    expect(header().queryByText("Render läuft …")).toBeNull();
    const button = header().getByRole("button", {
      name: "Render fertig – ansehen",
    });
    expect(store.getState().step).toBe(2);

    await userEvent.setup().click(button);
    expect(store.getState().step).toBe(3);
    expect(header().queryByRole("button", { name: /ansehen/ })).toBeNull();
  });

  it("is shown in step 1 as well, and never changes the step by itself", async () => {
    const store = await mountOn(1, {});
    await act(async () => {
      await store.getState().render();
    });
    expect(store.getState().step).toBe(1);
    expect(
      header().getByRole("button", { name: "Render fertig – ansehen" }),
    ).toBeTruthy();
  });

  it("offers the failure, and the click shows it in step 3", async () => {
    const store = await mountOn(2, {
      render: () => Promise.resolve({ ok: false, code: "model_failed" }),
    });
    await act(async () => {
      await store.getState().render();
    });
    const button = header().getByRole("button", {
      name: "Render fehlgeschlagen – ansehen",
    });
    await userEvent.setup().click(button);
    await waitFor(() => {
      expect(store.getState().step).toBe(3);
    });
    expect(screen.getByRole("alert")).toBeTruthy();
  });

  it("steps aside while the header asks «Alles verwerfen?», and comes back with the answer", async () => {
    const store = await mountOn(2, {});
    await act(async () => {
      await store.getState().render();
    });
    const user = userEvent.setup();
    const pill = { name: "Render fertig – ansehen" };
    expect(header().getByRole("button", pill)).toBeTruthy();

    await user.click(header().getByRole("button", { name: "Neu beginnen" }));
    expect(
      header().getByRole("group", { name: "Alles verwerfen?" }),
    ).toBeTruthy();
    expect(header().queryByRole("button", pill)).toBeNull();

    await user.click(header().getByRole("button", { name: "Abbrechen" }));
    expect(header().getByRole("button", pill)).toBeTruthy();
  });

  it("is not in step 3, where the render is in sight", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const store = await mountOn(3, { render: () => answer.promise });
    act(() => {
      void store.getState().render();
    });
    expect(header().queryByText("Render läuft …")).toBeNull();
  });
});

describe("the live region of the render", () => {
  it("is there before the render starts, and says that it runs, finished and failed", async () => {
    const first = deferred<ApiResult<Blob>>();
    const second = deferred<ApiResult<Blob>>();
    const answers = [first, second];
    const store = await mountOn(2, {
      render: () => (answers.shift() ?? first).promise,
    });
    const region = announcer();
    expect(region.textContent).toBe("");

    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = store.getState().render();
    });
    expect(region.textContent).toBe("Render läuft");
    await act(async () => {
      first.resolve({ ok: true, value: pngBlob("render") });
      await pending;
    });
    expect(region.textContent).toBe("Render fertig");

    act(() => {
      pending = store.getState().render();
    });
    await act(async () => {
      second.resolve({ ok: false, code: "model_failed" });
      await pending;
    });
    // The same element all along: a region that was mounted with its text would not be announced.
    expect(announcer()).toBe(region);
    expect(region.textContent).toBe("Render fehlgeschlagen");
  });

  it("does not depend on the pill: it speaks while the header asks «Alles verwerfen?»", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const store = await mountOn(2, { render: () => answer.promise });
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = store.getState().render();
    });
    await userEvent
      .setup()
      .click(header().getByRole("button", { name: "Neu beginnen" }));
    expect(header().queryByText("Render läuft …")).toBeNull();
    expect(announcer().textContent).toBe("Render läuft");
    await act(async () => {
      answer.resolve({ ok: true, value: pngBlob("render") });
      await pending;
    });
    expect(header().queryByRole("button", { name: /ansehen/ })).toBeNull();
    expect(announcer().textContent).toBe("Render fertig");
  });

  it("is empty in step 3, where the panel announces the render, and is the same element in every step", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const store = await mountOn(2, { render: () => answer.promise });
    const region = announcer();
    let pending: Promise<void> = Promise.resolve();
    act(() => {
      pending = store.getState().render();
    });
    expect(region.textContent).toBe("Render läuft");

    act(() => {
      store.getState().goToStep(3);
    });
    expect(announcer()).toBe(region);
    expect(region.textContent).toBe("");
    expect(
      screen.getAllByRole("status").filter((el) => el !== region),
    ).not.toHaveLength(0);

    await act(async () => {
      answer.resolve({ ok: true, value: pngBlob("render") });
      await pending;
    });
    expect(region.textContent).toBe("");

    act(() => {
      store.getState().back();
    });
    expect(announcer()).toBe(region);
    expect(region.textContent).toBe("Render fertig");
  });

  it("is silent for a failure shown in step 3 and speaks in step 1", async () => {
    const store = await mountOn(3, {
      render: () => Promise.resolve({ ok: false, code: "model_failed" }),
    });
    await act(async () => {
      await store.getState().render();
    });
    expect(announcer().textContent).toBe("");
    act(() => {
      store.getState().goToStep(1);
    });
    expect(announcer().textContent).toBe("Render fehlgeschlagen");
  });
});

describe("the failed pill", () => {
  const failing: FakeApiHandlers = {
    render: () => Promise.resolve({ ok: false, code: "model_failed" }),
  };
  const failed = { name: "Render fehlgeschlagen – ansehen" };

  it("goes once step 3 has been shown, and stays gone when step 2 comes back", async () => {
    const store = await mountOn(2, failing);
    await act(async () => {
      await store.getState().render();
    });
    expect(header().getByRole("button", failed)).toBeTruthy();
    expect(store.getState().failureUnseen).toBe(true);

    await userEvent.setup().click(header().getByRole("button", failed));
    act(() => {
      store.getState().back();
    });
    expect(store.getState().step).toBe(2);
    expect(store.getState().renderActivity.status).toBe("failed");
    expect(header().queryByRole("button", failed)).toBeNull();
    // The announcement is not the pill's: it keeps saying what happened.
    expect(announcer().textContent).toBe("Render fehlgeschlagen");
  });

  it("is not offered for a failure that landed while step 3 was on screen", async () => {
    const store = await mountOn(3, failing);
    await act(async () => {
      await store.getState().render();
    });
    expect(store.getState().failureUnseen).toBe(false);
    act(() => {
      store.getState().back();
    });
    expect(header().queryByRole("button", failed)).toBeNull();
  });

  it("comes back with the next failure that step 3 has not seen", async () => {
    const store = await mountOn(2, failing);
    await act(async () => {
      await store.getState().render();
    });
    act(() => {
      store.getState().goToStep(3);
    });
    act(() => {
      store.getState().back();
    });
    expect(header().queryByRole("button", failed)).toBeNull();
    await act(async () => {
      await store.getState().render();
    });
    expect(header().getByRole("button", failed)).toBeTruthy();
  });

  it("is page state only: the stored project does not hold it", async () => {
    const world = createWorld(failing);
    persist(world, {
      step: 2,
      project: await putGatedProject(world.images, {
        fixtures: [placedRail()],
      }),
    });
    const store = world.newStore();
    await act(async () => {
      await store.getState().render();
    });
    expect(store.getState().failureUnseen).toBe(true);
    const stored = [...world.storage.data.values()].join("");
    expect(stored).not.toContain("failureUnseen");
    expect(world.newStore().getState().failureUnseen).toBe(false);
  });
});
