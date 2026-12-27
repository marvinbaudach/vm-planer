import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred, pngBlob } from "./fake-api.ts";
import { App } from "../../src/wall/App.tsx";
import { createWorld, persist, putGatedProject, type World } from "./world.ts";
import {
  at,
  button,
  drawFrame,
  FRAME_HINT,
  installBrowserStubs,
  jpeg,
  mount,
  overlay,
  photoAndFrame,
  photoImage,
  stepButton,
  upload,
} from "./step1-mount.tsx";

installBrowserStubs();

describe("step 1: the photo", () => {
  it("starts with the drop box, the choose button and the gate closed", () => {
    mount();
    expect(screen.getByText("Noch kein Foto.")).toBeTruthy();
    expect(button("Foto wählen")).toBeTruthy();
    expect(
      screen.getByText("Oder ein Foto hierher ziehen. JPG oder PNG."),
    ).toBeTruthy();
    expect(stepButton("Aufbau").disabled).toBe(true);
    expect(stepButton("Rendern").disabled).toBe(true);
    expect(stepButton("Foto vorbereiten").disabled).toBe(false);
    expect(button("Weiter: Aufbau").disabled).toBe(true);
    expect(screen.queryByText("Was soll stehen bleiben?")).toBeNull();
  });

  it("shows the photo after a file was chosen", async () => {
    const world = mount();
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    expect(world.api.preparePhotoCalls).toHaveLength(1);
    expect(button("Anderes Foto wählen")).toBeTruthy();
    expect(screen.getByText(FRAME_HINT)).toBeTruthy();
  });

  it("asks for a frame over the photo until one is drawn, and not while it is drawn", async () => {
    mount();
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    expect(screen.getByText(FRAME_HINT)).toBeTruthy();
    // Both actions wait for the frame, and the filled primary look is kept for the next step.
    expect(button("Bereich von KI leeren").disabled).toBe(true);
    expect(button("Bereich von KI leeren").className).not.toContain(
      "bg-accent",
    );
    const box = overlay();
    fireEvent.pointerDown(box, at(200, 50));
    expect(screen.queryByText(FRAME_HINT)).toBeNull();
    fireEvent.pointerMove(box, at(500, 200));
    fireEvent.pointerUp(box, at(700, 350));
    await screen.findByText("Kleiderstange · links");
    expect(screen.queryByText(FRAME_HINT)).toBeNull();
    expect(button("Bereich von KI leeren").className).toContain("bg-accent");
  });

  it("shows the message of a wrong type and calls nothing", async () => {
    const world = mount();
    const input = screen.getByTestId("photo-input");
    fireEvent.change(input, {
      target: { files: [new File(["x"], "a.gif", { type: "image/gif" })] },
    });
    await screen.findByText(
      "Dieses Format geht nicht. Bitte ein JPG oder PNG wählen.",
    );
    expect(world.api.preparePhotoCalls).toHaveLength(0);
    expect(button("Nochmal versuchen")).toBeTruthy();
  });

  it("shows the message of a failed upload", async () => {
    mount({
      preparePhoto: () =>
        Promise.resolve({ ok: false, code: "photo_too_large" }),
    });
    await upload();
    await screen.findByText(
      "Das Foto ist zu gross. Höchstens 20 MB und 25 Megapixel.",
    );
  });

  it("names the minutes of a rate limit", async () => {
    mount({
      preparePhoto: () =>
        Promise.resolve({
          ok: false,
          code: "rate_limited",
          retryAfterSeconds: 600,
        }),
    });
    await upload();
    await screen.findByText(
      "Zu viele Anfragen. Bitte in 10 Minuten nochmal versuchen.",
    );
  });

  it("takes a file dropped on the box", async () => {
    const world = mount();
    fireEvent.drop(screen.getByTestId("drop-target"), {
      dataTransfer: { files: [jpeg()] },
    });
    await waitFor(() => {
      expect(world.api.preparePhotoCalls).toHaveLength(1);
    });
  });
});

describe("step 1: the frame", () => {
  it("commits the frame on pointer up and starts the detection", async () => {
    const world = await photoAndFrame();
    expect(world.api.detectCalls).toHaveLength(1);
    const region = world.api.detectCalls[0]?.region;
    expect(region?.x).toBeCloseTo(0.2);
    expect(region?.y).toBeCloseTo(0.1);
    expect(region?.width).toBeCloseTo(0.5);
    expect(region?.height).toBeCloseTo(0.6);
    expect(screen.getByText("Gewählter Bereich")).toBeTruthy();
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(4);
  });

  it("lets neither a selection nor a native drag start on the frame", async () => {
    await photoAndFrame();
    const box = overlay();
    expect(box.classList.contains("select-none")).toBe(true);
    const handle = document.querySelector("[data-corner='se']");
    if (handle === null) {
      throw new Error("no handle");
    }
    // fireEvent returns false when the event was cancelled.
    expect(fireEvent.dragStart(handle)).toBe(false);
    expect(fireEvent.dragStart(screen.getByText("Gewählter Bereich"))).toBe(
      false,
    );
  });

  it("does not write the frame while it is dragged", async () => {
    const world = mount();
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    const box = overlay();
    fireEvent.pointerDown(box, at(200, 50));
    fireEvent.pointerMove(box, at(700, 350));
    expect(screen.getByTestId("frame")).toBeTruthy();
    expect(world.store.getState().project.region).toBeNull();
    expect(world.api.detectCalls).toHaveLength(0);
    fireEvent.pointerUp(box, at(700, 350));
    await screen.findByText("Kleiderstange · links");
  });

  it("ignores a drag that is too small", async () => {
    const world = mount();
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    const box = overlay();
    fireEvent.pointerDown(box, at(200, 50));
    fireEvent.pointerUp(box, at(210, 55));
    expect(world.api.detectCalls).toHaveLength(0);
    expect(screen.queryByTestId("frame")).toBeNull();
  });

  it("changes the frame with a handle and runs the detection again", async () => {
    const world = await photoAndFrame();
    const box = overlay();
    const handle = document.querySelector('[data-corner="se"]');
    if (handle === null) {
      throw new Error("no handle");
    }
    fireEvent.pointerDown(handle, at(700, 350));
    fireEvent.pointerMove(box, at(800, 400));
    fireEvent.pointerUp(box, at(900, 450));
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    const region = world.api.detectCalls[1]?.region;
    expect(region?.x).toBeCloseTo(0.2);
    expect(region?.y).toBeCloseTo(0.1);
    expect(region?.width).toBeCloseTo(0.7);
    expect(region?.height).toBeCloseTo(0.8);
  });
});

describe("step 1: the frame handles", () => {
  it("commits nothing when a handle is released without moving", async () => {
    const world = await photoAndFrame();
    const before = world.store.getState().project;
    const handle = document.querySelector('[data-corner="se"]');
    if (handle === null) {
      throw new Error("no handle");
    }
    // 10 px off the corner, inside the 24 px grab area.
    fireEvent.pointerDown(handle, at(710, 360));
    fireEvent.pointerUp(overlay(), at(710, 360));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(world.api.detectCalls).toHaveLength(1);
    expect(world.store.getState().project).toBe(before);
    expect(screen.getByText("Kleiderstange · links")).toBeTruthy();
  });

  it("keeps the grab offset while a handle is dragged", async () => {
    const world = await photoAndFrame();
    const handle = document.querySelector('[data-corner="se"]');
    if (handle === null) {
      throw new Error("no handle");
    }
    fireEvent.pointerDown(handle, at(710, 360));
    fireEvent.pointerUp(overlay(), at(810, 410));
    await waitFor(() => {
      expect(world.api.detectCalls).toHaveLength(2);
    });
    const region = world.api.detectCalls[1]?.region;
    expect(region?.width).toBeCloseTo(0.6);
    expect(region?.height).toBeCloseTo(0.7);
  });
});

describe("step 1: the detected list", () => {
  it("asks what stays and offers Behalten / Entfernen per entry", async () => {
    await photoAndFrame();
    const group = screen.getByRole("group", {
      name: "Was soll stehen bleiben?",
    });
    const rail = within(group).getByRole("group", {
      name: "Kleiderstange · links",
    });
    const keep = within(rail).getByRole("button", { name: "Behalten" });
    const remove = within(rail).getByRole("button", { name: "Entfernen" });
    expect(keep.getAttribute("aria-pressed")).toBe("true");
    expect(remove.getAttribute("aria-pressed")).toBe("false");
    await userEvent.setup().click(remove);
    expect(keep.getAttribute("aria-pressed")).toBe("false");
    expect(remove.getAttribute("aria-pressed")).toBe("true");
    await userEvent.setup().click(keep);
    expect(keep.getAttribute("aria-pressed")).toBe("true");
  });

  it("shows a removed entry struck through and mutes it", async () => {
    await photoAndFrame();
    const row = screen
      .getByText("Kleiderstange · links")
      .closest<HTMLElement>("[data-detected]");
    expect(row?.dataset.keep).toBe("true");
    expect(screen.getByText("Kleiderstange · links").className).not.toContain(
      "line-through",
    );
    await userEvent
      .setup()
      .click(
        within(row as HTMLElement).getByRole("button", { name: "Entfernen" }),
      );
    expect(row?.dataset.keep).toBe("false");
    expect(screen.getByText("Kleiderstange · links").className).toContain(
      "line-through",
    );
    // The other entry is untouched.
    expect(
      screen
        .getByText("Regal · rechts")
        .closest("[data-detected]")
        ?.getAttribute("data-keep"),
    ).toBe("true");
  });

  it("sets all entries with 'Alle entfernen' and 'Alle behalten'", async () => {
    await photoAndFrame();
    const user = userEvent.setup();
    await user.click(button("Alle entfernen"));
    expect(
      [...document.querySelectorAll("[data-detected]")].map((row) =>
        row.getAttribute("data-keep"),
      ),
    ).toEqual(["false", "false"]);
    await user.click(button("Alle behalten"));
    expect(
      [...document.querySelectorAll("[data-detected]")].map((row) =>
        row.getAttribute("data-keep"),
      ),
    ).toEqual(["true", "true"]);
  });

  it("says when nothing was found", async () => {
    mount({ detect: () => Promise.resolve({ ok: true, value: [] }) });
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    drawFrame();
    await screen.findByText("Nichts erkannt, Möbel von Hand hinzufügen.");
  });

  it("shows the running line, then the error with a retry that works", async () => {
    const answer =
      deferred<
        ApiResult<readonly { type: "rail"; x: number; width: number }[]>
      >();
    let first = true;
    mount({
      detect: () => {
        if (first) {
          first = false;
          return answer.promise;
        }
        return Promise.resolve({
          ok: true,
          value: [{ type: "rail", x: 0.1, width: 0.3 }],
        });
      },
    });
    await upload();
    await waitFor(() => {
      expect(photoImage().src).toMatch(/^blob:/);
    });
    drawFrame();
    await screen.findByText("Erkenne Möbel …");
    answer.resolve({ ok: false, code: "model_timeout" });
    await screen.findByText("Der KI-Dienst hat nicht rechtzeitig geantwortet.");
    await userEvent.setup().click(button("Nochmal versuchen"));
    await screen.findByText("Kleiderstange · links");
  });
});

describe("step 1: clearing", () => {
  it("disables the button while it runs, then offers the toggle and opens the gate", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const world = await photoAndFrame({ clear: () => answer.promise });
    const user = userEvent.setup();
    const originalSrc = photoImage().src;
    await user.click(button("Bereich von KI leeren"));
    const running = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Leere Bereich …",
    });
    expect(running.disabled).toBe(true);
    expect(screen.getByText("Das dauert etwa eine Minute.")).toBeTruthy();
    expect(button("Weiter: Aufbau").disabled).toBe(true);
    answer.resolve({ ok: true, value: pngBlob("cleared") });
    const cleared = await screen.findByRole("button", { name: "Geleert" });
    expect(cleared.getAttribute("aria-pressed")).toBe("true");
    expect(button("Original").getAttribute("aria-pressed")).toBe("false");
    expect(screen.queryByText("Bereich · geleert")).toBeNull();
    expect(world.api.clearCalls).toHaveLength(1);
    await waitFor(() => {
      expect(photoImage().src).not.toBe(originalSrc);
    });
    const clearedSrc = photoImage().src;
    expect(clearedSrc).toMatch(/^blob:/);
    expect(button("Weiter: Aufbau").disabled).toBe(false);
    expect(stepButton("Aufbau").disabled).toBe(false);
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(0);
    for (const toggle of screen.getAllByRole<HTMLButtonElement>("button", {
      name: /^(Behalten|Entfernen)$/,
    })) {
      expect(toggle.matches(":disabled")).toBe(true);
    }

    await user.click(button("Original"));
    expect(button("Original").getAttribute("aria-pressed")).toBe("true");
    expect(button("Geleert").getAttribute("aria-pressed")).toBe("false");
    expect(photoImage().src).toBe(originalSrc);
    await user.click(button("Geleert"));
    expect(photoImage().src).toBe(clearedSrc);

    // Step 2 shows the cleared photo even while the original is toggled on.
    await user.click(button("Original"));
    await user.click(button("Weiter: Aufbau"));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Aufbau",
    );
    expect(photoImage().src).toBe(clearedSrc);
    expect(screen.queryByText("Skizze über dem geleerten Foto")).toBeNull();
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(0);
  });

  it("sends an entry the detection reported empty as empty, and the others as they are", async () => {
    const world = await photoAndFrame({
      detect: () =>
        Promise.resolve({
          ok: true,
          value: [
            {
              type: "rail",
              x: 0.1,
              width: 0.3,
              y: 0.2,
              height: 0.5,
              empty: true,
            },
            { type: "table", x: 0.6, width: 0.3, y: 0.5, height: 0.3 },
          ],
        }),
    });
    await userEvent.setup().click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Geleert" });
    const sent = world.api.clearCalls[0]?.detected ?? [];
    expect(sent.map((entry) => [entry.type, entry.empty, entry.keep])).toEqual([
      ["rail", true, true],
      ["table", undefined, true],
    ]);
  });

  it("locks the detected list while the clearing runs", async () => {
    const answer = deferred<ApiResult<Blob>>();
    await photoAndFrame({ clear: () => answer.promise });
    await userEvent.setup().click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Leere Bereich …" });
    expect(screen.getByTestId("clear-progress")).toBeTruthy();
    const toggles = screen
      .getAllByRole<HTMLButtonElement>("button")
      .filter((item) => ["Behalten", "Entfernen"].includes(item.textContent));
    expect(toggles).toHaveLength(4);
    for (const toggle of toggles) {
      expect(toggle.matches(":disabled")).toBe(true);
    }
    answer.resolve({ ok: true, value: pngBlob("cleared") });
    await screen.findByRole("button", { name: "Geleert" });
  });

  it("shows the message of a failed clearing and retries", async () => {
    let fail = true;
    await photoAndFrame({
      clear: () =>
        Promise.resolve(
          fail
            ? { ok: false, code: "not_configured" }
            : { ok: true, value: pngBlob("cleared") },
        ),
    });
    const user = userEvent.setup();
    await user.click(button("Bereich von KI leeren"));
    await screen.findByText(
      "Das Leeren ist auf diesem Server noch nicht eingerichtet.",
    );
    expect(button("Weiter: Aufbau").disabled).toBe(true);
    fail = false;
    await user.click(button("Nochmal versuchen"));
    await screen.findByRole("button", { name: "Geleert" });
  });

  it("opens the gate with 'schon leer' without a call and closes it on reset", async () => {
    const world = await photoAndFrame();
    const user = userEvent.setup();
    await user.click(button("Bereich ist schon leer"));
    expect(world.api.clearCalls).toHaveLength(0);
    expect(screen.queryByRole("button", { name: "Geleert" })).toBeNull();
    expect(screen.queryByText("Bereich · schon leer")).toBeNull();
    expect(button("Weiter: Aufbau").disabled).toBe(false);
    await user.click(button("Leeren zurücksetzen"));
    expect(button("Weiter: Aufbau").disabled).toBe(true);
    expect(button("Bereich von KI leeren")).toBeTruthy();
    expect(screen.getByText("Gewählter Bereich")).toBeTruthy();
    expect(document.querySelectorAll("[data-corner]")).toHaveLength(4);
  });
});

describe("step 1: the width and the stored state", () => {
  it("stores the width in metres", async () => {
    const world = createWorld();
    render(<App store={world.newStore()} images={world.images} />);
    const field = screen.getByLabelText("Breite des Bereichs in Metern");
    await userEvent.setup().type(field, "3.5");
    expect(
      screen.getByText(
        "Freiwillig. Hilft, Möbel im richtigen Massstab zu zeigen.",
      ),
    ).toBeTruthy();
    const stored = world.storage.data.get("wall-configurator") ?? "";
    expect(JSON.parse(stored)).toMatchObject({
      state: { project: { regionWidthMeters: 3.5 } },
    });
  });

  it("starts a fresh project when the stored photo's blob is gone", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    world.images.blobs.clear();
    cleanup();
    const second = world.newStore("again");
    render(<App store={second} images={world.images} />);
    await waitFor(() => {
      expect(second.getState().project.photoUrl).toBeNull();
    });
    expect(screen.getByText("Noch kein Foto.")).toBeTruthy();
  });

  it("keeps the project and its blobs when the image store cannot be read", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store
      .getState()
      .commitRegion({ x: 0.2, y: 0.1, width: 0.5, height: 0.6 });
    await store.getState().clearRegion();
    const project = store.getState().project;
    const blobs = new Set(world.images.blobs.keys());
    cleanup();
    const unreadable = {
      ...world.images,
      get: () => Promise.reject(new Error("read error")),
    };
    const second = world.newStore("again");
    render(<App store={second} images={unreadable} />);
    await screen.findByText("Der Browser kann das Foto nicht lesen.");
    expect(second.getState().project).toEqual(project);
    expect(new Set(world.images.blobs.keys())).toEqual(blobs);
    expect(blobs.size).toBe(2);
  });

  describe("on step 2", () => {
    const READ_ERROR = "Der Browser kann das Foto nicht lesen.";

    /** Step 2 of a stored project, with an image store whose `get` rejects for one key. */
    const mountStep2 = async (
      failing: "photoUrl" | "clearedPhotoUrl",
    ): Promise<readonly string[]> => {
      const world = createWorld();
      const project = await putGatedProject(world.images);
      persist(world, { step: 2, project });
      const requested: string[] = [];
      const images = {
        ...world.images,
        get: (key: string) => {
          requested.push(key);
          return key === project[failing]
            ? Promise.reject(new Error("read error"))
            : world.images.get(key);
        },
      };
      render(<App store={world.newStore("again")} images={images} />);
      await waitFor(() => {
        expect(requested).toContain(project[failing]);
      });
      return requested;
    };

    it("says so when the cleared photo cannot be read", async () => {
      await mountStep2("clearedPhotoUrl");
      await screen.findByText(READ_ERROR);
    });

    it("shows no error when only the original cannot be read", async () => {
      await mountStep2("photoUrl");
      await waitFor(() => {
        expect(photoImage().src).toMatch(/^blob:/);
      });
      expect(screen.queryByText(READ_ERROR)).toBeNull();
    });
  });

  describe("retrying a failed read", () => {
    /** An image store whose first `get` of the key rejects; later reads work. */
    const failOnce = (images: World["images"], failing: string) => {
      let failed = false;
      return {
        ...images,
        get: (key: string) => {
          if (key === failing && !failed) {
            failed = true;
            return Promise.reject(new Error("read error"));
          }
          return images.get(key);
        },
      };
    };

    const mountWithFailure = async (
      step: number,
      failing: "photoUrl" | "clearedPhotoUrl",
    ) => {
      const world = createWorld();
      // Step 1 with a cleared photo would show it and hide the failed original.
      const project = await putGatedProject(
        world.images,
        step === 1 ? { clearedPhotoUrl: null } : {},
      );
      persist(world, { step, project });
      const store = world.newStore("again");
      const pick = vi.spyOn(HTMLInputElement.prototype, "click");
      render(
        <App
          store={store}
          images={failOnce(world.images, project[failing] ?? "")}
        />,
      );
      await screen.findByText("Der Browser kann das Foto nicht lesen.");
      return { store, project, pick };
    };

    it("reads the photo again on step 1 without opening the picker", async () => {
      const { store, project, pick } = await mountWithFailure(1, "photoUrl");
      expect(document.querySelector("main img")).toBeNull();
      await userEvent.setup().click(button("Nochmal versuchen"));
      await waitFor(() => {
        expect(photoImage().src).toMatch(/^blob:/);
      });
      expect(
        screen.queryByText("Der Browser kann das Foto nicht lesen."),
      ).toBeNull();
      expect(store.getState().project).toEqual(project);
      expect(pick).not.toHaveBeenCalled();
      expect(button("Anderes Foto wählen")).toBeTruthy();
    });

    it("reads the cleared photo again on step 2", async () => {
      const { store, project, pick } = await mountWithFailure(
        2,
        "clearedPhotoUrl",
      );
      await userEvent.setup().click(button("Nochmal versuchen"));
      await waitFor(() => {
        expect(photoImage().src).toMatch(/^blob:/);
      });
      expect(
        screen.queryByText("Der Browser kann das Foto nicht lesen."),
      ).toBeNull();
      expect(store.getState().project).toEqual(project);
      expect(pick).not.toHaveBeenCalled();
    });

    it("still opens the picker when an upload failed", async () => {
      const pick = vi.spyOn(HTMLInputElement.prototype, "click");
      mount({
        preparePhoto: () =>
          Promise.resolve({ ok: false, code: "photo_too_large" }),
      });
      await upload();
      await userEvent
        .setup()
        .click(
          await screen.findByRole("button", { name: "Nochmal versuchen" }),
        );
      expect(pick).toHaveBeenCalledTimes(1);
    });
  });

  it("resets a cleared photo whose blob is gone and keeps the photo", async () => {
    const world = createWorld();
    const store = world.newStore();
    await store.getState().choosePhoto(jpeg());
    await store
      .getState()
      .commitRegion({ x: 0.2, y: 0.1, width: 0.5, height: 0.6 });
    await store.getState().clearRegion();
    const { photoUrl, clearedPhotoUrl } = store.getState().project;
    world.images.blobs.delete(clearedPhotoUrl ?? "");
    persist(world, { step: 1, project: store.getState().project });
    cleanup();
    const second = world.newStore("again");
    render(<App store={second} images={world.images} />);
    await waitFor(() => {
      expect(second.getState().project.clearedPhotoUrl).toBeNull();
    });
    expect(second.getState().project.photoUrl).toBe(photoUrl);
    expect(button("Bereich von KI leeren")).toBeTruthy();
  });
});

describe("step 1: cancelling the clear", () => {
  it("offers «Abbrechen» while the area is cleared, and stops without an error", async () => {
    const answer = deferred<ApiResult<Blob>>();
    const world = await photoAndFrame({ clear: () => answer.promise });
    const user = userEvent.setup();
    expect(screen.queryByRole("button", { name: "Abbrechen" })).toBeNull();
    await user.click(button("Bereich von KI leeren"));
    await screen.findByRole("button", { name: "Leere Bereich …" });

    await user.click(button("Abbrechen"));
    expect(button("Bereich von KI leeren").disabled).toBe(false);
    // The button that went away took the focus with it: it goes to the one that is enabled again.
    expect(document.activeElement).toBe(button("Bereich von KI leeren"));
    expect(screen.queryByRole("button", { name: "Abbrechen" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(world.api.clearCalls[0]?.signal?.aborted).toBe(true);

    // A late answer of the stopped call is not kept.
    await act(async () => {
      answer.resolve({ ok: true, value: pngBlob("late") });
      await answer.promise;
    });
    expect(world.store.getState().project.clearedPhotoUrl).toBeNull();
    expect(world.store.getState().clearingActivity.status).toBe("idle");
  });

  it("ignores a store that fails after the cancel, and keeps a newer clear running and cancellable", async () => {
    let failPut: (reason: Error) => void = () => undefined;
    let call = 0;
    const world = await photoAndFrame({
      // The first call answers at once; the second never does.
      clear: () =>
        (call += 1) === 1
          ? Promise.resolve({ ok: true, value: pngBlob("cleared") })
          : new Promise<ApiResult<Blob>>(() => undefined),
    });
    vi.spyOn(world.images, "put").mockImplementationOnce(
      () =>
        new Promise<string>((_resolve, reject) => {
          failPut = reject;
        }),
    );
    const user = userEvent.setup();
    await user.click(button("Bereich von KI leeren"));
    await waitFor(() => {
      expect(world.api.clearCalls).toHaveLength(1);
    });
    // The answer is in, the store of the picture is pending: cancel, then clear again.
    await user.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await user.click(button("Bereich von KI leeren"));
    await waitFor(() => {
      expect(world.api.clearCalls).toHaveLength(2);
    });

    await act(async () => {
      failPut(new Error("quota"));
      await Promise.resolve();
    });
    expect(screen.queryByRole("alert")).toBeNull();
    expect(world.store.getState().clearingActivity.status).toBe("running");

    await user.click(button("Abbrechen"));
    expect(world.api.clearCalls[1]?.signal?.aborted).toBe(true);
    expect(world.store.getState().clearingActivity.status).toBe("idle");
  });

  it("can clear again after a cancel", async () => {
    const answers = [deferred<ApiResult<Blob>>(), deferred<ApiResult<Blob>>()];
    let call = 0;
    await photoAndFrame({
      clear: () => answers[call++]?.promise ?? Promise.reject(new Error("n")),
    });
    const user = userEvent.setup();
    await user.click(button("Bereich von KI leeren"));
    await user.click(await screen.findByRole("button", { name: "Abbrechen" }));
    await user.click(button("Bereich von KI leeren"));
    await act(async () => {
      answers[1]?.resolve({ ok: true, value: pngBlob("cleared") });
      await answers[1]?.promise;
    });
    await screen.findByRole("button", { name: "Geleert" });
  });
});
