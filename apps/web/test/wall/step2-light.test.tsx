import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../../src/wall/App.tsx";
import { inMain, inSidebar, mountStep2 } from "./step2-mount.tsx";

beforeEach(() => {
  URL.createObjectURL = () => "blob:step2-light";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

const slider = (name: string): HTMLInputElement =>
  screen.getByRole<HTMLInputElement>("slider", { name });

const SUMMARY = /^Licht · \d+ K · \d+ %$/;

/** The folding header of the light section: a button whose name is the summary. */
const lightButton = (): HTMLElement =>
  inSidebar().getByRole("button", { name: SUMMARY });

/** Mounts step 2 and unfolds the light section, as everything that needs a slider does. */
async function mountOpen(): Promise<Awaited<ReturnType<typeof mountStep2>>> {
  const step2 = await mountStep2();
  fireEvent.click(lightButton());
  return step2;
}

const layer = (id: "tint-color" | "tint-shade"): HTMLElement =>
  screen.getByTestId(id);

describe("step 2: the light section folds", () => {
  it("is folded at first and says what the light is", async () => {
    await mountStep2();
    const button = lightButton();
    expect(button.textContent).toBe("Licht · 3500 K · 80 %");
    expect(button.getAttribute("aria-expanded")).toBe("false");
    expect(inSidebar().queryAllByRole("slider")).toHaveLength(0);
    // The heading stays a heading, the button sits inside it.
    expect(
      inSidebar()
        .getByRole("heading", { name: /^Licht/ })
        .contains(button),
    ).toBe(true);
  });

  it("unfolds on a click, shows both sliders, and folds again", async () => {
    await mountStep2();
    fireEvent.click(lightButton());
    expect(
      inSidebar()
        .getByRole("button", { name: "Licht" })
        .getAttribute("aria-expanded"),
    ).toBe("true");
    expect(inSidebar().getAllByRole("slider")).toHaveLength(2);
    expect(
      inSidebar()
        .getByRole("group", { name: "Licht" })
        .contains(slider("Lichtfarbe")),
    ).toBe(true);
    fireEvent.click(inSidebar().getByRole("button", { name: "Licht" }));
    expect(inSidebar().queryAllByRole("slider")).toHaveLength(0);
    expect(lightButton().getAttribute("aria-expanded")).toBe("false");
  });

  it("names the changed light in the summary once folded again", async () => {
    await mountOpen();
    fireEvent.change(slider("Lichtfarbe"), { target: { value: "5000" } });
    fireEvent.change(slider("Lichtintensität"), { target: { value: "40" } });
    fireEvent.click(inSidebar().getByRole("button", { name: "Licht" }));
    expect(lightButton().textContent).toBe("Licht · 5000 K · 40 %");
  });

  it("works from the keyboard: Enter and Space unfold and fold it", async () => {
    const user = userEvent.setup();
    await mountStep2();
    await user.tab();
    // Tab order: the header and the steps come first; walk to the folding button.
    while (document.activeElement !== lightButton()) {
      await user.tab();
    }
    await user.keyboard("{Enter}");
    expect(inSidebar().getAllByRole("slider")).toHaveLength(2);
    expect(document.activeElement).toBe(
      inSidebar().getByRole("button", { name: "Licht" }),
    );
    await user.keyboard(" ");
    expect(inSidebar().queryAllByRole("slider")).toHaveLength(0);
    expect(document.activeElement).toBe(lightButton());
  });

  it("is a target of at least 36 px and does not persist its state", async () => {
    const step2 = await mountOpen();
    expect(
      inSidebar().getByRole("button", { name: "Licht" }).className,
    ).toContain("min-h-9");
    cleanup();
    // A new page load: the light is the project's, the folding is not.
    render(<App store={step2.world.newStore()} images={step2.world.images} />);
    expect(await inSidebar().findByRole("button", { name: SUMMARY }));
    expect(inSidebar().queryAllByRole("slider")).toHaveLength(0);
  });
});

describe("step 2: the light", () => {
  it("keeps the sliders in the sidebar, so the stage has the room", async () => {
    await mountOpen();
    expect(
      inSidebar().getByRole("slider", { name: "Lichtfarbe" }),
    ).toBeTruthy();
    expect(
      inSidebar().getByRole("slider", { name: "Lichtintensität" }),
    ).toBeTruthy();
    expect(inMain().queryAllByRole("slider")).toHaveLength(0);
  });

  it("shows the stored light on both sliders", async () => {
    await mountOpen();
    expect(slider("Lichtfarbe").value).toBe("3500");
    expect(slider("Lichtfarbe").min).toBe("2700");
    expect(slider("Lichtfarbe").max).toBe("6500");
    expect(slider("Lichtfarbe").step).toBe("100");
    expect(slider("Lichtintensität").value).toBe("80");
    expect(slider("Lichtintensität").min).toBe("20");
    expect(slider("Lichtintensität").max).toBe("100");
    expect(slider("Lichtintensität").step).toBe("5");
    expect(screen.getByText("3500 K")).toBeTruthy();
    expect(screen.getByText("80 %")).toBeTruthy();
  });

  it("writes the colour slider to the project and shows its value", async () => {
    const step2 = await mountOpen();
    fireEvent.change(slider("Lichtfarbe"), { target: { value: "5000" } });
    expect(step2.store.getState().project.light).toEqual({
      kelvin: 5000,
      intensity: 80,
    });
    expect(screen.getByText("5000 K")).toBeTruthy();
  });

  it("writes the intensity slider to the project and shows its value", async () => {
    const step2 = await mountOpen();
    fireEvent.change(slider("Lichtintensität"), { target: { value: "40" } });
    expect(step2.store.getState().project.light).toEqual({
      kelvin: 3500,
      intensity: 40,
    });
    expect(screen.getByText("40 %")).toBeTruthy();
  });

  it("tints the sketch with the colour and the shade of the stored light", async () => {
    await mountOpen();
    // 3500 K and 80 %: rgb(242, 209, 172) at 0.35, and black at 0.11.
    expect(layer("tint-color").style.backgroundColor).toBe(
      "rgb(242, 209, 172)",
    );
    expect(Number(layer("tint-color").style.opacity)).toBeCloseTo(0.35);
    expect(layer("tint-color").style.mixBlendMode).toBe("multiply");
    expect(layer("tint-shade").style.backgroundColor).toBe("rgb(0, 0, 0)");
    expect(Number(layer("tint-shade").style.opacity)).toBeCloseTo(0.11);

    fireEvent.change(slider("Lichtfarbe"), { target: { value: "6500" } });
    fireEvent.change(slider("Lichtintensität"), { target: { value: "20" } });
    expect(layer("tint-color").style.backgroundColor).toBe(
      "rgb(195, 225, 255)",
    );
    expect(Number(layer("tint-shade").style.opacity)).toBeCloseTo(0.44);
  });

  it("keeps the tint out of the way of the pointer", async () => {
    await mountStep2();
    expect(layer("tint-color").className).toContain("pointer-events-none");
    expect(layer("tint-shade").className).toContain("pointer-events-none");
  });

  it("reads the light back after a reload", async () => {
    const step2 = await mountOpen();
    fireEvent.change(slider("Lichtfarbe"), { target: { value: "4200" } });
    expect(step2.world.newStore().getState().project.light.kelvin).toBe(4200);
  });
});
