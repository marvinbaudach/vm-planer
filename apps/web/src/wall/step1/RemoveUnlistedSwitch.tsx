import { isConfirmedEmpty, type Project } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { currentLang, useLang } from "../lang.ts";
import { REMOVE_UNLISTED_TEXT } from "./text.ts";

type Props = {
  readonly project: Project;
  /** The area is cleared or being cleared: the mode is part of that result. */
  readonly locked: boolean;
  readonly onChange: (value: boolean) => void;
};

/** What the checkbox does in the current state, in one line under it. */
const explanation = (removeUnlisted: boolean): string => {
  const t = REMOVE_UNLISTED_TEXT[currentLang()];
  return removeUnlisted ? t.on : t.off;
};

/**
 * "Auch alles Übrige im Rahmen entfernen": off by default, so clearing takes out the merchandise
 * and the fixtures set to «Entfernen», nothing else. It scrolls with the list, not with the buttons.
 */
export function RemoveUnlistedSwitch({
  project,
  locked,
  onChange,
}: Props): ReactElement | null {
  const t = REMOVE_UNLISTED_TEXT[useLang()];
  if (project.region === null || isConfirmedEmpty(project)) {
    return null;
  }
  return (
    <label className="group mt-3 flex cursor-pointer items-start gap-2 has-[:disabled]:cursor-not-allowed">
      <input
        type="checkbox"
        checked={project.removeUnlisted}
        disabled={locked}
        onChange={(event) => {
          onChange(event.target.checked);
        }}
        className="mt-0.5 size-4 shrink-0 accent-accent transition enabled:group-hover:brightness-125 disabled:opacity-50"
      />
      <span className="min-w-0">
        <span className="block transition-colors group-has-[:enabled]:group-hover:text-accent">
          {t.label}
        </span>
        <span className="block text-xs leading-[1.5] text-muted">
          {explanation(project.removeUnlisted)}
        </span>
      </span>
    </label>
  );
}
