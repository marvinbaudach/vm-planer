import { isSetupVersion, type RenderVersion } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { Block } from "../step2/Block.tsx";
import {
  arrangementText,
  lightText,
  versionMarks,
  versionTime,
} from "./summary.ts";
import { PANEL_TEXT, VERSION_TEXT } from "./text.ts";

type Props = {
  /** Newest first. */
  readonly versions: readonly RenderVersion[];
  readonly shownId: string | null;
  readonly onShow: (id: string) => void;
};

const HEADING_ID = "versions-heading";

/** "Versionen": one button per kept render; the one on show is pressed. */
export function VersionList({
  versions,
  shownId,
  onShow,
}: Props): ReactElement {
  const lang = useLang();
  const t = VERSION_TEXT[lang];
  return (
    <Block id={HEADING_ID} title={PANEL_TEXT[lang].versions}>
      <ul aria-labelledby={HEADING_ID} className="mt-3 grid gap-2">
        {versions.map((version) => (
          <li key={version.id} className="animate-fade-in">
            <button
              type="button"
              aria-pressed={version.id === shownId}
              onClick={() => {
                onShow(version.id);
              }}
              className={`block min-h-11 w-full rounded-[2px] border px-3 py-1 text-left transition enabled:active:scale-[0.99] ${version.id === shownId ? "border-accent bg-line" : "border-line bg-surface enabled:hover:border-accent enabled:hover:bg-line"}`}
            >
              <span className="block">
                {t.time(versionTime(version.createdAt))}
              </span>
              <span className="block text-xs text-muted">
                {`${isSetupVersion(version) ? t.setup : arrangementText(version.snapshot.fixtures)} · ${lightText(version.snapshot.light)}`}
              </span>
              {versionMarks(version).length === 0 ? null : (
                <span className="block text-xs text-muted">
                  {versionMarks(version).join(" · ")}
                </span>
              )}
            </button>
          </li>
        ))}
      </ul>
    </Block>
  );
}
