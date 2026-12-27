import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type { DetectedDraft, Outline } from "@vm-planner/wall";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { STORAGE_KEY } from "../../src/wall/store.ts";
import { photoAndFrame, installBrowserStubs } from "./step1-mount.tsx";

installBrowserStubs();

const RAIL_OUTLINE: Outline = [
  [
    [0.1, 0.2],
    [0.4, 0.2],
    [0.4, 0.8],
    [0.1, 0.8],
  ],
  [
    [0.5, 0.3],
    [0.55, 0.3],
    [0.55, 0.4],
  ],
];

/** The rail has an outline, the shelf only its box. */
const ANSWER: readonly DetectedDraft[] = [
  {
    type: "rail",
    x: 0.1,
    width: 0.3,
    y: 0.2,
    height: 0.6,
    outline: RAIL_OUTLINE,
  },
  { type: "shelf", x: 0.6, width: 0.2 },
];

const detect = () => Promise.resolve({ ok: true as const, value: ANSWER });

const areas = (): Element[] => [...document.querySelectorAll("[data-area]")];
const rows = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>("[data-detected]"),
];
const chips = (): HTMLElement[] => [
  ...document.querySelectorAll<HTMLElement>("[data-marker]"),
];
const outlinePath = (): Element => {
  const path = document.querySelector("path[data-area]");
  if (path === null) {
    throw new Error("no outlined entry");
  }
  return path;
};
/** An SVG element's class list as text (`className` is not a string there). */
const classes = (element: Element | null | undefined): string =>
  element?.getAttribute("class") ?? "";
/** The glow line of a highlighted entry: a wide line under the dark one, none otherwise. */
const glow = (): Element | null => document.querySelector("path[data-glow]");
/** The dashed line on top of the outline path. */
const dashes = (): Element => {
  const line = outlinePath().nextElementSibling;
  if (line === null) {
    throw new Error("no dashed line");
  }
  return line;
};

describe("step 1: outlines", () => {
  it("draws an entry with an outline as a path and any other as the box", async () => {
    await photoAndFrame({ detect });
    const [outlined, boxed] = areas();
    expect(areas()).toHaveLength(2);
    expect(outlined?.tagName.toLowerCase()).toBe("path");
    expect(outlined?.getAttribute("data-keep")).toBe("true");
    expect(boxed?.tagName.toLowerCase()).toBe("div");
    expect(boxed?.getAttribute("data-keep")).toBe("true");
    expect(document.querySelectorAll("[data-testid=markers] svg")).toHaveLength(
      1,
    );
    // The chips are the same as ever, one per entry.
    expect(chips()).toHaveLength(2);
  });

  it("draws no layer when no entry has an outline", async () => {
    await photoAndFrame();
    expect(document.querySelector("[data-testid=markers] svg")).toBeNull();
    expect(areas().every((area) => area.tagName.toLowerCase() === "div")).toBe(
      true,
    );
  });

  it("lays all rings of the outline in frame fractions over the stretched box", async () => {
    await photoAndFrame({ detect });
    const svg = document.querySelector("[data-testid=markers] svg");
    expect(svg?.getAttribute("viewBox")).toBe("0 0 1 1");
    expect(svg?.getAttribute("preserveAspectRatio")).toBe("none");
    expect(classes(svg)).toContain("pointer-events-none");
    expect(outlinePath().getAttribute("d")).toBe(
      "M0.1 0.2 L0.4 0.2 L0.4 0.8 L0.1 0.8Z M0.5 0.3 L0.55 0.3 L0.55 0.4Z",
    );
    expect(dashes().getAttribute("d")).toBe(outlinePath().getAttribute("d"));
    expect(outlinePath().getAttribute("fill-rule")).toBe("evenodd");
    for (const line of [outlinePath(), dashes()]) {
      expect(line.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    }
  });

  it("leaves a ring nested inside another open as a hole, in the same path", async () => {
    const nested: Outline = [
      [
        [0.1, 0.1],
        [0.9, 0.1],
        [0.9, 0.9],
        [0.1, 0.9],
      ],
      [
        [0.3, 0.3],
        [0.7, 0.3],
        [0.7, 0.7],
        [0.3, 0.7],
      ],
    ];
    await photoAndFrame({
      detect: () =>
        Promise.resolve({
          ok: true as const,
          value: [
            {
              type: "rail",
              x: 0.1,
              width: 0.3,
              y: 0.1,
              height: 0.8,
              outline: nested,
            },
          ],
        }),
    });
    expect(outlinePath().getAttribute("fill-rule")).toBe("evenodd");
    expect(outlinePath().getAttribute("d")).toContain("M0.3 0.3");
    expect(document.querySelectorAll("path[data-area]")).toHaveLength(1);
  });

  it("draws a dark line under a light dashed one that creeps", async () => {
    await photoAndFrame({ detect });
    expect(classes(outlinePath())).toContain("stroke-ground");
    expect(outlinePath().getAttribute("stroke-dasharray")).toBeNull();
    expect(classes(dashes())).toContain("animate-ants");
    expect(dashes().getAttribute("stroke-dasharray")).toBe("6 6");
    expect(dashes().getAttribute("aria-hidden")).toBe("true");
    expect(dashes().hasAttribute("data-area")).toBe(false);
  });

  it("shows a kept object in the accent colour with a clear inside", async () => {
    await photoAndFrame({ detect });
    expect(classes(dashes())).toContain("stroke-accent");
    expect(classes(outlinePath())).toContain("fill-accent/0");
    expect(outlinePath().getAttribute("fill")).toBeNull();
  });

  it("shows a removed object in paper colour over the hatch, and follows the toggle", async () => {
    await photoAndFrame({ detect });
    await userEvent.setup().click(
      within(rows()[0] as HTMLElement).getByRole("button", {
        name: "Entfernen",
      }),
    );
    expect(outlinePath().getAttribute("data-keep")).toBe("false");
    expect(classes(dashes())).toContain("stroke-paper");
    expect(outlinePath().getAttribute("fill")).toBe("url(#outline-hatch)");
    const hatch = document.getElementById("outline-hatch");
    expect(hatch?.tagName.toLowerCase()).toBe("pattern");
    // In screen pixels: the box is measured, so the stripes are not stretched with the frame.
    expect(hatch?.getAttribute("patternTransform")).toMatch(
      /^scale\(.+\) rotate\(45\)$/,
    );
    await userEvent.setup().click(
      within(rows()[0] as HTMLElement).getByRole("button", {
        name: "Behalten",
      }),
    );
    expect(outlinePath().getAttribute("data-keep")).toBe("true");
    expect(classes(dashes())).toContain("stroke-accent");
  });

  it("keeps a removed box below the outlines and a kept box above them", async () => {
    await photoAndFrame({ detect });
    const svg = document.querySelector("[data-testid=markers] svg") as Element;
    const shelf = (): Element =>
      areas().find(
        (area) =>
          area.getAttribute("data-area") === rows()[1]?.dataset.detected,
      ) as Element;
    const above = (a: Element, b: Element): boolean =>
      Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    expect(above(svg, shelf())).toBe(true);
    await userEvent.setup().click(
      within(rows()[1] as HTMLElement).getByRole("button", {
        name: "Entfernen",
      }),
    );
    expect(shelf().getAttribute("data-keep")).toBe("false");
    expect(above(shelf(), svg)).toBe(true);
  });

  it("lights the outline of a hovered row or chip, and lets go again", async () => {
    await photoAndFrame({ detect });
    const user = userEvent.setup();
    expect(classes(outlinePath())).not.toContain("fill-accent/25");
    await user.hover(rows()[0] as HTMLElement);
    expect(classes(outlinePath())).toContain("fill-accent/25");
    expect(glow()?.getAttribute("data-glow")).toBe(
      outlinePath().getAttribute("data-area"),
    );
    await user.unhover(rows()[0] as HTMLElement);
    expect(classes(outlinePath())).not.toContain("fill-accent/25");
    await user.hover(chips()[0] as HTMLElement);
    expect(classes(outlinePath())).toContain("fill-accent/25");
    // The other entry has no outline and is not lit by it.
    expect(areas()[1]?.className).not.toContain("bg-accent/25");
  });

  it("draws the glow as a wide line in screen pixels, never as a filter", async () => {
    await photoAndFrame({ detect });
    const user = userEvent.setup();
    expect(glow()).toBeNull();
    await user.hover(rows()[0] as HTMLElement);
    const line = glow();
    expect(line?.getAttribute("vector-effect")).toBe("non-scaling-stroke");
    expect(line?.getAttribute("stroke-linejoin")).toBe("round");
    expect(Number(line?.getAttribute("stroke-width"))).toBeGreaterThan(
      Number(outlinePath().getAttribute("stroke-width")),
    );
    expect(line?.nextElementSibling).toBe(outlinePath());
    // A filter inside the stretched drawing would be sized in frame fractions, not pixels.
    const svg = document.querySelector("[data-testid=markers] svg");
    for (const element of svg?.querySelectorAll("*") ?? []) {
      expect(classes(element)).not.toContain("drop-shadow");
    }
    await user.unhover(rows()[0] as HTMLElement);
    expect(glow()).toBeNull();
  });

  it("lights a removed outline brighter", async () => {
    await photoAndFrame({ detect });
    const user = userEvent.setup();
    await user.click(
      within(rows()[0] as HTMLElement).getByRole("button", {
        name: "Entfernen",
      }),
    );
    await user.unhover(rows()[0] as HTMLElement);
    expect(classes(outlinePath())).not.toContain("brightness-150");
    await user.hover(rows()[0] as HTMLElement);
    expect(classes(outlinePath())).toContain("brightness-150");
  });

  it("shows the legend with both looks", async () => {
    await photoAndFrame({ detect });
    expect(screen.getByText("bleibt")).toBeTruthy();
    expect(screen.getByText("wird entfernt")).toBeTruthy();
  });
});

describe("outlines and the stored project", () => {
  it("survive a reload", async () => {
    const world = await photoAndFrame({ detect });
    expect(world.newStore().getState().project.detected[0]?.outline).toEqual(
      RAIL_OUTLINE,
    );
    expect(world.newStore().getState().project.detected[1]?.outline).toBe(
      undefined,
    );
  });

  it("lose only an invalid outline when the stored project is read", async () => {
    const world = await photoAndFrame({ detect });
    const stored = JSON.parse(world.storage.data.get(STORAGE_KEY) ?? "{}") as {
      state: { project: { detected: { outline?: unknown }[] } };
    };
    stored.state.project.detected[0] = {
      ...stored.state.project.detected[0],
      outline: [
        [
          [0, 0],
          [2, 2],
        ],
      ],
    };
    world.storage.data.set(STORAGE_KEY, JSON.stringify(stored));
    const project = world.newStore().getState().project;
    expect(project.detected).toHaveLength(2);
    expect(project.detected[0]?.outline).toBeUndefined();
    expect(project.photoUrl).not.toBeNull();
  });
});

describe("outlines and reduced motion", () => {
  const css = readFileSync(
    resolve(import.meta.dirname, "../../src/wall/styles.css"),
    "utf8",
  );

  // jsdom evaluates no media query: this reads the style sheet as text, so it proves what the
  // sheet says, not what a browser does with it.
  it("moves the dashes by one dash period with a keyframe on the dash offset", () => {
    expect(css).toMatch(/--animate-ants:\s*ants 1\.2s linear infinite/);
    expect(css).toMatch(
      /@keyframes ants\s*\{\s*to\s*\{\s*stroke-dashoffset:\s*-12(?:px)?;/,
    );
  });

  it("switches every animation off under reduced motion, SVG elements included", () => {
    const block =
      /@media \(prefers-reduced-motion: reduce\)\s*\{([^}]*)\}/.exec(css);
    expect(block?.[1]).toMatch(/\*,/);
    expect(block?.[1]).toMatch(/animation:\s*none !important/);
  });
});
