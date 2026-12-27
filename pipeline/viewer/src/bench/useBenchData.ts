import { useEffect, useState } from "react";
import { SceneSchema, type Scene } from "../../../src/schemas/scene.ts";
import sceneUrl from "../../../scene/spike1.json?url";
import { fetchJson, fileExists, publicUrl } from "../shared/fetch-json.ts";

export type BenchData =
  | { status: "loading" }
  | { status: "error"; message: string }
  | {
      status: "ready";
      scene: Scene;
      missingModels: string[];
      hdriAvailable: boolean;
    };

/** Loads `scene/spike1.json` and checks that the models and the HDRI it names exist. */
export function useBenchData(): BenchData {
  const [data, setData] = useState<BenchData>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const scene = await fetchJson(sceneUrl, SceneSchema);
        const modelChecks = await Promise.all(
          scene.garments.map(async (g) => ({
            url: g.url,
            ok: await fileExists(publicUrl(g.url)),
          })),
        );
        const hdriAvailable = await fileExists(publicUrl(scene.hdri.file));
        if (cancelled) return;
        setData({
          status: "ready",
          scene,
          missingModels: modelChecks.filter((c) => !c.ok).map((c) => c.url),
          hdriAvailable,
        });
      } catch (error) {
        if (!cancelled)
          setData({
            status: "error",
            message: error instanceof Error ? error.message : String(error),
          });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return data;
}
