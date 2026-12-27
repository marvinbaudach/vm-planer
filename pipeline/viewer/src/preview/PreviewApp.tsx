import { OrbitControls } from "@react-three/drei";
import { Canvas } from "@react-three/fiber";
import { Suspense, useState } from "react";
import type {
  CheckReport,
  FileReport,
  ModelsIndex,
} from "../../../src/schemas/models.ts";
import { Garment } from "../shared/Garment.tsx";
import { Hanger } from "../shared/Hanger.tsx";
import { Rail } from "../shared/Rail.tsx";
import { publicUrl } from "../shared/fetch-json.ts";
import { usePreviewData } from "./usePreviewData.ts";

const SLOT_SPACING_M = 0.8;
const RAIL_HEIGHT_M = 1.75;
const HOOK_RISE_M = 0.12;
const RAIL_RADIUS_M = 0.0125;
const RAIL_Z = 0;
const WALL_Z = -0.5;

export function PreviewApp() {
  const data = usePreviewData();
  if (data.status === "loading") return <p>Loading models...</p>;
  if (data.status === "error") {
    return (
      <p role="alert">
        Could not load the model list: {data.message}. Run{" "}
        <code>pnpm make:fixtures</code> or put GLBs into viewer/public/models/,
        then run <code>pnpm models:index</code>.
      </p>
    );
  }
  return <Preview index={data.index} report={data.report} />;
}

type PreviewProps = { index: ModelsIndex; report: CheckReport | null };

function slotX(position: number, count: number): number {
  return (position - (count - 1) / 2) * SLOT_SPACING_M;
}

function Preview({ index, report }: PreviewProps) {
  const [focus, setFocus] = useState<string | null>(null);
  const { models } = index;
  const railLength = Math.max(1.6, models.length * SLOT_SPACING_M + 0.4);
  const focusIndex = models.findIndex((m) => m.id === focus);
  const targetX = focusIndex >= 0 ? slotX(focusIndex, models.length) : 0;

  return (
    <main className="preview">
      <div className="stage">
        <div className="canvas-frame">
          <Canvas
            camera={{ position: [0, 1.4, 3.2], fov: 35, near: 0.05, far: 50 }}
            shadows
          >
            <hemisphereLight args={["#ffffff", "#8a8378", 1.2]} />
            <directionalLight position={[2, 4, 3]} intensity={1.8} castShadow />
            <Suspense fallback={null}>
              {models.map((model, position) => (
                <group key={model.id}>
                  <group
                    position={[
                      slotX(position, models.length),
                      RAIL_HEIGHT_M - HOOK_RISE_M,
                      RAIL_Z,
                    ]}
                  >
                    <Hanger hookRiseM={HOOK_RISE_M} />
                  </group>
                  <Garment
                    url={publicUrl(model.url)}
                    position={[
                      slotX(position, models.length),
                      RAIL_HEIGHT_M - HOOK_RISE_M,
                      RAIL_Z,
                    ]}
                    sheenOn
                  />
                </group>
              ))}
            </Suspense>
            <Rail
              lengthM={railLength}
              heightM={RAIL_HEIGHT_M}
              radiusM={RAIL_RADIUS_M}
              z={RAIL_Z}
              wallZ={WALL_Z}
            />
            <OrbitControls makeDefault target={[targetX, 1.1, RAIL_Z]} />
          </Canvas>
        </div>
      </div>
      <aside>
        <h1>Asset preview</h1>
        <p>{models.length} model(s). Click a name to centre it.</p>
        {report === null && (
          <p>
            No <code>models/report.json</code>: run{" "}
            <code>
              pnpm check &lt;glb&gt; --json viewer/public/models/report.json
            </code>
            .
          </p>
        )}
        <table>
          <thead>
            <tr>
              <th>Model</th>
              <th>Category</th>
              <th>Triangles</th>
              <th>Height</th>
              <th>Size</th>
            </tr>
          </thead>
          <tbody>
            {models.map((model) => (
              <ModelRow
                key={model.id}
                id={model.id}
                category={model.category}
                bytes={model.bytes}
                file={
                  report?.files.find((f) => model.url.endsWith(f.file)) ?? null
                }
                onSelect={setFocus}
              />
            ))}
          </tbody>
        </table>
        {report && (
          <p>
            Total {(report.totalBytes / 1e6).toFixed(2)} MB,{" "}
            {report.ok ? "all within budget" : "violations found"}.
          </p>
        )}
      </aside>
    </main>
  );
}

type RowProps = {
  id: string;
  category: string | null;
  bytes: number;
  file: FileReport | null;
  onSelect: (id: string) => void;
};

function ModelRow({ id, category, bytes, file, onSelect }: RowProps) {
  return (
    <>
      <tr>
        <td>
          <button type="button" onClick={() => onSelect(id)}>
            {id}
          </button>
        </td>
        <td>{category ?? "?"}</td>
        <td>{file ? file.triangles : "-"}</td>
        <td>{file ? `${file.bboxCm.size[1].toFixed(1)} cm` : "-"}</td>
        <td>{(bytes / 1e6).toFixed(2)} MB</td>
      </tr>
      {file?.violations.map((violation) => (
        <tr key={violation}>
          <td colSpan={5} className="violation">
            {violation}
          </td>
        </tr>
      ))}
    </>
  );
}
