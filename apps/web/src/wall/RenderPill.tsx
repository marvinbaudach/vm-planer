import type { Lang } from "@vm-planner/wall";
import type { ReactElement } from "react";
import type { Activity } from "./store-types.ts";
import { HEADER_BUTTON } from "./step2/buttons.ts";
import { useLang } from "./lang.ts";
import { PILL_TEXT } from "./text.ts";

type Props = {
  /** The render of step 3. */
  readonly activity: Activity;
  /** A render has landed and its reveal has not played yet. */
  readonly ready: boolean;
  /** The render failed and step 3 has not been shown since. */
  readonly failedUnseen: boolean;
  /** Step 3 can be reached: without it a button would lead nowhere. */
  readonly canView: boolean;
  readonly onView: () => void;
};

/**
 * What the render is doing, for steps 1 and 2 where step 3 is not in sight: a status while it
 * runs, a button when it has landed or failed. The button goes to step 3; the page never
 * changes the step by itself. What a screen reader hears is `RenderAnnouncer`'s.
 */
export function RenderPill({
  activity,
  ready,
  failedUnseen,
  canView,
  onView,
}: Props): ReactElement | null {
  const t = PILL_TEXT[useLang()];
  if (activity.status === "running") {
    return (
      <p className="flex shrink-0 animate-settle-in items-center gap-2 whitespace-nowrap text-muted">
        <span
          aria-hidden="true"
          className="inline-block size-3.5 animate-spin rounded-full border-2 border-current border-t-transparent"
        />
        {t.running}
      </p>
    );
  }
  const failed = activity.status === "failed" && failedUnseen;
  const label = failed ? t.failedView : ready ? t.readyView : null;
  return label === null || !canView ? null : (
    <button
      type="button"
      onClick={onView}
      className={`${HEADER_BUTTON} shrink-0 animate-settle-in whitespace-nowrap ${failed ? "border-danger" : "border-accent font-semibold"}`}
    >
      {label}
    </button>
  );
}

type AnnouncerProps = {
  readonly activity: Activity;
  readonly ready: boolean;
  /** Step 3 is shown: its own panel says the same, so this one stays silent. */
  readonly silent: boolean;
};

/** What the render is doing in words, or an empty text while there is nothing to say. */
function announcement(
  { activity, ready, silent }: AnnouncerProps,
  lang: Lang,
): string {
  const t = PILL_TEXT[lang];
  if (silent) {
    return "";
  }
  if (activity.status === "running") {
    return t.announceRunning;
  }
  if (activity.status === "failed") {
    return t.announceFailed;
  }
  return ready ? t.announceReady : "";
}

/**
 * The render's progress for a screen reader in steps 1 and 2. It is mounted by the page itself,
 * in every step and whatever the pill shows (the pill is gone while the header asks «Alles
 * verwerfen?»), and it is there before its text changes, so the change is announced. In step 3
 * the panel announces the render itself, so the text is empty there; the element stays.
 */
export function RenderAnnouncer(props: AnnouncerProps): ReactElement {
  const lang = useLang();
  return (
    <p role="status" className="sr-only">
      {announcement(props, lang)}
    </p>
  );
}
