import { Document, NodeIO } from "@gltf-transform/core";
import {
  ALL_EXTENSIONS,
  KHRDracoMeshCompression,
  KHRMaterialsClearcoat,
  KHRMaterialsIOR,
  KHRMaterialsSheen,
  KHRMaterialsTransmission,
  KHRMaterialsVolume,
} from "@gltf-transform/extensions";
import draco3d from "draco3dgltf";
import { describe, expect, it } from "vitest";
import { checkFile, checkGlb } from "./check.ts";
import { createIO } from "./glb-io.ts";
import { inspectGlb, readDocument } from "./inspect.ts";
import { normalizeGlb } from "./normalize.ts";
import { CheckReportSchema } from "./schemas/models.ts";
import {
  buildSyntheticGarment,
  type SyntheticGarmentOptions,
} from "./synthetic-garment.ts";
import { addMeshNode, addPrimitive, quad, toGlb } from "./test-documents.ts";

const SMALL_GARMENT: SyntheticGarmentOptions = {
  columns: 24,
  rows: 24,
  texturePx: 64,
  offsetM: [0.4, -0.3, 0.2],
  scale: 1.5,
  color: [0.12, 0.13, 0.2],
  heightM: 0.9,
  halfWidthM: 0.28,
  flare: 0.25,
};

async function extensionNames(glb: Uint8Array): Promise<string[]> {
  const document = await (await createIO()).readBinary(glb);
  return document
    .getRoot()
    .listExtensionsUsed()
    .map((extension) => extension.extensionName);
}

async function sheenColorOf(glb: Uint8Array): Promise<number[]> {
  const document = await readDocument(glb);
  const [material] = document.getRoot().listMaterials();
  const sheen = material?.getExtension<
    ReturnType<KHRMaterialsSheen["createSheen"]>
  >("KHR_materials_sheen");
  if (!sheen) throw new Error("material has no sheen");
  return sheen.getSheenColorFactor();
}

describe("Draco input", () => {
  it("is read, and written back uncompressed", async () => {
    const plain = await buildSyntheticGarment(SMALL_GARMENT);
    const document = await (await createIO()).readBinary(plain);
    document
      .createExtension(KHRDracoMeshCompression)
      .setRequired(true)
      .setEncoderOptions({});
    const encoderIO = new NodeIO()
      .registerExtensions(ALL_EXTENSIONS)
      .registerDependencies({
        "draco3d.encoder": await draco3d.createEncoderModule(),
      });
    const compressed = await encoderIO.writeBinary(document);
    expect(await extensionNames(compressed)).toContain(
      "KHR_draco_mesh_compression",
    );

    const stats = await inspectGlb(compressed);
    expect(stats.triangles).toBe(2 * 24 * 24);

    const { glb, summary } = await normalizeGlb(compressed, {
      id: "draco",
      category: "top",
    });
    expect(summary.triangles).toBe(2 * 24 * 24);
    expect(await extensionNames(glb)).not.toContain(
      "KHR_draco_mesh_compression",
    );
  });
});

describe("material override", () => {
  it("drops every material extension but sheen and resets the alpha mode", async () => {
    const document = new Document();
    const material = document
      .createMaterial("glass")
      .setAlphaMode("BLEND")
      .setExtension(
        "KHR_materials_transmission",
        document.createExtension(KHRMaterialsTransmission).createTransmission(),
      )
      .setExtension(
        "KHR_materials_clearcoat",
        document.createExtension(KHRMaterialsClearcoat).createClearcoat(),
      )
      .setExtension(
        "KHR_materials_volume",
        document.createExtension(KHRMaterialsVolume).createVolume(),
      )
      .setExtension(
        "KHR_materials_ior",
        document.createExtension(KHRMaterialsIOR).createIOR(),
      );
    addMeshNode(document, document.createScene("s"), [
      addPrimitive(document, quad(2), { material }),
    ]);

    const { glb } = await normalizeGlb(await toGlb(document), {
      id: "glass",
      category: "top",
    });
    const names = await extensionNames(glb);
    expect(names).toContain("KHR_materials_sheen");
    for (const dropped of [
      "KHR_materials_transmission",
      "KHR_materials_clearcoat",
      "KHR_materials_volume",
      "KHR_materials_ior",
    ])
      expect(names).not.toContain(dropped);
    const [out] = (await readDocument(glb)).getRoot().listMaterials();
    expect(out?.getAlphaMode()).toBe("OPAQUE");
    expect(out?.listExtensions().map((e) => e.extensionName)).toEqual([
      "KHR_materials_sheen",
    ]);
  });
});

describe("primitives without a material", () => {
  async function glbWith(withMaterialToo: boolean): Promise<Uint8Array> {
    const document = new Document();
    const scene = document.createScene("s");
    const material = document.createMaterial("m");
    addMeshNode(document, scene, [
      addPrimitive(document, quad(2)),
      ...(withMaterialToo
        ? [addPrimitive(document, quad(2, 1), { material })]
        : []),
    ]);
    return toGlb(document);
  }

  it("check tells them apart from missing sheen", async () => {
    const some = await checkGlb(await glbWith(true), "some.glb", "top");
    expect(some.violations.join("\n")).toMatch(
      /1 primitive\(s\) without material/,
    );
    expect(some.violations.join("\n")).toMatch(/lack KHR_materials_sheen/);

    const none = await checkGlb(await glbWith(false), "none.glb", "top");
    expect(none.violations.join("\n")).toMatch(/no materials/);
  });

  it("normalize gives them a fabric material, so check passes", async () => {
    const { glb } = await normalizeGlb(await glbWith(true), {
      id: "mixed",
      category: "top",
    });
    expect((await checkGlb(glb, "mixed.glb")).violations).toEqual([]);
    const stats = await inspectGlb(glb);
    expect(stats.primitivesWithoutMaterial).toBe(0);
    expect(stats.materialsWithSheen).toBe(stats.materialCount);
  });
});

describe("non-triangle primitives", () => {
  async function garmentWithLine(): Promise<Uint8Array> {
    const document = new Document();
    const material = document.createMaterial("m");
    const line = addPrimitive(
      document,
      [
        [0, 0, 0],
        [0, 50, 0],
      ],
      { material, mode: 1 },
    );
    addMeshNode(document, document.createScene("s"), [
      addPrimitive(document, quad(2), { material }),
      line,
    ]);
    return toGlb(document);
  }

  it("do not count towards the bounds or triangles when inspecting", async () => {
    const stats = await inspectGlb(await garmentWithLine());
    expect(stats.triangles).toBe(2);
    expect(stats.bboxCm.size[1]).toBeCloseTo(200, 3);
  });

  it("are dropped by normalize before the model is scaled", async () => {
    const { glb, summary } = await normalizeGlb(await garmentWithLine(), {
      id: "line",
      category: "top",
    });
    expect(summary.bboxCm.size[1]).toBeCloseTo(72, 1);
    const document = await readDocument(glb);
    const modes = document
      .getRoot()
      .listMeshes()
      .flatMap((mesh) => mesh.listPrimitives().map((p) => p.getMode()));
    expect(modes.every((mode) => mode === 4)).toBe(true);
  });
});

describe("scenes", () => {
  async function twoScenes(): Promise<Uint8Array> {
    const document = new Document();
    const material = document.createMaterial("m");
    const first = document.createScene("first");
    const second = document.createScene("second");
    addMeshNode(document, first, [
      addPrimitive(document, quad(30, 5), { material }),
      addPrimitive(document, quad(30, 9), { material }),
    ]);
    addMeshNode(document, second, [
      addPrimitive(document, quad(2), { material }),
    ]);
    document.getRoot().setDefaultScene(second);
    return toGlb(document);
  }

  it("inspect looks at the default scene only", async () => {
    const stats = await inspectGlb(await twoScenes());
    expect(stats.triangles).toBe(2);
    expect(stats.bboxCm.size[1]).toBeCloseTo(200, 3);
  });

  it("normalize keeps the default scene and removes the others", async () => {
    const { glb, summary } = await normalizeGlb(await twoScenes(), {
      id: "scenes",
      category: "top",
    });
    expect(summary.triangles).toBe(2);
    expect(summary.bboxCm.size[1]).toBeCloseTo(72, 1);
    const document = await readDocument(glb);
    expect(document.getRoot().listScenes()).toHaveLength(1);
    expect(document.getRoot().listMeshes()).toHaveLength(1);
  });
});

describe("a model without geometry", () => {
  async function empty(): Promise<Uint8Array> {
    const document = new Document();
    addMeshNode(document, document.createScene("s"), [
      addPrimitive(
        document,
        [
          [0, 0, 0],
          [0, 1, 0],
        ],
        { mode: 1 },
      ),
    ]);
    return toGlb(document);
  }

  it("is a violation with a finite bbox, so report.json stays valid", async () => {
    const report = await checkGlb(await empty(), "empty.glb", "top");
    expect(report.violations).toEqual([expect.stringMatching(/no geometry/)]);
    expect(report.bboxCm.size).toEqual([0, 0, 0]);
    const parsed = CheckReportSchema.parse(
      JSON.parse(
        JSON.stringify({
          ok: false,
          totalBytes: report.bytes,
          files: [report],
        }),
      ),
    );
    expect(parsed.files[0]?.bboxCm.max).toEqual([0, 0, 0]);
  });

  it("is refused by normalize with a clear message", async () => {
    await expect(
      normalizeGlb(await empty(), { id: "empty", category: "top" }),
    ).rejects.toThrow(/no triangle geometry/);
  });
});

describe("per-file errors", () => {
  it("turn a corrupt or missing file into a violation instead of throwing", async () => {
    const { mkdtemp, rm, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");
    const dir = await mkdtemp(join(tmpdir(), "vm-planner-check-"));
    try {
      const corrupt = join(dir, "corrupt.glb");
      await writeFile(corrupt, "this is not a glb");
      const bad = await checkFile(corrupt);
      expect(bad.file).toBe("corrupt.glb");
      expect(bad.bytes).toBe(17);
      expect(bad.violations.join("\n")).toMatch(/could not be read/);
      const missing = await checkFile(join(dir, "missing.glb"), "top");
      expect(missing.category).toBe("top");
      expect(missing.violations.join("\n")).toMatch(/could not be read/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });

  it("report a texture whose size cannot be read", async () => {
    const document = new Document();
    const texture = document
      .createTexture("broken")
      .setImage(new Uint8Array([1, 2, 3, 4]))
      .setMimeType("image/webp");
    const material = document.createMaterial("m").setBaseColorTexture(texture);
    addMeshNode(document, document.createScene("s"), [
      addPrimitive(document, quad(2), { material }),
    ]);
    const report = await checkGlb(await toGlb(document), "tex.glb", "top");
    expect(report.violations.join("\n")).toMatch(
      /texture broken has an unreadable size/,
    );
  });
});

describe("sheen colour", () => {
  it("follows the average colour of the base-colour texture", async () => {
    const { glb } = await normalizeGlb(
      await buildSyntheticGarment(SMALL_GARMENT),
      { id: "navy", category: "top" },
    );
    const [r = 0, g = 0, b = 0] = await sheenColorOf(glb);
    // Navy: dark and blue-ish, not the 0.5 x white = grey the factor alone would give.
    expect(b).toBeGreaterThan(r * 1.4);
    expect(b).toBeGreaterThan(g * 1.4);
    expect(Math.max(r, g, b)).toBeLessThan(0.15);
    expect(r).toBeGreaterThan(0.03);
  });

  it("multiplies the texture average by the base colour factor", async () => {
    const plain = await buildSyntheticGarment(SMALL_GARMENT);
    const document = await readDocument(plain);
    document
      .getRoot()
      .listMaterials()
      .forEach((m) => m.setBaseColorFactor([0.5, 1, 1, 1]));
    const halved = await normalizeGlb(await toGlb(document), {
      id: "navy",
      category: "top",
    });
    const full = await normalizeGlb(plain, { id: "navy", category: "top" });
    const [halfR = 0, halfG = 0] = await sheenColorOf(halved.glb);
    const [fullR = 0, fullG = 0] = await sheenColorOf(full.glb);
    expect(halfR / fullR).toBeCloseTo(0.5, 1);
    expect(halfG / fullG).toBeCloseTo(1, 1);
  });

  it("uses the base colour factor for an untextured material", async () => {
    const document = new Document();
    const material = document
      .createMaterial("red")
      .setBaseColorFactor([0.8, 0.2, 0.1, 1]);
    addMeshNode(document, document.createScene("s"), [
      addPrimitive(document, quad(2), { material }),
    ]);
    const { glb } = await normalizeGlb(await toGlb(document), {
      id: "red",
      category: "top",
    });
    const [r = 0, g = 0, b = 0] = await sheenColorOf(glb);
    expect(r).toBeCloseTo(0.4, 5);
    expect(g).toBeCloseTo(0.1, 5);
    expect(b).toBeCloseTo(0.05, 5);
  });
});
