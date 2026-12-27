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
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { BeforeAfter } from "../../src/wall/step3/BeforeAfter.tsx";
import { REVEAL_MS } from "../../src/wall/step3/useDivider.ts";
import { inMain, inSidebar, mountStep3 } from "./step3-mount.tsx";

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const travel = (): void => {
  act(() => {
    vi.advanceTimersByTime(REVEAL_MS);
  });
};

const frames = (): void => {
  act(() => {
    vi.advanceTimersByTime(32);
  });
};

const noop = (): void => undefined;

const PHOTO_ALT = "Originalfoto des Shops";
const photo = (): HTMLElement => screen.getByAltText(PHOTO_ALT);
const queryPhoto = (): HTMLElement | null => screen.queryByAltText(PHOTO_ALT);
const divider = (): HTMLElement | null =>
  screen.queryByTestId("reveal-divider");
const renderPicture = (): HTMLElement =>
  screen.getByAltText("Render des Aufbaus");
const loadRender = (): void => {
  fireEvent.load(renderPicture());
};

const stubMotion = (reduce: boolean): void => {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: reduce && query.includes("prefers-reduced-motion"),
  }));
};

describe("the render's reveal", () => {
  beforeEach(() => {
    stubMotion(false);
  });

  it("covers the render with the photo until it is loaded, then travels across and leaves the render alone", () => {
    vi.useFakeTimers();
    const onRevealed = vi.fn();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare={false}
        reveal
        onRevealed={onRevealed}
      />,
    );
    expect(photo().style.clipPath).toBe("inset(0px 0% 0px 0px)");
    expect(photo().style.transition).toBe("");
    expect(divider()?.style.left).toBe("100%");

    loadRender();
    expect(photo().style.clipPath).toBe("inset(0px 0% 0px 0px)");
    expect(photo().style.transition).toBe("");
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(photo().style.clipPath).toBe("inset(0px 0% 0px 0px)");
    expect(photo().style.transition).toBe("");
    expect(divider()?.style.left).toBe("100%");
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(photo().style.clipPath).toBe("inset(0px 100% 0px 0px)");
    expect(photo().style.transition).toContain(`${String(REVEAL_MS)}ms`);
    expect(divider()?.style.left).toBe("0%");
    expect(onRevealed).not.toHaveBeenCalled();

    travel();
    expect(queryPhoto()).toBeNull();
    expect(divider()).toBeNull();
    expect(renderPicture()).toBeTruthy();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it("keeps the photo over the render until both frames after load have passed", () => {
    vi.useFakeTimers();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare={false}
        reveal
        onRevealed={noop}
      />,
    );

    loadRender();
    expect(photo().style.clipPath).toBe("inset(0px 0% 0px 0px)");
    expect(photo().style.transition).toBe("");
    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(photo().style.clipPath).toBe("inset(0px 0% 0px 0px)");
    expect(photo().style.transition).toBe("");
    expect(divider()?.style.left).toBe("100%");

    act(() => {
      vi.advanceTimersByTime(16);
    });
    expect(photo().style.clipPath).toBe("inset(0px 100% 0px 0px)");
    expect(photo().style.transition).toContain(`${String(REVEAL_MS)}ms`);
    expect(divider()?.style.left).toBe("0%");
  });

  it("does not travel when the reveal is dropped before the two frames pass in compare mode", () => {
    vi.useFakeTimers();
    const onRevealed = vi.fn();
    const { rerender } = render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal
        onRevealed={onRevealed}
      />,
    );

    loadRender();
    rerender(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal={false}
        onRevealed={onRevealed}
      />,
    );
    const handle = screen.getByRole("slider");
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle.getAttribute("aria-valuenow")).toBe("55");
    frames();
    expect(handle.getAttribute("aria-valuenow")).toBe("55");
    expect(photo().style.transition).toBe("");
    expect(onRevealed).not.toHaveBeenCalled();
  });

  it("shows the render alone at once under reduced motion", () => {
    stubMotion(true);
    const onRevealed = vi.fn();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare={false}
        reveal
        onRevealed={onRevealed}
      />,
    );
    expect(queryPhoto()).toBeNull();
    expect(divider()).toBeNull();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it("shows the render's pane without the photo when the render's picture cannot be had", () => {
    const onRevealed = vi.fn();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare={false}
        reveal
        onRevealed={onRevealed}
      />,
    );
    fireEvent.error(renderPicture());
    expect(queryPhoto()).toBeNull();
    expect(divider()).toBeNull();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it("plays again for a later render and keeps the old picture until the new one is there", () => {
    vi.useFakeTimers();
    const onRevealed = vi.fn();
    const props = {
      photoUrl: "blob:photo",
      busy: false,
      onRevealed,
      compare: false,
    } as const;
    const { rerender } = render(
      <BeforeAfter {...props} renderUrl="blob:one" reveal={false} />,
    );
    expect(queryPhoto()).toBeNull();

    // The new render landed, its blob is still loading.
    rerender(<BeforeAfter {...props} renderUrl={null} reveal />);
    expect(photo().style.clipPath).toBe("inset(0px 0% 0px 0px)");
    expect(renderPicture().getAttribute("src")).toBe("blob:one");

    rerender(<BeforeAfter {...props} renderUrl="blob:two" reveal />);
    expect(renderPicture().getAttribute("src")).toBe("blob:two");
    expect(photo().style.clipPath).toBe("inset(0px 0% 0px 0px)");
    loadRender();
    frames();
    expect(photo().style.clipPath).toBe("inset(0px 100% 0px 0px)");
    travel();
    expect(queryPhoto()).toBeNull();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it("shows no photo and no divider for a render that is not revealed", () => {
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare={false}
        reveal={false}
        onRevealed={noop}
      />,
    );
    expect(queryPhoto()).toBeNull();
    loadRender();
    expect(queryPhoto()).toBeNull();
    expect(divider()).toBeNull();
  });

  it("reveals to the middle in compare mode and lets a key end the travel", () => {
    vi.useFakeTimers();
    const onRevealed = vi.fn();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal
        onRevealed={onRevealed}
      />,
    );
    const slider = screen.getByRole("slider");
    expect(slider.getAttribute("aria-valuenow")).toBe("100");
    loadRender();
    frames();
    expect(slider.getAttribute("aria-valuenow")).toBe("50");
    expect(photo().style.transition).toContain(`${String(REVEAL_MS)}ms`);
    fireEvent.keyDown(slider, { key: "ArrowRight" });
    expect(slider.getAttribute("aria-valuenow")).toBe("55");
    expect(photo().style.transition).toBe("");
    expect(onRevealed).toHaveBeenCalledTimes(1);
    travel();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it("keeps transitions on the photo and divider when reveal clears mid-travel in compare mode", () => {
    vi.useFakeTimers();
    const { rerender } = render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal
        onRevealed={noop}
      />,
    );
    loadRender();
    frames();
    rerender(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal={false}
        onRevealed={noop}
      />,
    );
    const handle = screen.getByRole("slider");
    const line = screen.getByTestId("compare-divider");
    expect(photo().style.transition).toContain(`${String(REVEAL_MS)}ms`);
    expect(line.style.transition).toContain(`${String(REVEAL_MS)}ms`);
    expect(handle.style.transition).toContain(`${String(REVEAL_MS)}ms`);
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    travel();
    expect(photo().style.transition).toBe("");
    expect(line.style.transition).toBe("");
    expect(handle.style.transition).toBe("");
  });

  it("ends compare travel by itself and keeps the keys available afterwards", () => {
    vi.useFakeTimers();
    const onRevealed = vi.fn();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal
        onRevealed={onRevealed}
      />,
    );
    const handle = screen.getByRole("slider");
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    loadRender();
    frames();
    expect(onRevealed).not.toHaveBeenCalled();
    travel();
    expect(photo().style.transition).toBe("");
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    expect(onRevealed).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(handle, { key: "End" });
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    fireEvent.keyDown(handle, { key: "Home" });
    expect(handle.getAttribute("aria-valuenow")).toBe("0");
  });

  it("shows the compare at rest at once under reduced motion", () => {
    stubMotion(true);
    const onRevealed = vi.fn();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal
        onRevealed={onRevealed}
      />,
    );
    expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe("50");
    expect(photo().style.transition).toBe("");
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it("lets a pointer end compare travel and drag at once afterwards", () => {
    vi.useFakeTimers();
    const onRevealed = vi.fn();
    render(
      <BeforeAfter
        photoUrl="blob:photo"
        renderUrl="blob:render"
        busy={false}
        compare
        reveal
        onRevealed={onRevealed}
      />,
    );
    const area = screen.getByTestId("compare-area");
    area.getBoundingClientRect = () =>
      DOMRect.fromRect({ x: 100, y: 0, width: 200, height: 100 });
    Element.prototype.setPointerCapture = () => undefined;
    loadRender();
    frames();
    fireEvent.pointerDown(area, {
      pointerId: 1,
      isPrimary: true,
      button: 0,
      clientX: 120,
    });
    expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe("10");
    expect(photo().style.transition).toBe("");
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });

  it.each([
    [false, true],
    [true, false],
  ] as const)(
    "ends a reveal when comparison changes from %s to %s",
    (startCompare, nextCompare) => {
      vi.useFakeTimers();
      const onRevealed = vi.fn();
      const props = {
        photoUrl: "blob:photo",
        renderUrl: "blob:render",
        busy: false,
        reveal: true,
        onRevealed,
      } as const;
      const { rerender } = render(
        <BeforeAfter {...props} compare={startCompare} />,
      );
      loadRender();
      frames();
      rerender(<BeforeAfter {...props} compare={nextCompare} />);
      expect(onRevealed).toHaveBeenCalledTimes(1);
      if (nextCompare) {
        expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe(
          "50",
        );
        expect(photo().style.transition).toBe("");
      } else {
        expect(screen.queryByRole("slider")).toBeNull();
        expect(screen.queryByAltText(PHOTO_ALT)).toBeNull();
      }
      travel();
      expect(onRevealed).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [false, true],
    [true, false],
  ] as const)(
    "ends a waiting reveal when comparison changes %s to %s",
    (startCompare, nextCompare) => {
      vi.useFakeTimers();
      const onRevealed = vi.fn();
      const props = {
        photoUrl: "blob:photo",
        renderUrl: "blob:render",
        busy: false,
        reveal: true,
        onRevealed,
      } as const;
      const { rerender } = render(
        <BeforeAfter {...props} compare={startCompare} />,
      );
      loadRender();
      act(() => {
        vi.advanceTimersByTime(16);
      });
      rerender(<BeforeAfter {...props} compare={nextCompare} />);
      expect(onRevealed).toHaveBeenCalledTimes(1);
      if (nextCompare) {
        expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe(
          "50",
        );
        expect(photo().style.transition).toBe("");
      } else {
        expect(screen.queryByRole("slider")).toBeNull();
        expect(queryPhoto()).toBeNull();
      }
      travel();
      expect(onRevealed).toHaveBeenCalledTimes(1);
    },
  );

  it.each([
    [false, true],
    [true, false],
  ] as const)(
    "ends a waiting reveal before image load when comparison changes %s to %s",
    (startCompare, nextCompare) => {
      vi.useFakeTimers();
      const onRevealed = vi.fn();
      const props = {
        photoUrl: "blob:photo",
        renderUrl: "blob:render",
        busy: false,
        reveal: true,
        onRevealed,
      } as const;
      const { rerender } = render(
        <BeforeAfter {...props} compare={startCompare} />,
      );
      rerender(<BeforeAfter {...props} compare={nextCompare} />);
      expect(onRevealed).toHaveBeenCalledTimes(1);
      if (nextCompare)
        expect(screen.getByRole("slider").getAttribute("aria-valuenow")).toBe(
          "50",
        );
      else {
        expect(screen.queryByRole("slider")).toBeNull();
        expect(queryPhoto()).toBeNull();
      }
      loadRender();
      travel();
      expect(onRevealed).toHaveBeenCalledTimes(1);
    },
  );

  it("replays the reveal for a later render in compare mode", () => {
    vi.useFakeTimers();
    const onRevealed = vi.fn();
    const props = {
      photoUrl: "blob:photo",
      busy: false,
      onRevealed,
      compare: true,
    } as const;
    const { rerender } = render(
      <BeforeAfter {...props} renderUrl="blob:one" reveal={false} />,
    );
    const handle = screen.getByRole("slider");
    fireEvent.keyDown(handle, { key: "ArrowRight" });
    expect(handle.getAttribute("aria-valuenow")).toBe("55");
    rerender(<BeforeAfter {...props} renderUrl={null} reveal />);
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    expect(renderPicture().getAttribute("src")).toBe("blob:one");
    rerender(<BeforeAfter {...props} renderUrl="blob:two" reveal />);
    expect(renderPicture().getAttribute("src")).toBe("blob:two");
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    loadRender();
    frames();
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    travel();
    expect(onRevealed).toHaveBeenCalledTimes(1);
  });
});

describe("the reveal in the page", () => {
  beforeEach(() => {
    stubMotion(false);
  });

  it("covers a render that has just landed with the photo, then shows it alone and clears the mark", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep3();
    await user.click(inSidebar().getByRole("button", { name: "Rendern" }));
    const cover = await screen.findByAltText(PHOTO_ALT);
    const [version] = store.getState().project.versions;
    expect(cover.style.clipPath).toBe("inset(0px 0% 0px 0px)");
    expect(store.getState().revealVersionId).toBe(version?.id);
    vi.useFakeTimers();
    fireEvent.load(screen.getByAltText("Render des Aufbaus"));
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(cover.style.clipPath).toBe("inset(0px 100% 0px 0px)");
    act(() => {
      vi.advanceTimersByTime(REVEAL_MS);
    });
    expect(store.getState().revealVersionId).toBeNull();
    expect(queryPhoto()).toBeNull();
    expect(renderPicture()).toBeTruthy();
  });

  it("drops the reveal when another version is picked before the new render's image has loaded", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep3({}, ["old"]);
    await user.click(inSidebar().getByRole("button", { name: "Rendern" }));
    await screen.findByAltText(PHOTO_ALT);
    expect(store.getState().revealVersionId).not.toBeNull();

    const list = within(inSidebar().getByRole("list", { name: "Versionen" }));
    await user.click(list.getAllByRole("button")[1] as HTMLElement);
    expect(store.getState().revealVersionId).toBeNull();
    expect(queryPhoto()).toBeNull();

    // The image of the picked version loads: no travel starts.
    fireEvent.load(screen.getByAltText("Render des Aufbaus"));
    expect(queryPhoto()).toBeNull();
    expect(divider()).toBeNull();
  });

  it("does not play the reveal for a version that is picked", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep3({}, ["new", "old"]);
    await screen.findByAltText("Render des Aufbaus");
    expect(queryPhoto()).toBeNull();
    const list = within(inSidebar().getByRole("list", { name: "Versionen" }));
    await user.click(list.getAllByRole("button")[1] as HTMLElement);
    expect(store.getState().revealVersionId).toBeNull();
    expect(queryPhoto()).toBeNull();
  });

  it("reveals a new render to the middle when comparison is on", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep3({}, ["old"]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    await user.click(inSidebar().getByRole("button", { name: "Rendern" }));
    await waitFor(() => {
      expect(store.getState().revealVersionId).not.toBeNull();
    });
    const handle = inMain().getByRole("slider");
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    vi.useFakeTimers();
    fireEvent.load(screen.getByAltText("Render des Aufbaus"));
    act(() => {
      vi.advanceTimersByTime(32);
    });
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    act(() => {
      vi.advanceTimersByTime(REVEAL_MS);
    });
    expect(store.getState().revealVersionId).toBeNull();
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
  });

  it("does not start a compare reveal when another version is picked before load", async () => {
    const user = userEvent.setup();
    const { store } = await mountStep3({}, ["old"]);
    await user.click(inMain().getByRole("button", { name: "Vergleichen" }));
    await user.click(inSidebar().getByRole("button", { name: "Rendern" }));
    await waitFor(() => {
      expect(store.getState().revealVersionId).not.toBeNull();
    });
    const handle = inMain().getByRole("slider");
    expect(handle.getAttribute("aria-valuenow")).toBe("100");
    const list = within(inSidebar().getByRole("list", { name: "Versionen" }));
    await user.click(list.getAllByRole("button")[1] as HTMLElement);
    expect(store.getState().revealVersionId).toBeNull();
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
    fireEvent.load(await screen.findByAltText("Render des Aufbaus"));
    expect(handle.getAttribute("aria-valuenow")).toBe("50");
  });
});
