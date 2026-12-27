import type { ReactElement, ReactNode } from "react";

type Props = {
  readonly heading: string;
  readonly intro: string | null;
  /**
   * The sidebar scrolls inside itself and leaves the page height to the stage (every step: the
   * stage is sized to fit the viewport). Only while it stands beside the stage:
   * below 960 px it wraps under it and takes its own height again (the stage needs 560 px and
   * the sidebar 360 px, so they wrap just under 920 px).
   */
  readonly scrollsInside?: boolean;
  /**
   * A block is pinned to the bottom of the scrolling sidebar (step 1's actions): focused
   * controls scroll clear of it.
   */
  readonly pinnedBottom?: boolean;
  readonly children?: ReactNode;
};

export function Sidebar({
  heading,
  intro,
  scrollsInside = false,
  pinnedBottom = false,
  children,
}: Props): ReactElement {
  return (
    <aside
      data-scrolls-inside={scrollsInside ? "true" : undefined}
      className={`flex-[1_1_360px] border-l border-line ${scrollsInside ? "min-[960px]:relative" : ""}`}
    >
      <div
        className={`animate-fade-in p-6 ${scrollsInside ? "min-[960px]:absolute min-[960px]:inset-0 min-[960px]:overflow-y-auto min-[960px]:[scrollbar-gutter:stable]" : ""} ${scrollsInside && pinnedBottom ? "min-[960px]:scroll-pb-52" : ""}`}
      >
        <h1 className="font-display text-[28px] font-medium leading-[1.15]">
          {heading}
        </h1>
        {intro === null ? null : (
          <p className="mt-3 leading-[1.6] text-muted">{intro}</p>
        )}
        {children}
      </div>
    </aside>
  );
}
