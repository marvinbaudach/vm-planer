import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { ApiResult } from "../../src/wall/api.ts";
import { deferred, mp4Blob } from "./fake-api.ts";
import { inSidebar, mountStep3 } from "./step3-mount.tsx";

// jsdom has no modal dialogs: opening one only sets `open`, closing one removes it and fires `close`.
beforeAll(() => {
  HTMLDialogElement.prototype.showModal = function showModal() {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close = function close() {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
});

afterEach(cleanup);

const CREATE = "Promovideo erstellen";
const VIEW = "Promovideo ansehen";

const button = (name: string): HTMLElement =>
  inSidebar().getByRole("button", { name });

const dialog = (): HTMLElement =>
  screen.getByRole("dialog", { name: "Promovideo" });

describe("promo video in step 3", () => {
  it("is offered only while a version is shown", async () => {
    await mountStep3();
    expect(inSidebar().queryByRole("button", { name: CREATE })).toBeNull();
    cleanup();
    await mountStep3({}, ["v1"]);
    expect(button(CREATE)).toBeTruthy();
    expect(inSidebar().queryByRole("button", { name: VIEW })).toBeNull();
  });

  it("shows the progress with Abbrechen while the clip is made, and goes back to the button after a cancel", async () => {
    const user = userEvent.setup();
    const answer = deferred<ApiResult<Blob>>();
    const { world, store } = await mountStep3({ video: () => answer.promise }, [
      "v1",
    ]);
    await user.click(button(CREATE));
    const status = (
      await inSidebar().findByText("Promovideo entsteht …")
    ).closest<HTMLElement>("[role=status]") as HTMLElement;
    expect(status.textContent).toContain("Promovideo entsteht …");
    expect(status.textContent).toContain("Das dauert etwa vier Minuten.");
    const bar = inSidebar().getByTestId("video-progress");
    expect((bar.firstElementChild as HTMLElement).style.animationDuration).toBe(
      "250s",
    );
    expect(inSidebar().queryByRole("button", { name: CREATE })).toBeNull();
    // The render has its own button and is not touched.
    expect(button("Rendern")).toBeTruthy();
    await user.click(within(status).getByRole("button", { name: "Abbrechen" }));
    expect(world.api.videoCalls[0]?.signal?.aborted).toBe(true);
    expect(button(CREATE)).toBeTruthy();
    expect(inSidebar().queryByTestId("video-progress")).toBeNull();
    answer.resolve({ ok: true, value: mp4Blob() });
    await Promise.resolve();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(store.getState().project.versions[0]?.videoUrl).toBeUndefined();
  });

  it("says why it failed, and offers the button again", async () => {
    const user = userEvent.setup();
    await mountStep3(
      { video: () => Promise.resolve({ ok: false, code: "not_configured" }) },
      ["v1"],
    );
    await user.click(button(CREATE));
    const alert = await inSidebar().findByRole("alert");
    expect(alert.textContent).toContain(
      "Das Promovideo ist auf diesem Server nicht eingerichtet.",
    );
    expect(button(CREATE)).toBeTruthy();
  });

  it("retries a failed clip from the error line, and opens the overlay when it is done", async () => {
    const user = userEvent.setup();
    let fail = true;
    const { world } = await mountStep3(
      {
        video: () =>
          Promise.resolve(
            fail
              ? { ok: false, code: "model_failed" }
              : { ok: true, value: mp4Blob() },
          ),
      },
      ["v1"],
    );
    await user.click(button(CREATE));
    const alert = await inSidebar().findByRole("alert");
    fail = false;
    await user.click(
      within(alert).getByRole("button", { name: "Nochmal versuchen" }),
    );
    await screen.findByRole("dialog", { name: "Promovideo" });
    expect(world.api.videoCalls).toHaveLength(2);
    expect(inSidebar().queryByRole("alert")).toBeNull();
  });

  it("hands the focus to the clip's «Abbrechen» when «Nochmal versuchen» goes", async () => {
    const user = userEvent.setup();
    const retry = deferred<ApiResult<Blob>>();
    let calls = 0;
    await mountStep3(
      {
        video: () => {
          calls += 1;
          return calls === 1
            ? Promise.resolve({ ok: false, code: "model_failed" })
            : retry.promise;
        },
      },
      ["v1"],
    );
    await user.click(button(CREATE));
    const alert = await inSidebar().findByRole("alert");
    await user.click(
      within(alert).getByRole("button", { name: "Nochmal versuchen" }),
    );
    const cancel = within(
      (await inSidebar().findByText("Promovideo entsteht …")).closest(
        "[role=status]",
      ) as HTMLElement,
    ).getByRole("button", { name: "Abbrechen" });
    expect(document.activeElement).toBe(cancel);
  });

  it("opens the overlay by itself when the clip is done, with the video and the note", async () => {
    const user = userEvent.setup();
    const { world, urls } = await mountStep3({}, ["v1"]);
    await user.click(button(CREATE));
    const open = await screen.findByRole("dialog", { name: "Promovideo" });
    expect(world.api.videoCalls).toHaveLength(1);
    const sheet = within(open);
    expect(sheet.getByRole("heading", { name: "Promovideo" })).toBeTruthy();
    expect(
      sheet.getByText(
        "KI-Impression aus dem Render. Verbindlich sind Skizze und Bestückungsanleitung.",
      ),
    ).toBeTruthy();
    const video = await waitFor(() => {
      const found = open.querySelector("video");
      expect(found).not.toBeNull();
      return found as HTMLVideoElement;
    });
    expect(urls.get(video.getAttribute("src") ?? "")?.type).toBe("video/mp4");
    expect(video.muted).toBe(true);
    expect(video.loop).toBe(true);
    expect(video.autoplay).toBe(true);
    expect(video.controls).toBe(true);
    expect(video.playsInline).toBe(true);
  });

  it("offers the clip as a download named after the version's time", async () => {
    const user = userEvent.setup();
    const { urls } = await mountStep3({}, ["v1"]);
    await user.click(button(CREATE));
    const link = await within(
      await screen.findByRole("dialog", { name: "Promovideo" }),
    ).findByRole("link", { name: "Herunterladen" });
    expect(link.getAttribute("download")).toMatch(
      /^promovideo-\d{2}-\d{2}\.mp4$/,
    );
    expect(urls.get(link.getAttribute("href") ?? "")?.type).toBe("video/mp4");
  });

  it("closes on its button and on Escape, hands the focus to «Promovideo ansehen», and opens again from it", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"]);
    await user.click(button(CREATE));
    await screen.findByRole("dialog", { name: "Promovideo" });
    await user.click(
      within(dialog()).getByRole("button", { name: "Schliessen" }),
    );
    expect(screen.queryByRole("dialog")).toBeNull();
    const view = button(VIEW);
    expect(document.activeElement).toBe(view);
    expect(inSidebar().queryByRole("button", { name: CREATE })).toBeNull();

    await user.click(view);
    expect(dialog()).toBeTruthy();
    act(() => {
      screen.getByRole<HTMLDialogElement>("dialog").close();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(view);
  });

  it("keeps the clip of one version off another, and stays quiet when another version is shown at the end", async () => {
    const user = userEvent.setup();
    const answer = deferred<ApiResult<Blob>>();
    await mountStep3({ video: () => answer.promise }, ["v1", "v2"]);
    await user.click(button(CREATE));
    await inSidebar().findByTestId("video-progress");
    const versions = within(
      inSidebar().getByRole("list", { name: "Versionen" }),
    ).getAllByRole("button");
    await user.click(versions[1] as HTMLElement);
    answer.resolve({ ok: true, value: mp4Blob() });
    await waitFor(() => {
      expect(inSidebar().queryByTestId("video-progress")).toBeNull();
    });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(button(CREATE)).toBeTruthy();
    await user.click(versions[0] as HTMLElement);
    expect(button(VIEW)).toBeTruthy();
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  describe("the speed choice", () => {
    const openClip = async (): Promise<{
      readonly video: HTMLVideoElement;
      readonly speed: (name: string) => HTMLElement;
    }> => {
      const user = userEvent.setup();
      await mountStep3({}, ["v1"]);
      await user.click(button(CREATE));
      const open = await screen.findByRole("dialog", { name: "Promovideo" });
      const video = await waitFor(() => {
        const found = open.querySelector("video");
        expect(found).not.toBeNull();
        return found as HTMLVideoElement;
      });
      return {
        video,
        speed: (name) => within(open).getByRole("button", { name }),
      };
    };

    it("starts at «1×», says so, and sets both rates of the video through the buttons", async () => {
      const user = userEvent.setup();
      const { video, speed } = await openClip();
      const group = within(dialog()).getByRole("group", { name: "Tempo" });
      expect(
        within(group)
          .getAllByRole("button")
          .map((each) => each.textContent),
      ).toEqual(["1×", "0,5×", "0,25×"]);
      expect(speed("1×").getAttribute("aria-pressed")).toBe("true");
      expect(video.playbackRate).toBe(1);

      await user.click(speed("0,5×"));
      expect(video.playbackRate).toBe(0.5);
      expect(video.defaultPlaybackRate).toBe(0.5);
      expect(speed("0,5×").getAttribute("aria-pressed")).toBe("true");
      expect(speed("1×").getAttribute("aria-pressed")).toBe("false");

      await user.click(speed("0,25×"));
      expect(video.playbackRate).toBe(0.25);
      expect(video.defaultPlaybackRate).toBe(0.25);
      await user.click(speed("1×"));
      expect(video.playbackRate).toBe(1);
    });

    it("leaves the download alone: the same mp4 at every speed", async () => {
      const user = userEvent.setup();
      const { speed } = await openClip();
      const link = (): HTMLElement =>
        within(dialog()).getByRole("link", { name: "Herunterladen" });
      const before = link().getAttribute("href");
      await user.click(speed("0,25×"));
      expect(link().getAttribute("href")).toBe(before);
      expect(link().getAttribute("download")).toMatch(/\.mp4$/);
    });
  });
});
