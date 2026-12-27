import type { RenderCheck, RenderVersion } from "@vm-planner/wall";
import { ALL_PRODUCTS, createFixture } from "@vm-planner/wall";
import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  arrangementText,
  deviationsText,
  lightText,
  versionDateTime,
  versionMarks,
  versionTime,
  videoFileName,
} from "../../src/wall/step3/summary.ts";
import { mp4Blob } from "./fake-api.ts";
import { inEnglish } from "./english.ts";
import { germanIn } from "./no-german.ts";
import { inMain, inSidebar, mountStep3 } from "./step3-mount.tsx";

// The sketch needs a canvas and the cleared photo's bytes, which jsdom has not: stand-ins.
vi.mock("../../src/wall/step3/sketch-export.ts", () => ({
  exportSketch: () =>
    Promise.resolve(new Blob(["sketch"], { type: "image/png" })),
}));
vi.mock("../../src/wall/step3/render-inputs.ts", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../src/wall/step3/render-inputs.ts")
  >()),
  fetchImage: () => Promise.resolve(new Blob(["cleared"])),
}));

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

inEnglish();

const MAJOR: RenderCheck = {
  verdict: "major",
  findings: [
    {
      kind: "misplaced_piece",
      severity: "major",
      text: "The suede jacket hangs on the wrong fixture.",
      fix: "Hang the jacket on the rail.",
    },
    {
      kind: "artifact",
      severity: "minor",
      text: "An edge is doubled.",
      fix: "Remove the doubled edge.",
    },
  ],
};

const button = (name: string): HTMLElement =>
  inSidebar().getByRole("button", { name });

describe("step 3 in English: the panel", () => {
  it("has no German with a version shown", async () => {
    await mountStep3({}, ["v1"]);
    expect(germanIn(document.body)).toEqual([]);
    expect(inSidebar().getByRole("heading", { name: "Layout" })).toBeTruthy();
    expect(inSidebar().getByText(/^Light: \d+ K · \d+%$/)).toBeTruthy();
    expect(inSidebar().getByText("1 fixture, 3 pieces")).toBeTruthy();
    expect(button("Render")).toBeTruthy();
    expect(button("Stocking guide")).toBeTruthy();
    expect(button("Create promo video")).toBeTruthy();
    expect(button("Check render")).toBeTruthy();
    expect(
      inSidebar().getByRole("textbox", { name: "Note for the render" }),
    ).toBeTruthy();
    const list = inSidebar().getByRole("list", { name: "Versions" });
    expect(within(list).getByText(/^\d{2}:\d{2}$/)).toBeTruthy();
    expect(within(list).queryByText(/Uhr/)).toBeNull();
    expect(
      within(list).getByText("1 fixture, 3 pieces · 3000 K · 60%"),
    ).toBeTruthy();
  });

  it("says that there is no render yet", async () => {
    await mountStep3();
    expect(inSidebar().getByText("No render yet.")).toBeTruthy();
    expect(inSidebar().getByRole("heading", { name: "Versions" })).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("says while it renders, and offers Cancel", async () => {
    const user = userEvent.setup();
    await mountStep3({ render: () => new Promise(() => undefined) }, ["v1"]);
    await user.click(button("Render"));
    expect(await inSidebar().findByText("Rendering …")).toBeTruthy();
    expect(
      inSidebar().getByText(
        "This takes about one to two minutes. The photo stays until the render is ready.",
      ),
    ).toBeTruthy();
    expect(button("Cancel")).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });
});

describe("step 3 in English: the stage", () => {
  it("compares before and after", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"]);
    expect(await inMain().findByAltText("Render of the layout")).toBeTruthy();
    await user.click(inMain().getByRole("button", { name: "Compare" }));
    expect(
      inMain().getByRole("slider", { name: "Compare before and after" }),
    ).toBeTruthy();
    expect(inMain().getByText("Before")).toBeTruthy();
    expect(inMain().getByText("After")).toBeTruthy();
    expect(inMain().getByAltText("Original photo of the shop")).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("shows the layout before the first render", async () => {
    await mountStep3();
    expect(await inMain().findByAltText("Sketch of the layout")).toBeTruthy();
    expect(inMain().getByAltText("Cleared photo of the shop")).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });
});

describe("step 3 in English: the check", () => {
  it("checks and reports a clean render", async () => {
    const user = userEvent.setup();
    await mountStep3(
      {
        checkRender: () =>
          Promise.resolve({ ok: true, value: { verdict: "ok", findings: [] } }),
      },
      ["v1"],
    );
    await user.click(button("Check render"));
    expect(
      await inSidebar().findByText("Checked: the render matches the layout."),
    ).toBeTruthy();
    const list = inSidebar().getByRole("list", { name: "Versions" });
    expect(within(list).getByText("checked")).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("lists the findings and offers a corrected render", async () => {
    await mountStep3({}, ["v1"], {}, { v1: { check: MAJOR } });
    expect(
      inSidebar().getByRole("heading", { name: "Differences from the layout" }),
    ).toBeTruthy();
    expect(
      inSidebar().getByText("The suede jacket hangs on the wrong fixture."),
    ).toBeTruthy();
    expect(inSidebar().getByText("major")).toBeTruthy();
    expect(button("Render again with corrections")).toBeTruthy();
    expect(
      inSidebar().getByText(
        "The differences go to the image service as notes. The result is added as a new version.",
      ),
    ).toBeTruthy();
    const list = inSidebar().getByRole("list", { name: "Versions" });
    expect(within(list).getByText("2 differences")).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("says that the check did not work", async () => {
    const user = userEvent.setup();
    await mountStep3(
      {
        checkRender: () => Promise.resolve({ ok: false, code: "model_failed" }),
      },
      ["v1"],
    );
    await user.click(button("Check render"));
    expect(
      await inSidebar().findByText("The check did not work."),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });

  it("says that the render is being checked", async () => {
    const user = userEvent.setup();
    await mountStep3({ checkRender: () => new Promise(() => undefined) }, [
      "v1",
    ]);
    await user.click(button("Check render"));
    expect(await inSidebar().findByText("Checking the render …")).toBeTruthy();
  });
});

describe("step 3 in English: the stocking guide", () => {
  it("opens in English, with the English names of the products", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"]);
    await user.click(button("Stocking guide"));
    const dialog = screen.getByRole("dialog", { name: "Stocking guide" });
    const sheet = within(dialog);
    expect(sheet.getByRole("heading", { name: "Stocking guide" })).toBeTruthy();
    expect(sheet.getByText(/^25 Nov 2026, \d{2}:\d{2}$/)).toBeTruthy();
    expect(
      sheet.getByText("1 fixture, 3 pieces · Light: 3000 K · 60%"),
    ).toBeTruthy();
    expect(sheet.getByText("1 · Rail · new")).toBeTruthy();
    expect(sheet.getByText("Parts list per fixture")).toBeTruthy();
    expect(sheet.getByText("Total per product")).toBeTruthy();
    expect(sheet.getByText("Section 1")).toBeTruthy();
    expect(sheet.getByText("Hanging, front")).toBeTruthy();
    expect(sheet.getAllByText("Position").length).toBeGreaterThan(0);
    expect(sheet.getAllByText("Quantity").length).toBeGreaterThan(0);
    const jacket = ALL_PRODUCTS.find(
      (product) => product.name === "Veloursjacke Malbano",
    );
    expect(jacket?.en?.name).toBeTruthy();
    expect(sheet.getAllByText(jacket?.en?.name ?? "")).toHaveLength(2);
    expect(sheet.queryByText("Veloursjacke Malbano")).toBeNull();
    expect(await sheet.findByAltText("Render of the layout")).toBeTruthy();
    expect(await sheet.findByAltText("Sketch of the layout")).toBeTruthy();
    expect(
      sheet.getByRole("button", { name: "Print / save as PDF" }),
    ).toBeTruthy();
    expect(sheet.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });
});

describe("step 3 in English: the promo video", () => {
  it("runs, and opens its dialog in English", async () => {
    const user = userEvent.setup();
    await mountStep3(
      { video: () => Promise.resolve({ ok: true, value: mp4Blob() }) },
      ["v1"],
    );
    await user.click(button("Create promo video"));
    const dialog = await screen.findByRole("dialog", { name: "Promo video" });
    const clip = within(dialog);
    expect(await clip.findByText("Speed")).toBeTruthy();
    expect(clip.getByRole("button", { name: "0.5×" })).toBeTruthy();
    expect(clip.getByRole("button", { name: "0.25×" })).toBeTruthy();
    expect(clip.getByText(/^AI impression from the render\./)).toBeTruthy();
    expect(clip.getByRole("link", { name: "Download" })).toBeTruthy();
    expect(clip.getByRole("button", { name: "Close" })).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
    await user.click(clip.getByRole("button", { name: "Close" }));
    expect(button("Watch promo video")).toBeTruthy();
  });

  it("says while the clip is made", async () => {
    const user = userEvent.setup();
    await mountStep3({ video: () => new Promise(() => undefined) }, ["v1"]);
    await user.click(button("Create promo video"));
    expect(
      await inSidebar().findByText("Creating the promo video …"),
    ).toBeTruthy();
    expect(
      inSidebar().getByText("This takes about four minutes."),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
  });
});

describe("step 3 in English: a layout rendered without products", () => {
  const setup = (): Partial<RenderVersion> => ({
    snapshot: {
      fixtures: [
        createFixture({
          id: "bare",
          type: "rail",
          origin: "added",
          x: 0.12,
          width: 0.28,
        }),
      ],
      light: { kelvin: 3000, intensity: 60 },
    },
  });

  it("is named, can be used as the base, and asks first", async () => {
    const user = userEvent.setup();
    await mountStep3({}, ["v1"], {}, { v1: setup() });
    const list = inSidebar().getByRole("list", { name: "Versions" });
    expect(
      within(list).getByText("Layout, without products · 3000 K · 60%"),
    ).toBeTruthy();
    expect(
      inSidebar().queryByRole("button", { name: "Stocking guide" }),
    ).toBeNull();
    await user.click(button("Use as base"));
    expect(inSidebar().getByText("Use as base?")).toBeTruthy();
    expect(
      inSidebar().getByText(
        "The render becomes the photo. The previous photo and all renders are removed.",
      ),
    ).toBeTruthy();
    expect(germanIn(document.body)).toEqual([]);
    await user.click(button("Cancel"));
    await waitFor(() => {
      expect(button("Use as base")).toBeTruthy();
    });
  });
});

describe("the summaries of step 3 in English", () => {
  const rail = createFixture({
    id: "r",
    type: "table",
    origin: "added",
    x: 0.1,
    width: 0.3,
  });

  it("counts fixtures and pieces", () => {
    expect(arrangementText([])).toBe("0 fixtures, 0 pieces");
    expect(
      arrangementText([
        {
          ...rail,
          slots: [
            {
              productId: "boss-suede-jacket",
              display: "folded_stack",
              quantity: 1,
            },
          ],
        },
      ]),
    ).toBe("1 fixture, 1 piece");
  });

  it("writes the light, the dates and the file name the British way", () => {
    expect(lightText({ kelvin: 2700, intensity: 100 })).toBe("2700 K · 100%");
    expect(versionTime("2026-11-25T10:00:00.000Z")).toMatch(/^\d{2}:\d{2}$/);
    expect(versionDateTime("2026-11-25T10:00:00.000Z")).toMatch(
      /^25 Nov 2026, \d{2}:\d{2}$/,
    );
    expect(videoFileName("2026-11-25T10:05:00.000Z")).toMatch(
      /^promo-video-\d{2}-\d{2}\.mp4$/,
    );
    expect(videoFileName("yesterday")).toBe("promo-video.mp4");
  });

  it("marks a version by its check", () => {
    expect(deviationsText(1)).toBe("1 difference");
    expect(deviationsText(3)).toBe("3 differences");
    const version: RenderVersion = {
      id: "v",
      createdAt: "2026-11-25T10:00:00.000Z",
      imageUrl: "idb:x",
      snapshot: { fixtures: [], light: { kelvin: 3000, intensity: 60 } },
      check: { verdict: "ok", findings: [] },
      corrected: true,
    };
    expect(versionMarks(version)).toEqual(["checked", "corrected"]);
  });
});
