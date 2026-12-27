import { describe, expect, it } from "vitest";
import {
  MAX_VERSIONS,
  addVersion,
  plainImageKey,
  removeVersionImage,
  setVersionCheck,
  setVersionVideo,
  shownVersion,
  versionKeys,
  versionCollectionOf,
  versionSignOf,
  type RenderCheck,
  type RenderVersion,
} from "../src/index.ts";
import { deepFreeze, emptyProject } from "./builders.ts";

const version = (id: string): RenderVersion => ({
  id,
  createdAt: "2026-11-25T10:00:00.000Z",
  imageUrl: `idb:${id}`,
  snapshot: { fixtures: [], light: { kelvin: 3500, intensity: 80 } },
});

describe("addVersion", () => {
  it("puts the new version first without changing the input", () => {
    const project = deepFreeze(emptyProject({ versions: [version("a")] }));
    const { project: next, dropped } = addVersion(project, version("b"));
    expect(next.versions.map((v) => v.id)).toEqual(["b", "a"]);
    expect(dropped).toEqual([]);
    expect(project.versions.map((v) => v.id)).toEqual(["a"]);
  });

  it("keeps the newest five and hands back the version that fell off", () => {
    const ids = ["a", "b", "c", "d", "e"];
    const full = emptyProject({ versions: ids.map(version) });
    expect(full.versions).toHaveLength(MAX_VERSIONS);
    const { project, dropped } = addVersion(full, version("f"));
    expect(project.versions.map((v) => v.id)).toEqual([
      "f",
      "a",
      "b",
      "c",
      "d",
    ]);
    expect(dropped.map((v) => v.id)).toEqual(["e"]);
  });

  it("replaces a version of the same id instead of doubling it", () => {
    const project = emptyProject({ versions: [version("a")] });
    expect(addVersion(project, version("a")).project.versions).toHaveLength(1);
  });
});

describe("removeVersionImage", () => {
  it("removes the version that holds the key, and nothing for an unknown key", () => {
    const project = emptyProject({ versions: [version("a"), version("b")] });
    expect(
      removeVersionImage(project, "idb:a").versions.map((v) => v.id),
    ).toEqual(["b"]);
    expect(removeVersionImage(project, "idb:zzz")).toBe(project);
  });
});

describe("shownVersion", () => {
  it("is the chosen version, else the newest, else null", () => {
    const versions = [version("b"), version("a")];
    expect(shownVersion(versions, "a")?.id).toBe("a");
    expect(shownVersion(versions, null)?.id).toBe("b");
    expect(shownVersion(versions, "gone")?.id).toBe("b");
    expect(shownVersion([], null)).toBeNull();
  });
});

describe("setVersionVideo", () => {
  it("sets the clip key on that version only, without changing the input", () => {
    const project = deepFreeze(
      emptyProject({ versions: [version("a"), version("b")] }),
    );
    const next = setVersionVideo(project, "b", "idb:clip");
    expect(next.versions.map((v) => v.videoUrl)).toEqual([
      undefined,
      "idb:clip",
    ]);
    expect(next.versions[0]).toBe(project.versions[0]);
    expect(project.versions[1]?.videoUrl).toBeUndefined();
  });

  it("returns the same project for an unknown id", () => {
    const project = emptyProject({ versions: [version("a")] });
    expect(setVersionVideo(project, "nope", "idb:clip")).toBe(project);
  });
});

describe("setVersionCheck", () => {
  const check: RenderCheck = {
    verdict: "minor",
    findings: [
      {
        kind: "artifact",
        severity: "minor",
        text: "Doppelte Kante.",
        fix: "Remove the doubled edge.",
      },
    ],
  };

  it("sets the check on that version only, without changing the input", () => {
    const project = deepFreeze(
      emptyProject({ versions: [version("a"), version("b")] }),
    );
    const next = setVersionCheck(project, "b", check);
    expect(next.versions.map((v) => v.check)).toEqual([undefined, check]);
    expect(next.versions[0]).toBe(project.versions[0]);
    expect(project.versions[1]?.check).toBeUndefined();
  });

  it("returns the same project for an unknown id", () => {
    const project = emptyProject({ versions: [version("a")] });
    expect(setVersionCheck(project, "nope", check)).toBe(project);
  });
});

describe("versionKeys", () => {
  it("lists the image, and the clip when there is one", () => {
    expect(versionKeys(version("a"))).toEqual(["idb:a"]);
    expect(versionKeys({ ...version("a"), videoUrl: "idb:clip" })).toEqual([
      "idb:a",
      "idb:clip",
    ]);
  });

  it("lists the plain picture too when a wordmark was set in", () => {
    const branded = { ...version("a"), plainUrl: "idb:plain" };
    expect(versionKeys(branded)).toEqual(["idb:a", "idb:plain"]);
    expect(versionKeys({ ...branded, videoUrl: "idb:clip" })).toEqual([
      "idb:a",
      "idb:plain",
      "idb:clip",
    ]);
  });
});

describe("plainImageKey", () => {
  it("is the plain picture when a wordmark was set in, else the image", () => {
    expect(plainImageKey(version("a"))).toBe("idb:a");
    expect(plainImageKey({ ...version("a"), plainUrl: "idb:plain" })).toBe(
      "idb:plain",
    );
  });
});

describe("versionCollectionOf", () => {
  const sign = { collectionId: "maxmara", x: 0.5, y: 0.2, size: 0.2 } as const;

  it("takes the snapshot's brand first, then its wordmark's, then the project's", () => {
    const project = { collectionId: "akris" } as const;
    expect(
      versionCollectionOf({ collectionId: "boss", sign }, project).id,
    ).toBe("boss");
    expect(versionCollectionOf({ sign }, project).id).toBe("maxmara");
    expect(versionCollectionOf({}, project).id).toBe("akris");
    expect(versionCollectionOf(undefined, project).id).toBe("akris");
  });

  it("is BOSS for a project that names none", () => {
    expect(versionCollectionOf({}, {}).id).toBe("boss");
  });
});

describe("versionSignOf", () => {
  const sign = { x: 0.532, y: 0.272, size: 0.052, shown: true };

  it("is nothing for a project without a sign", () => {
    expect(versionSignOf(emptyProject())).toBeUndefined();
  });

  it("is nothing for a hidden sign", () => {
    expect(
      versionSignOf(emptyProject({ sign: { ...sign, shown: false } })),
    ).toBeUndefined();
  });

  it("is the shown sign with BOSS's id when no brand is chosen", () => {
    expect(
      versionSignOf(emptyProject({ sign, collectionId: undefined })),
    ).toEqual({
      collectionId: "boss",
      x: 0.532,
      y: 0.272,
      size: 0.052,
    });
  });

  it("carries the chosen brand", () => {
    expect(
      versionSignOf(emptyProject({ sign, collectionId: "ralphlauren" })),
    ).toEqual({ collectionId: "ralphlauren", x: 0.532, y: 0.272, size: 0.052 });
  });
});
