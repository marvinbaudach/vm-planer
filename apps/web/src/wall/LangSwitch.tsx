import type { Lang } from "@vm-planner/wall";
import type { ReactElement } from "react";
import { chooseLang, useLang } from "./lang.ts";
import { HEADER_TEXT } from "./text.ts";

const OPTIONS: readonly { readonly lang: Lang; readonly label: string }[] = [
  { lang: "de", label: "DE" },
  { lang: "en", label: "EN" },
];

/** The language switch: two joined buttons, the chosen one pressed. Its auto margin pushes it and what follows it to the right. */
export function LangSwitch(): ReactElement {
  const lang = useLang();
  return (
    <div
      role="group"
      aria-label={HEADER_TEXT[lang].language}
      className="ml-auto flex shrink-0 overflow-hidden rounded-[2px] border border-line-strong"
    >
      {OPTIONS.map((option) => {
        const pressed = option.lang === lang;
        return (
          <button
            key={option.lang}
            type="button"
            aria-pressed={pressed}
            onClick={() => {
              chooseLang(option.lang);
            }}
            className={`h-9 px-3 text-[13px] font-semibold tracking-[0.08em] transition focus-visible:-outline-offset-2 ${pressed ? "bg-ink text-ground" : "bg-transparent text-muted enabled:hover:text-ink"}`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
