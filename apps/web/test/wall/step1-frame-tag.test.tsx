import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { FrameOverlay } from "../../src/wall/step1/FrameOverlay.tsx";
import { tagPlace } from "../../src/wall/step1/frame-text.ts";

afterEach(cleanup);

// jsdom measures no box, so the overlay counts with the fallback size: 400 x 300 px.
const tagOf = (y: number, editable: boolean): HTMLElement => {
  render(
    <FrameOverlay
      region={{ x: 0.2, y, width: 0.5, height: 0.3 }}
      status="chosen"
      editable={editable}
      onCommit={() => undefined}
    />,
  );
  return screen.getByText("Gewählter Bereich");
};

describe("the frame's tag", () => {
  it("stands above the frame, a handle's reach clear of its edge, where there is room", () => {
    const tag = tagOf(0.5, true);
    expect(tag.className).toContain("bottom-full");
    expect(tag.className).toContain("mb-4");
  });

  it("goes inside, below the row of the handles, when the photo's top leaves no room", () => {
    const tag = tagOf(0.05, true);
    expect(tag.className).toContain("top-4");
    expect(tag.className).toContain("left-4");
    expect(tag.className).not.toContain("left-0");
    expect(tag.className).not.toContain("bottom-full");
  });

  it("keeps its place on the edge where the frame has no handles", () => {
    expect(tagOf(0.5, false).className).toContain("bottom-full");
    cleanup();
    expect(tagOf(0.02, false).className).toContain("top-0");
  });
});

describe("tagPlace", () => {
  it("needs 44 px above an editable frame, and turns on that edge", () => {
    expect(tagPlace(true, 43 / 300, 300)).toBe("left-4 top-4");
    expect(tagPlace(true, 44 / 300, 300)).toBe("left-0 bottom-full mb-4");
  });
});
