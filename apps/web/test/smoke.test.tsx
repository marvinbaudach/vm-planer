import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";

// jsdom has no WebGL; the canvas is covered by tests of its pure parts.
// The canvas is lazy-loaded: the module only arrives once the test opens the gate.
const gate = vi.hoisted(() => {
  let open: () => void = () => undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
});
vi.mock("../src/scene/StoreCanvas.tsx", async () => {
  await gate.opened;
  return { StoreCanvas: () => <div data-testid="store-canvas" /> };
});

// Vitest runs with globals off, so Testing Library does not register its own cleanup.
afterEach(cleanup);

describe("web shell", () => {
  it("renders the product name as the page heading", () => {
    render(<App webgl2 />);
    const heading = screen.getByRole("heading", { level: 1 });
    expect(heading.textContent).toBe("Talvern");
  });

  it("shows a loading state until the lazy canvas has arrived", async () => {
    render(<App webgl2 />);
    expect(screen.getByRole("status").textContent).toContain("Loading");
    expect(screen.queryByTestId("store-canvas")).toBeNull();
    gate.open();
    expect(await screen.findByTestId("store-canvas")).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });

  it("shows the text-only fallback instead of the planner without WebGL2", () => {
    render(<App webgl2={false} />);
    expect(screen.getByText(/needs WebGL 2/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Flagship" })).toBeNull();
  });

  it("renders the narrow-screen hint, which CSS reveals below 1024 px", () => {
    render(<App webgl2 />);
    expect(screen.getByRole("note").textContent).toContain("1024 px");
  });
});
