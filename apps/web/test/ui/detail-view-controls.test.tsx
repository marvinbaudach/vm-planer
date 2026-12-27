import { cleanup, fireEvent, screen } from "@testing-library/react";
import { FORMATS } from "@vm-planner/core";
import { afterEach, describe, expect, it } from "vitest";
import { walkthroughOrder } from "../../src/scene/camera/walkthrough.ts";
import { appReducer, createInitialState } from "../../src/state/app-state.ts";
import { DetailViewControls } from "../../src/ui/DetailViewControls.tsx";
import { renderWithState } from "../helpers/render.tsx";

afterEach(cleanup);

const order = walkthroughOrder(FORMATS.flagship);
const inDetail = (fixtureId: string) =>
  appReducer(createInitialState(), {
    type: "setCameraPreset",
    preset: { kind: "fixture", fixtureId },
  });

describe("DetailViewControls", () => {
  it("shows nothing in the overview or a zone view", () => {
    const overview = renderWithState(<DetailViewControls />);
    expect(overview.container.innerHTML).toBe("");
    overview.unmount();
    const zone = renderWithState(
      <DetailViewControls />,
      appReducer(createInitialState(), {
        type: "setCameraPreset",
        preset: "wall-back",
      }),
    );
    expect(zone.container.innerHTML).toBe("");
  });

  it("names the fixture and its place in the walkthrough", () => {
    renderWithState(<DetailViewControls />, inDetail("window-plinth"));
    expect(
      screen.getByText(`Window · table · 3 of ${String(order.length)}`),
    ).toBeTruthy();
  });

  it("goes to the next and previous fixture, wrapping around", () => {
    const view = renderWithState(
      <DetailViewControls />,
      inDetail(order[0] ?? ""),
    );
    fireEvent.click(screen.getByRole("button", { name: "Next" }));
    expect(view.state().cameraPreset).toEqual({
      kind: "fixture",
      fixtureId: order[1],
    });
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    fireEvent.click(screen.getByRole("button", { name: "Previous" }));
    expect(view.state().cameraPreset).toEqual({
      kind: "fixture",
      fixtureId: order.at(-1),
    });
  });

  it("returns to the overview with the Overview button", () => {
    const view = renderWithState(
      <DetailViewControls />,
      inDetail(order[0] ?? ""),
    );
    fireEvent.click(screen.getByRole("button", { name: "Overview" }));
    expect(view.state().cameraPreset).toBe("overview");
    expect(screen.queryByRole("button", { name: "Next" })).toBeNull();
  });
});
