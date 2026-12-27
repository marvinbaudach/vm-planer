import { isConfirmedEmpty, type Project } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { useLang } from "../lang.ts";
import { CLEAR_NOTES_TEXT } from "./text.ts";

type Props = { readonly project: Project };

/** What the buttons do, in full; it scrolls with the list, only the one-line summary is pinned. */
export function ClearNotes({ project }: Props): ReactElement | null {
  const t = CLEAR_NOTES_TEXT[useLang()];
  if (project.region === null) {
    return null;
  }
  if (project.clearedPhotoUrl !== null) {
    return (
      <p className="mt-2 text-xs leading-[1.5] text-muted">
        {isConfirmedEmpty(project) ? t.undoEmpty : t.undoCleared}
      </p>
    );
  }
  return (
    <p className="mt-2 text-xs leading-[1.5] text-muted">{t.beforeClearing}</p>
  );
}
