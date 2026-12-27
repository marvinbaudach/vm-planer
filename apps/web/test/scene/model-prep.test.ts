import { describe, expect, it } from "vitest";
import {
  BoxGeometry,
  Color,
  Group,
  Mesh,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  type Object3D,
} from "three";
import { prepareModel } from "../../src/scene/garments/model-prep.ts";
import { meshesOf } from "../../src/scene/garments/ModelOutline.tsx";

/** A property of every mesh below `root`, in traversal order. */
function fromMeshes(root: Object3D, key: string): unknown[] {
  return meshesOf(root).map((mesh): unknown => Reflect.get(mesh, key));
}

function sheenMaterial(): MeshPhysicalMaterial {
  return new MeshPhysicalMaterial({
    color: "#1c2a44",
    roughness: 0.8,
    sheen: 1,
    sheenRoughness: 0.5,
    sheenColor: new Color("#8a93a8"),
  });
}

/** A model as the loader hands it over: nested nodes, shared geometry, baked materials. */
function loadedModel() {
  const geometry = new BoxGeometry();
  const fabric = sheenMaterial();
  const trim = new MeshStandardMaterial({ color: "#222222" });
  const body = new Mesh(geometry, fabric);
  const button = new Mesh(geometry, trim);
  const root = new Group();
  const nested = new Group();
  nested.add(button);
  root.add(body, nested);
  return { root, body, button, geometry, fabric, trim };
}

describe("prepareModel", () => {
  it("switches shadows on for every mesh of the copy", () => {
    const { root } = loadedModel();
    const copy = prepareModel(root);
    expect(fromMeshes(copy, "castShadow")).toEqual([true, true]);
    expect(fromMeshes(copy, "receiveShadow")).toEqual([true, true]);
  });

  it("keeps the baked materials: the same instances, sheen untouched", () => {
    const { root, fabric, trim } = loadedModel();
    const copy = prepareModel(root);
    const materials = fromMeshes(copy, "material");
    expect(materials).toHaveLength(2);
    expect(materials[0]).toBe(fabric);
    expect(materials[1]).toBe(trim);
    expect(fabric.sheen).toBe(1);
    expect(fabric.sheenRoughness).toBe(0.5);
    expect(fabric.sheenColor.getHexString()).toBe("8a93a8");
    expect(fabric.color.getHexString()).toBe("1c2a44");
  });

  it("shares geometry with the source and leaves the source alone", () => {
    const { root, body, button, geometry } = loadedModel();
    const copy = prepareModel(root);
    expect(copy).not.toBe(root);
    const geometries = fromMeshes(copy, "geometry");
    expect(geometries[0]).toBe(geometry);
    expect(geometries[1]).toBe(geometry);
    expect(body.castShadow).toBe(false);
    expect(button.receiveShadow).toBe(false);
  });

  it("handles a model that is a single mesh", () => {
    const material = sheenMaterial();
    const copy = prepareModel(new Mesh(new BoxGeometry(), material));
    expect(fromMeshes(copy, "castShadow")).toEqual([true]);
    expect(fromMeshes(copy, "material")[0]).toBe(material);
  });
});
