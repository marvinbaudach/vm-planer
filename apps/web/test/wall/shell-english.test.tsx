import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../../src/wall/App.tsx";
import { currentLang } from "../../src/wall/lang.ts";
import { inEnglish } from "./english.ts";
import { germanIn } from "./no-german.ts";
import { createWorld, persist, placedRail, putGatedProject } from "./world.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:shell-english-test";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

inEnglish();

const shell = (): HTMLElement[] => [
  screen.getByRole("banner"),
  screen.getByRole("contentinfo"),
  screen.getByRole("navigation", { name: "Steps" }),
];

describe("the wall shell in English", () => {
  it("has no German in the header, the step bar and the footer", () => {
    render(<App store={createWorld().newStore()} />);
    for (const part of shell()) {
      expect(germanIn(part)).toEqual([]);
    }
  });

  it("says the title, the steps and the buttons in English", () => {
    render(<App store={createWorld().newStore()} />);
    expect(screen.getByText("Wall configurator")).toBeTruthy();
    const steps = within(screen.getByRole("navigation", { name: "Steps" }));
    expect(
      steps.getByRole("button", { name: "Prepare the photo" }),
    ).toBeTruthy();
    expect(steps.getByRole("button", { name: "Layout" })).toBeTruthy();
    expect(steps.getByRole("button", { name: "Render" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Back" })).toBeTruthy();
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Next: Layout" })
        .disabled,
    ).toBe(true);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Prepare the photo",
    );
  });

  it("says why “Next” is shut", () => {
    render(<App store={createWorld().newStore()} />);
    const hint = screen.getByText("Choose a photo first.");
    expect(hint.closest("[role=status]")?.id).toBe(
      screen
        .getByRole("button", { name: "Next: Layout" })
        .getAttribute("aria-describedby"),
    );
  });

  it("asks before it starts over, in English", async () => {
    const user = userEvent.setup();
    const world = createWorld();
    persist(world, {
      step: 1,
      project: await putGatedProject(world.images, {
        fixtures: [placedRail()],
      }),
    });
    render(<App store={world.newStore()} images={world.images} />);
    await user.click(await screen.findByRole("button", { name: "Start over" }));
    const question = screen.getByRole("group", { name: "Discard everything?" });
    expect(germanIn(question)).toEqual([]);
    expect(
      within(question).getByRole("button", { name: "Discard" }),
    ).toBeTruthy();
    expect(
      within(question).getByRole("button", { name: "Cancel" }),
    ).toBeTruthy();
  });

  it("moves with the footer buttons, in English", async () => {
    const user = userEvent.setup();
    const world = createWorld();
    persist(world, {
      step: 1,
      project: await putGatedProject(world.images, {
        fixtures: [placedRail()],
      }),
    });
    render(<App store={world.newStore()} images={world.images} />);
    await user.click(screen.getByRole("button", { name: "Next: Layout" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Layout",
    );
    await user.click(screen.getByRole("button", { name: "Next: Render" }));
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Render",
    );
    expect(
      screen.getByText(
        "The sketch is placed in the cleared area with its positions and rendered photorealistically.",
      ),
    ).toBeTruthy();
    expect(germanIn(screen.getByRole("banner"))).toEqual([]);
    expect(germanIn(screen.getByRole("contentinfo"))).toEqual([]);
  });
});

describe("the language switch", () => {
  it("is a group of two buttons, the page's language pressed", () => {
    render(<App store={createWorld().newStore()} />);
    const group = within(screen.getByRole("banner")).getByRole("group", {
      name: "Language",
    });
    expect(
      within(group)
        .getByRole("button", { name: "EN" })
        .getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      within(group)
        .getByRole("button", { name: "DE" })
        .getAttribute("aria-pressed"),
    ).toBe("false");
  });

  it("switches in place, keeps the choice and sets <html lang> and the title", async () => {
    const user = userEvent.setup();
    localStorage.removeItem("wall-lang");
    render(<App store={createWorld().newStore()} />);
    await user.click(screen.getByRole("button", { name: "DE" }));
    expect(currentLang()).toBe("de");
    expect(localStorage.getItem("wall-lang")).toBe("de");
    expect(document.documentElement.lang).toBe("de");
    expect(document.title).toBe("Wand-Konfigurator");
    expect(screen.getByRole("group", { name: "Sprache" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Weiter: Aufbau" })).toBeTruthy();
    expect(screen.getByText("Erst ein Foto wählen.")).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "EN" }));
    expect(currentLang()).toBe("en");
    expect(screen.getByRole("button", { name: "Next: Layout" })).toBeTruthy();
    expect(screen.getByText("Choose a photo first.")).toBeTruthy();
    localStorage.removeItem("wall-lang");
  });
});
