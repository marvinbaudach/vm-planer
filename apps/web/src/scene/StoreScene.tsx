import type { CameraPresetId, Mood, Selection } from "../state/app-state.ts";
import type { DerivedView } from "../state/derive.ts";
import { Effects } from "./Effects.tsx";
import { CameraRig } from "./camera/CameraRig.tsx";
import { Fixtures } from "./fixtures/Fixtures.tsx";
import { EnvironmentMap } from "./lighting/EnvironmentMap.tsx";
import { Lights } from "./lighting/Lights.tsx";
import { moodLighting } from "./lighting/moods.ts";
import { dressedFixtureIds } from "./placement.ts";
import { Placements } from "./Placements.tsx";
import { Room } from "./Room.tsx";
import type { Emphasis } from "./selection.ts";

export type StoreSceneProps = {
  /** Solved once by `StoreCanvas`; the lights read its ceiling track and hero targets. */
  view: DerivedView;
  mood: Mood;
  cameraPreset: CameraPresetId;
  /** Changes on every camera request, see `CameraRig`. */
  cameraRequest: number;
  selection: Selection | null;
  /** The pieces of the hovered or pinned rule card. */
  emphasis: Emphasis;
  onSelect: (selection: Selection) => void;
  /** Double-click on a piece: the detail view of its fixture. */
  onOpenFixture: (fixtureId: string) => void;
};

/** Everything inside the canvas; it takes plain props and reads no app context. */
export function StoreScene({
  view,
  mood,
  cameraPreset,
  cameraRequest,
  selection,
  emphasis,
  onSelect,
  onOpenFixture,
}: StoreSceneProps) {
  const { format } = view;
  return (
    <>
      <Lights view={view} mood={mood} />
      <EnvironmentMap intensity={moodLighting(mood).environmentIntensity} />
      <CameraRig
        format={format}
        preset={cameraPreset}
        request={cameraRequest}
      />
      <Room format={format} />
      <Fixtures format={format} skip={dressedFixtureIds(view)} />
      <Placements
        view={view}
        selection={selection}
        emphasis={emphasis}
        onSelect={onSelect}
        onOpenFixture={onOpenFixture}
      />
      <Effects />
    </>
  );
}
