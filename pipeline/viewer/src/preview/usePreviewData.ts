import { useEffect, useState } from "react";
import {
  CheckReportSchema,
  ModelsIndexSchema,
  type CheckReport,
  type ModelsIndex,
} from "../../../src/schemas/models.ts";
import { fetchJson, publicUrl } from "../shared/fetch-json.ts";

export type PreviewData =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; index: ModelsIndex; report: CheckReport | null };

/** Loads `models/index.json` (required) and `models/report.json` from `check --json` (optional). */
export function usePreviewData(): PreviewData {
  const [data, setData] = useState<PreviewData>({ status: "loading" });

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const index = await fetchJson(
          publicUrl("models/index.json"),
          ModelsIndexSchema,
        );
        const report = await fetchJson(
          publicUrl("models/report.json"),
          CheckReportSchema,
        ).catch(() => null);
        if (!cancelled) setData({ status: "ready", index, report });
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
