import {
  cleanup,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { App } from "../../src/wall/App.tsx";
import {
  createWorld,
  persist,
  placedRail,
  putGatedProject,
  type World,
} from "./world.ts";
import { COLLECTION } from "./test-collection.ts";

beforeEach(() => {
  URL.createObjectURL = () => "blob:shell-test";
  URL.revokeObjectURL = () => undefined;
});

afterEach(cleanup);

/** A world whose stored project passes both gates: photo, frame, cleared photo and a placement. */
async function gatedWorld(step = 1): Promise<World> {
  const world = createWorld();
  persist(world, {
    step,
    project: await putGatedProject(world.images, { fixtures: [placedRail()] }),
  });
  return world;
}

const stepButton = (name: string): HTMLElement =>
  within(screen.getByRole("navigation", { name: "Schritte" })).getByRole(
    "button",
    { name },
  );

const STEP_3_INTRO =
  "Die Skizze wird mit ihren Positionen in den geleerten Bereich gesetzt und fotorealistisch gerendert.";

// Also asserts that exactly one step carries aria-current.
const currentStepLabel = (): string | null => {
  const nav = screen.getByRole("navigation", { name: "Schritte" });
  expect(nav.querySelectorAll("[aria-current]")).toHaveLength(1);
  const current = nav.querySelector('[aria-current="step"]');
  return current?.textContent.replace(/^\d/, "") ?? null;
};

describe("wall shell", () => {
  it("keeps the step bar in the header, so both can share a row", () => {
    render(<App store={createWorld().newStore()} />);
    expect(
      within(screen.getByRole("banner")).getByRole("navigation", {
        name: "Schritte",
      }),
    ).toBeTruthy();
  });

  it("says why «Weiter» is shut, and describes the button by it", () => {
    render(<App store={createWorld().newStore()} />);
    const next = screen.getByRole<HTMLButtonElement>("button", {
      name: "Weiter: Aufbau",
    });
    expect(next.disabled).toBe(true);
    const hint = screen.getByText("Erst ein Foto wählen.");
    expect(hint.closest("[role=status]")?.id).toBe(
      next.getAttribute("aria-describedby"),
    );
  });

  it("has no hint and no description once «Weiter» is open", async () => {
    const world = await gatedWorld(1);
    render(<App store={world.newStore()} images={world.images} />);
    const next = await screen.findByRole<HTMLButtonElement>("button", {
      name: "Weiter: Aufbau",
    });
    expect(next.disabled).toBe(false);
    expect(next.hasAttribute("aria-describedby")).toBe(false);
    expect(next.className).toContain("bg-ink");
  });

  it("puts a loaded step 1 photo inside the full-width surface box", async () => {
    const world = await gatedWorld(1);
    const { container } = render(
      <App store={world.newStore()} images={world.images} />,
    );
    await waitFor(() => {
      expect(document.querySelector("main img")).toBeTruthy();
    });
    const image = container.querySelector("main img");
    const surface = image?.parentElement?.parentElement;
    expect(surface?.className).toContain("w-full");
    expect(surface?.className).toContain("justify-center");
    expect(surface?.className).toContain("bg-surface");
  });

  it("starts on step 1", () => {
    render(<App store={createWorld().newStore()} />);
    expect(stepButton("Foto vorbereiten").getAttribute("aria-current")).toBe(
      "step",
    );
    expect(stepButton("Aufbau").hasAttribute("aria-current")).toBe(false);
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Foto vorbereiten",
    );
    expect(screen.getByText("Noch kein Foto.")).toBeTruthy();
    expect(
      screen.getByText("Foto des Shops wählen: Wand frontal und ganz im Bild."),
    ).toBeTruthy();
    expect(currentStepLabel()).toBe("Foto vorbereiten");
  });

  it("shows the header with the wordmark", () => {
    const { container } = render(<App store={createWorld().newStore()} />);
    expect(screen.getByText("Wand-Konfigurator")).toBeTruthy();
    expect(screen.queryByText("Neue Vorgabe")).toBeNull();
    const mark = container.querySelector('header svg[aria-hidden="true"]');
    expect(mark?.getAttribute("width")).toBe("24");
    expect(mark?.querySelectorAll("path")).toHaveLength(2);
    expect(mark?.querySelector("path")?.getAttribute("stroke")).toBe(
      "currentColor",
    );
  });

  it("uses the light outline for a disabled next step", () => {
    render(<App store={createWorld().newStore()} />);
    const next = screen.getByRole<HTMLButtonElement>("button", {
      name: "Weiter: Aufbau",
    });
    expect(next.disabled).toBe(true);
    expect(next.className).toContain("border-line-strong");
    expect(next.className).toContain("text-muted");
    expect(next.className).not.toContain("disabled:opacity");
  });

  it("moves to the clicked step", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld();
    render(<App store={world.newStore()} images={world.images} />);
    await user.click(stepButton("Rendern"));
    expect(currentStepLabel()).toBe("Rendern");
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Rendern",
    );
    expect(screen.getByText(STEP_3_INTRO)).toBeTruthy();
    await user.click(stepButton("Aufbau"));
    expect(currentStepLabel()).toBe("Aufbau");
    await waitFor(() => {
      expect(document.querySelector("main img")?.getAttribute("src")).toBe(
        "blob:shell-test",
      );
    });
    expect(screen.queryByText(/^Noch kein Foto/)).toBeNull();
  });

  it("moves with the footer buttons", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld();
    render(<App store={world.newStore()} images={world.images} />);
    await user.click(screen.getByRole("button", { name: "Weiter: Aufbau" }));
    expect(currentStepLabel()).toBe("Aufbau");
    await user.click(screen.getByRole("button", { name: "Weiter: Rendern" }));
    expect(currentStepLabel()).toBe("Rendern");
    await user.click(screen.getByRole("button", { name: "Zurück" }));
    expect(currentStepLabel()).toBe("Aufbau");
  });

  it("renders from the footer of step 2, once per arrangement", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld(2);
    const store = world.newStore();
    render(<App store={store} images={world.images} />);
    await user.click(screen.getByRole("button", { name: "Weiter: Rendern" }));
    expect(currentStepLabel()).toBe("Rendern");
    await waitFor(() => {
      expect(store.getState().project.versions).toHaveLength(1);
    });
    expect(world.api.renderCalls).toHaveLength(1);
    // The arrangement has its render: the button only leads there.
    await user.click(screen.getByRole("button", { name: "Zurück" }));
    await user.click(
      screen.getByRole("button", { name: "Weiter: Zum Render" }),
    );
    expect(currentStepLabel()).toBe("Rendern");
    expect(world.api.renderCalls).toHaveLength(1);
  });

  it("does not render from the step bar", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld(2);
    render(<App store={world.newStore()} images={world.images} />);
    await user.click(stepButton("Rendern"));
    expect(currentStepLabel()).toBe("Rendern");
    expect(world.api.renderCalls).toHaveLength(0);
  });

  it("returns from step 2 to step 1 and disables Zurück there", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld();
    render(<App store={world.newStore()} images={world.images} />);
    await user.click(stepButton("Aufbau"));
    const back = screen.getByRole<HTMLButtonElement>("button", {
      name: "Zurück",
    });
    expect(back.disabled).toBe(false);
    await user.click(back);
    expect(currentStepLabel()).toBe("Foto vorbereiten");
    expect(
      screen.getByRole<HTMLButtonElement>("button", { name: "Zurück" })
        .disabled,
    ).toBe(true);
  });

  it("lets the sidebar of every step scroll inside itself, so the page keeps the stage's height", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld();
    render(<App store={world.newStore()} images={world.images} />);
    const scrolls = (): boolean =>
      screen.getByRole("complementary").hasAttribute("data-scrolls-inside");
    expect(scrolls()).toBe(true);
    await user.click(stepButton("Aufbau"));
    expect(scrolls()).toBe(true);
    await user.click(stepButton("Rendern"));
    expect(scrolls()).toBe(true);
  });

  it("disables Zurück on step 1", () => {
    render(<App store={createWorld().newStore()} />);
    const back = screen.getByRole<HTMLButtonElement>("button", {
      name: "Zurück",
    });
    expect(back.disabled).toBe(true);
  });

  it("has no forward button on step 3", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld();
    render(<App store={world.newStore()} images={world.images} />);
    await user.click(stepButton("Rendern"));
    expect(screen.queryByRole("button", { name: /^Weiter/ })).toBeNull();
    const back = screen.getByRole<HTMLButtonElement>("button", {
      name: "Zurück",
    });
    expect(back.disabled).toBe(false);
  });

  it("lists the eight products of the collection on step 2 only", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld();
    render(<App store={world.newStore()} images={world.images} />);
    expect(
      screen.queryByRole("list", { name: "Kollektion · BOSS" }),
    ).toBeNull();
    await user.click(stepButton("Aufbau"));
    const list = screen.getByRole("list", { name: "Kollektion · BOSS" });
    const items = within(list).getAllByRole("listitem");
    expect(items).toHaveLength(8);
    for (const product of COLLECTION) {
      expect(within(list).getByText(product.name)).toBeTruthy();
    }
    // Each product is one button now; its name is still listed.
    expect(within(list).getAllByRole("button")).toHaveLength(8);
    const images = list.querySelectorAll("img");
    expect(images).toHaveLength(8);
    for (const image of images) {
      expect(image.getAttribute("alt")).toBe("");
    }
  });

  it("restores the step after a remount on the same storage", async () => {
    const user = userEvent.setup();
    const world = await gatedWorld();
    const first = render(
      <App store={world.newStore()} images={world.images} />,
    );
    await user.click(stepButton("Rendern"));
    first.unmount();
    render(<App store={world.newStore()} images={world.images} />);
    expect(currentStepLabel()).toBe("Rendern");
    expect(screen.getByText("Noch kein Render.")).toBeTruthy();
  });
});
