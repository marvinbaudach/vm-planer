import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AssetBoundary } from "../../src/scene/garments/AssetBoundary.tsx";

afterEach(cleanup);

function Broken(): never {
  throw new Error("404");
}

describe("AssetBoundary", () => {
  it("shows the fallback when the asset throws and warns once per URL", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const error = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const url = "assets/looks/look-test.glb";
    render(
      <>
        <AssetBoundary url={url} fallback={<p>template</p>}>
          <Broken />
        </AssetBoundary>
        <AssetBoundary url={url} fallback={<p>template again</p>}>
          <Broken />
        </AssetBoundary>
      </>,
    );
    expect(screen.getByText("template")).toBeTruthy();
    expect(screen.getByText("template again")).toBeTruthy();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[0])).toContain(url);
    warn.mockRestore();
    error.mockRestore();
  });

  it("renders its children when nothing fails", () => {
    render(
      <AssetBoundary url="ok.glb" fallback={<p>template</p>}>
        <p>model</p>
      </AssetBoundary>,
    );
    expect(screen.getByText("model")).toBeTruthy();
  });
});
