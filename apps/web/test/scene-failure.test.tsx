import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App.tsx";

// The lazy canvas chunk fails to load, as after a redeploy with stale hashed chunks.
vi.mock("../src/scene/StoreCanvas.tsx", () => {
  throw new Error("Failed to fetch dynamically imported module");
});

// Vitest runs with globals off, so Testing Library does not register its own cleanup.
afterEach(cleanup);

describe("a failed canvas chunk", () => {
  it("replaces only the scene with a reload hint and keeps the panels", async () => {
    // React and the boundary both log the caught error.
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.spyOn(console, "warn").mockImplementation(() => undefined);
    render(<App webgl2 />);
    expect((await screen.findByRole("alert")).textContent).toContain(
      "The 3D view could not be loaded",
    );
    expect(screen.getByRole("button", { name: "Reload page" })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe(
      "Talvern",
    );
    expect(screen.getByRole("button", { name: "Flagship" })).toBeTruthy();
    expect(screen.queryByRole("status")).toBeNull();
  });
});
