import { describe, expect, it } from "vitest";
import { BoxGeometry, Group, Mesh } from "three";
import { meshesOf } from "../../src/scene/garments/ModelOutline.tsx";

describe("meshesOf", () => {
  it("finds every mesh of a nested model, in traversal order", () => {
    const geometry = new BoxGeometry();
    const root = new Group();
    const first = new Mesh(geometry);
    const nested = new Group();
    const second = new Mesh(geometry);
    nested.add(second);
    root.add(first, nested);
    expect(meshesOf(root)).toEqual([first, second]);
  });

  it("includes the root when it is a mesh itself and finds none in an empty group", () => {
    const mesh = new Mesh(new BoxGeometry());
    expect(meshesOf(mesh)).toEqual([mesh]);
    expect(meshesOf(new Group())).toEqual([]);
  });
});
