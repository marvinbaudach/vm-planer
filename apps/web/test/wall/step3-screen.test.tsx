import type { ApiResult } from "../../src/wall/api.ts";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { App } from "../../src/wall/App.tsx";
import { BeforeAfter } from "../../src/wall/step3/BeforeAfter.tsx";
import { deferred, pngBlob } from "./fake-api.ts";
import { inMain, inSidebar, mountStep3 } from "./step3-mount.tsx";
import { createWorld, persist, placedRail, putGatedProject } from "./world.ts";

const noop = (): void => undefined;

afterEach(cleanup);

const renderButton = (): HTMLElement =>
  inSidebar().getByRole("button", { name: "Rendern" });

const versionButtons = (): HTMLElement[] =>
  within(inSidebar().getByRole("list", { name: "Versionen" })).getAllByRole(
    "button",
  );

const renderImage = (): HTMLElement =>
  inMain().getByAltText("Render des Aufbaus");

const srcOf = (element: HTMLElement): string | null =>
  element.getAttribute("src");

describe("step 3 screen", () => {
  it("sums up the arrangement and waits for the first render", async () => {
    await mountStep3();
    expect(inSidebar().getByText("1 Möbel, 3 Teile")).toBeTruthy();
    expect(inSidebar().getByText("Licht: 3500 K · 80 %")).toBeTruthy();
    expect(inSidebar().getByText("Noch kein Render.")).toBeTruthy();
    expect(inMain().queryByTestId("render-view")).toBeNull();
    expect(inSidebar().queryByRole("list", { name: "Versionen" })).toBeNull();
    await waitFor(() => {
      expect(inMain().getByAltText("Geleertes Foto des Shops")).toBeTruthy();
    });
  });

  it("shows the progress with Abbrechen while the render runs, and nothing after a cancel", async () => {
    const user = userEvent.setup();
    const answer = deferred<ApiResult<Blob>>();
    const { world, store } = await mountStep3({ render: () => answer.promise });
    await user.click(renderButton());
    expect(await inSidebar().findByText("Rendere …")).toBeTruthy();
    expect(inSidebar().getByRole("status").textContent).toContain(
      "Das dauert etwa ein bis zwei Minuten.",
    );
    expect(inSidebar().queryByRole("button", { name: "Rendern" })).toBeNull();
    expect(
      screen.getByRole("main").querySelector(".animate-spin"),
    ).not.toBeNull();
    expect(inSidebar().getByTestId("render-progress")).toBeTruthy();
    await user.click(inSidebar().getByRole("button", { name: "Abbrechen" }));
    expect(world.api.renderCalls[0]?.signal?.aborted).toBe(true);
    expect(renderButton()).toBeTruthy();
    expect(inSidebar().queryByTestId("render-progress")).toBeNull();
    answer.resolve({ ok: true, value: pngBlob("late") });
    await Promise.resolve();
    expect(store.getState().project.versions).toEqual([]);
    expect(inSidebar().getByText("Noch kein Render.")).toBeTruthy();
  });

  it("keeps the keyboard focus on the button when Rendern turns into Abbrechen and back", async () => {
    const user = userEvent.setup();
    const answer = deferred<ApiResult<Blob>>();
    await mountStep3({ render: () => answer.promise });
    const button = renderButton();
    button.focus();
    await user.keyboard("{Enter}");
    const cancel = await inSidebar().findByRole("button", {
      name: "Abbrechen",
    });
    expect(cancel).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(inSidebar().getByRole("status").textContent).toContain("Rendere …");
    await user.keyboard("{Enter}");
    expect(renderButton()).toBe(button);
    expect(document.activeElement).toBe(button);
    expect(inSidebar().getByRole("status").textContent).toBe("");
  });

  it.each(["original photo", "cleared photo", "render"] as const)(
    "says so, and reads again on request, when the %s cannot be read",
    async (which) => {
      const user = userEvent.setup();
      const world = createWorld();
      const imageUrl = await world.images.put(pngBlob("render-v1"));
      const project = await putGatedProject(world.images, {
        fixtures: [placedRail()],
        versions: [
          {
            id: "v1",
            createdAt: "2026-11-25T10:00:00.000Z",
            imageUrl,
            snapshot: {
              fixtures: [placedRail()],
              light: { kelvin: 3000, intensity: 60 },
            },
          },
        ],
      });
      persist(world, { step: 3, project });
      const failing = {
        "original photo": project.photoUrl,
        "cleared photo": project.clearedPhotoUrl,
        render: imageUrl,
      }[which];
      let failed = false;
      const images = {
        ...world.images,
        get: (key: string) => {
          if (key === failing && !failed) {
            failed = true;
            return Promise.reject(new Error("read error"));
          }
          return world.images.get(key);
        },
      };
      render(<App store={world.newStore("again")} images={images} />);
      expect(
        await screen.findByText("Der Browser kann das Foto nicht lesen."),
      ).toBeTruthy();
      await user.click(
        within(screen.getByRole("alert")).getByRole("button", {
          name: "Nochmal versuchen",
        }),
      );
      await waitFor(() => {
        expect(screen.queryByRole("alert")).toBeNull();
      });
      expect(inMain().getByAltText("Render des Aufbaus")).toBeTruthy();
      await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
      expect(inMain().getByAltText("Originalfoto des Shops")).toBeTruthy();
    },
  );

  it("shows the result and lists it as a version", async () => {
    const user = userEvent.setup();
    const { urls, store } = await mountStep3();
    await user.click(renderButton());
    const picture = await inMain().findByAltText("Render des Aufbaus");
    expect(await urls.get(srcOf(picture) ?? "")?.text()).toBe("render");
    const [only] = versionButtons();
    expect(only?.getAttribute("aria-pressed")).toBe("true");
    expect(only?.textContent).toMatch(/\d{2}:\d{2} Uhr/);
    expect(only?.textContent).toContain("1 Möbel, 3 Teile · 3500 K · 80 %");
    expect(store.getState().project.versions).toHaveLength(1);
  });

  it("adds a second version on top and shows it", async () => {
    const user = userEvent.setup();
    await mountStep3();
    await user.click(renderButton());
    await inMain().findByAltText("Render des Aufbaus");
    await user.click(renderButton());
    await waitFor(() => {
      expect(versionButtons()).toHaveLength(2);
    });
    expect(versionButtons()[0]?.getAttribute("aria-pressed")).toBe("true");
    expect(versionButtons()[1]?.getAttribute("aria-pressed")).toBe("false");
  });

  it("switches to an older version on a click", async () => {
    const user = userEvent.setup();
    const { urls } = await mountStep3({}, ["new", "old"]);
    await waitFor(() => {
      expect(srcOf(renderImage())).not.toBeNull();
    });
    expect(await urls.get(srcOf(renderImage()) ?? "")?.text()).toBe(
      "render-new",
    );
    await user.click(versionButtons()[1] as HTMLElement);
    await waitFor(async () => {
      expect(await urls.get(srcOf(renderImage()) ?? "")?.text()).toBe(
        "render-old",
      );
    });
    expect(versionButtons()[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(versionButtons()[0]?.getAttribute("aria-pressed")).toBe("false");
  });

  it("says that rendering is not set up, over the button", async () => {
    const user = userEvent.setup();
    await mountStep3({
      render: () => Promise.resolve({ ok: false, code: "not_configured" }),
    });
    await user.click(renderButton());
    const alert = await inSidebar().findByRole("alert");
    expect(alert.textContent).toContain("Rendern ist nicht eingerichtet");
    expect(
      alert.compareDocumentPosition(renderButton()) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it("names the minutes of a rate limit and lets the user try again", async () => {
    const user = userEvent.setup();
    let calls = 0;
    const { store } = await mountStep3({
      render: () => {
        calls += 1;
        return Promise.resolve(
          calls === 1
            ? { ok: false, code: "rate_limited", retryAfterSeconds: 600 }
            : { ok: true, value: pngBlob("render") },
        );
      },
    });
    await user.click(renderButton());
    expect((await inSidebar().findByRole("alert")).textContent).toContain(
      "in 10 Minuten",
    );
    await user.click(renderButton());
    await waitFor(() => {
      expect(store.getState().project.versions).toHaveLength(1);
    });
    expect(inSidebar().queryByRole("alert")).toBeNull();
  });

  it("goes back to the arrangement from the footer", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep3();
    await user.click(screen.getByRole("button", { name: /^Zurück/ }));
    expect(store.getState().step).toBe(2);
  });

  it("shows one arrangement pane while there is no render", async () => {
    await mountStep3();
    expect(inMain().queryByTestId("render-view")).toBeNull();
    await waitFor(() => {
      expect(inMain().getByAltText("Geleertes Foto des Shops")).toBeTruthy();
    });
    expect(inMain().queryByTestId("pane-Render des Aufbaus")).toBeNull();
    expect(inMain().queryByRole("group", { name: "Bild" })).toBeNull();
    expect(
      inMain().queryByRole("button", { name: "Zurück zum Aufbau" }),
    ).toBeNull();
  });

  describe("the render pane", () => {
    const pane = (): HTMLElement => inMain().getByTestId("render-view");

    it("shows the render alone and whole, with nothing to compare", async () => {
      await mountStep3({}, ["v1"]);
      await waitFor(renderImage);
      expect(inMain().queryByRole("slider")).toBeNull();
      expect(inMain().queryByText("Vorher")).toBeNull();
      expect(inMain().queryByText("Nachher")).toBeNull();
      expect(inMain().queryByAltText("Originalfoto des Shops")).toBeNull();
      expect(inMain().queryByTestId("reveal-divider")).toBeNull();
      expect(
        inMain()
          .getByRole("button", { name: "Vergleichen" })
          .getAttribute("aria-pressed"),
      ).toBe("false");
      // No picture-selection toggle and no second pane.
      expect(inMain().queryByRole("group", { name: "Bild" })).toBeNull();
      expect(inMain().queryByAltText("Geleertes Foto des Shops")).toBeNull();
      expect(
        inMain().queryByRole("button", { name: "Zurück zum Aufbau" }),
      ).toBeNull();
    });

    it("turns compare on at the middle, resets it on each toggle, and keeps it across versions", async () => {
      const user = userEvent.setup();
      await mountStep3({}, ["new", "old"]);
      const toggle = await inMain().findByRole("button", {
        name: "Vergleichen",
      });
      expect(toggle.getAttribute("aria-pressed")).toBe("false");
      await user.click(toggle);
      const slider = inMain().getByRole("slider");
      expect(slider.getAttribute("aria-valuenow")).toBe("50");
      expect(inMain().getByText("Vorher")).toBeTruthy();
      expect(inMain().getByText("Nachher")).toBeTruthy();
      expect(
        inMain().getByAltText("Originalfoto des Shops").style.clipPath,
      ).toBe("inset(0px 50% 0px 0px)");
      const accessibleHandle = inMain().getByRole("slider", {
        name: "Vorher und Nachher vergleichen",
      });
      expect(accessibleHandle.getAttribute("aria-valuemin")).toBe("0");
      expect(accessibleHandle.getAttribute("aria-valuemax")).toBe("100");
      expect(accessibleHandle.getAttribute("aria-orientation")).toBe(
        "horizontal",
      );
      expect(accessibleHandle.getAttribute("aria-valuetext")).toBe(
        "50 % Vorher",
      );
      expect(inMain().getByTestId("compare-divider").style.left).toBe("50%");
      slider.focus();
      await user.keyboard("{ArrowRight}");
      expect(slider.getAttribute("aria-valuenow")).toBe("55");
      await user.click(toggle);
      expect(inMain().queryByRole("slider")).toBeNull();
      expect(inMain().queryByAltText("Originalfoto des Shops")).toBeNull();
      await user.click(toggle);
      expect(inMain().getByRole("slider").getAttribute("aria-valuenow")).toBe(
        "50",
      );
      const older = versionButtons()[1];
      if (older === undefined)
        throw new Error("the older version is not listed");
      await user.click(older);
      expect(inMain().getByRole("slider").getAttribute("aria-valuenow")).toBe(
        "50",
      );
      expect(toggle.getAttribute("aria-pressed")).toBe("true");
    });

    it("has no compare toggle without a render", async () => {
      await mountStep3();
      expect(
        inMain().queryByRole("button", { name: "Vergleichen" }),
      ).toBeNull();
    });

    it("supports slider keys, ignores modifiers, and clamps the handle and pointer input", async () => {
      const user = userEvent.setup();
      await mountStep3({}, ["v1"]);
      await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
      const handle = inMain().getByRole("slider");
      handle.focus();
      await user.keyboard(
        "{ArrowRight}{ArrowLeft}{ArrowUp}{ArrowDown}{PageUp}{PageDown}",
      );
      expect(handle.getAttribute("aria-valuenow")).toBe("50");
      await user.keyboard("{End}{ArrowRight}");
      expect(handle.getAttribute("aria-valuenow")).toBe("100");
      await user.keyboard("{Home}{ArrowLeft}");
      expect(handle.getAttribute("aria-valuenow")).toBe("0");
      await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
      expect(handle.getAttribute("aria-valuenow")).toBe("0");
      expect(handle.style.left).toContain("clamp(16px");
      const area = inMain().getByTestId("compare-area");
      area.getBoundingClientRect = () =>
        DOMRect.fromRect({ x: 100, y: 0, width: 200, height: 100 });
      fireEvent.pointerDown(area, {
        pointerId: 1,
        isPrimary: true,
        button: 2,
        clientX: 120,
      });
      expect(handle.getAttribute("aria-valuenow")).toBe("0");
      fireEvent.pointerDown(area, {
        pointerId: 1,
        isPrimary: true,
        button: 0,
        clientX: 120,
      });
      expect(handle.getAttribute("aria-valuenow")).toBe("10");
      fireEvent.pointerMove(area, {
        pointerId: 1,
        isPrimary: true,
        clientX: 250,
      });
      expect(handle.getAttribute("aria-valuenow")).toBe("75");
      fireEvent.pointerUp(area, { pointerId: 1 });
      fireEvent.pointerMove(area, {
        pointerId: 1,
        isPrimary: true,
        clientX: 280,
      });
      expect(handle.getAttribute("aria-valuenow")).toBe("75");
      fireEvent.pointerDown(area, {
        pointerId: 2,
        isPrimary: false,
        button: 0,
        clientX: 120,
      });
      expect(handle.getAttribute("aria-valuenow")).toBe("75");
      fireEvent.pointerDown(area, {
        pointerId: 2,
        isPrimary: true,
        button: 0,
        clientX: 120,
      });
      expect(handle.getAttribute("aria-valuenow")).toBe("10");
      fireEvent.pointerCancel(area, { pointerId: 2 });
      fireEvent.pointerMove(area, {
        pointerId: 2,
        isPrimary: true,
        clientX: 280,
      });
      expect(handle.getAttribute("aria-valuenow")).toBe("10");
    });

    it("keeps the pane while a version switches", async () => {
      const user = userEvent.setup();
      await mountStep3({}, ["new", "old"]);
      const shown = await waitFor(pane);
      const older = versionButtons()[1];
      if (older === undefined) {
        throw new Error("the older version is not listed");
      }
      await user.click(older);
      expect(pane()).toBe(shown);
      await waitFor(() => {
        expect(versionButtons()[1]?.getAttribute("aria-pressed")).toBe("true");
      });
      expect(pane()).toBe(shown);
    });

    it("keeps the old picture while the next one loads", () => {
      const { rerender } = render(
        <BeforeAfter
          photoUrl="blob:photo"
          renderUrl="blob:one"
          busy={false}
          compare={false}
          reveal={false}
          onRevealed={noop}
        />,
      );
      rerender(
        <BeforeAfter
          photoUrl="blob:photo"
          renderUrl={null}
          busy={false}
          compare={false}
          reveal={false}
          onRevealed={noop}
        />,
      );
      // The picture before stays until the next one is there: no frame without a picture.
      expect(
        screen.getByAltText("Render des Aufbaus").getAttribute("src"),
      ).toBe("blob:one");
      rerender(
        <BeforeAfter
          photoUrl="blob:photo"
          renderUrl="blob:two"
          busy={false}
          compare={false}
          reveal={false}
          onRevealed={noop}
        />,
      );
      expect(
        screen.getByAltText("Render des Aufbaus").getAttribute("src"),
      ).toBe("blob:two");
    });

    it("says that the render is being made, and marks the pane busy", () => {
      const { rerender } = render(
        <BeforeAfter
          photoUrl="blob:photo"
          renderUrl="blob:one"
          busy
          compare={false}
          reveal={false}
          onRevealed={noop}
        />,
      );
      expect(screen.getByRole("status").textContent).toBe(
        "Der Render entsteht.",
      );
      expect(screen.getByTestId("render-view").getAttribute("aria-busy")).toBe(
        "true",
      );
      rerender(
        <BeforeAfter
          photoUrl="blob:photo"
          renderUrl="blob:one"
          busy={false}
          compare={false}
          reveal={false}
          onRevealed={noop}
        />,
      );
      expect(screen.queryByRole("status")).toBeNull();
      expect(screen.getByTestId("render-view").getAttribute("aria-busy")).toBe(
        "false",
      );
    });
  });

  it("moves the divider with each supported key and stops at both ends", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    const handle = inMain().getByRole("slider");
    const at = (value: string): void => {
      expect(handle.getAttribute("aria-valuenow")).toBe(value);
    };
    handle.focus();
    await user.keyboard("{ArrowRight}");
    at("55");
    await user.keyboard("{ArrowLeft}{ArrowLeft}");
    at("45");
    await user.keyboard("{ArrowUp}");
    at("50");
    await user.keyboard("{ArrowDown}");
    at("45");
    await user.keyboard("{PageUp}");
    at("55");
    await user.keyboard("{PageDown}{PageDown}");
    at("35");
    expect(inMain().getByAltText("Originalfoto des Shops").style.clipPath).toBe(
      "inset(0px 65% 0px 0px)",
    );
    await user.keyboard("{End}");
    at("100");
    expect(handle.getAttribute("aria-valuetext")).toBe("100 % Vorher");
    await user.keyboard("{ArrowRight}");
    at("100");
    await user.keyboard("{Home}");
    at("0");
    expect(inMain().getByTestId("compare-divider").style.left).toBe("0%");
    await user.keyboard("{ArrowLeft}");
    at("0");
  });

  it("ignores keys pressed with Alt, Ctrl or Meta", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    const handle = inMain().getByRole("slider");
    handle.focus();
    await user.keyboard("{Alt>}{ArrowRight}{/Alt}");
    await user.keyboard("{Control>}{ArrowRight}{/Control}");
    await user.keyboard("{Meta>}{End}{/Meta}");
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
  });

  it("follows pointer presses and drag moves in rounded percentages, then focuses the handle", async () => {
    await mountStep3({}, ["v1"]);
    await userEvent
      .setup()
      .click(inMain().getByRole("button", { name: "Vergleichen" }));
    const handle = inMain().getByRole("slider");
    const area = inMain().getByTestId("compare-area");
    area.getBoundingClientRect = () =>
      DOMRect.fromRect({ x: 100, y: 0, width: 200, height: 100 });
    fireEvent.pointerMove(area, {
      pointerId: 1,
      isPrimary: true,
      clientX: 280,
    });
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.pointerDown(area, {
      pointerId: 1,
      isPrimary: true,
      button: 0,
      clientX: 120,
    });
    expect(handle.getAttribute("aria-valuenow")).toBe("10");
    expect(inMain().getByAltText("Originalfoto des Shops").style.clipPath).toBe(
      "inset(0px 90% 0px 0px)",
    );
    expect(inMain().getByTestId("compare-divider").style.left).toBe("10%");
    expect(document.activeElement).toBe(handle);
    fireEvent.pointerMove(area, {
      pointerId: 1,
      isPrimary: true,
      clientX: 223,
    });
    expect(handle.getAttribute("aria-valuenow")).toBe("62");
    fireEvent.pointerMove(area, {
      pointerId: 1,
      isPrimary: true,
      clientX: 900,
    });
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    fireEvent.pointerMove(area, {
      pointerId: 1,
      isPrimary: true,
      clientX: -50,
    });
    expect(handle.getAttribute("aria-valuenow")).toBe("0");
  });

  it("keeps the handle within the picture while the divider is exact at the edge", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    const handle = inMain().getByRole("slider");
    handle.focus();
    await user.keyboard("{Home}");
    expect(handle.style.left).toMatch(/^clamp\(16px, 0%, .*16px\)$/);
    expect(inMain().getByTestId("compare-divider").style.left).toBe("0%");
  });

  it("keeps the divider, and the compare, while a version switches", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["new", "old"]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    const handle = inMain().getByRole("slider");
    handle.focus();
    await user.keyboard("{ArrowRight}");
    const older = versionButtons()[1];
    if (older === undefined) throw new Error("the older version is not listed");
    await user.click(older);
    expect(inMain().getByRole("slider")).toBe(handle);
    await waitFor(() => {
      expect(versionButtons()[1]?.getAttribute("aria-pressed")).toBe("true");
    });
    expect(inMain().getByRole("slider")).toBe(handle);
    expect(handle.getAttribute("aria-valuenow")).toBe("55");
    expect(
      inMain()
        .getByRole("button", { name: "Vergleichen" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("keeps compare on while a new render is pending and lands", async () => {
    const user = userEvent.setup();
    const answer = deferred<ApiResult<Blob>>();
    const { store } = await mountStep3({ render: () => answer.promise }, [
      "v1",
    ]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    await user.click(inSidebar().getByRole("button", { name: "Rendern" }));
    await inSidebar().findByText("Rendere …");
    expect(
      inMain()
        .getByRole("button", { name: "Vergleichen" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(inMain().getByRole("slider")).toBeTruthy();
    answer.resolve({ ok: true, value: pngBlob("render") });
    await waitFor(() => {
      expect(store.getState().project.versions).toHaveLength(2);
    });
    expect(
      inMain()
        .getByRole("button", { name: "Vergleichen" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(inMain().getByRole("slider")).toBeTruthy();
  });

  it("starts compare off when step 3 is shown anew", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep3({}, ["v1"]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    await user.click(screen.getByRole("button", { name: /^Zurück/ }));
    expect(store.getState().step).toBe(2);
    expect(inMain().queryByRole("button", { name: "Vergleichen" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Weiter: Rendern" }));
    await waitFor(() => {
      expect(
        inMain()
          .getByRole("button", { name: "Vergleichen" })
          .getAttribute("aria-pressed"),
      ).toBe("false");
    });
    expect(inMain().queryByRole("slider")).toBeNull();
  });

  it("drops a version whose image the browser lost", async () => {
    const { world, store } = await mountStep3({}, ["v1"]);
    // Mounted with the image present: now lose it and look again with a new mount.
    const key = store.getState().project.versions[0]?.imageUrl ?? "";
    world.images.blobs.delete(key);
    cleanup();
    const again = world.newStore("again");
    render(<App store={again} images={world.images} />);
    await waitFor(() => {
      expect(again.getState().project.versions).toEqual([]);
    });
    expect(screen.queryByRole("list", { name: "Versionen" })).toBeNull();
  });
});
