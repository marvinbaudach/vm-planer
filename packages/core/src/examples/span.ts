import type { Source } from "../schemas/rules.ts";

/** Span of the first occurrence of `text` in `guideline`. Throws if it is absent. */
export function spanOf(guideline: string, text: string): Source {
  const start = guideline.indexOf(text);
  if (start < 0) {
    throw new Error(`"${text}" does not occur in the guideline.`);
  }
  return { text, start, end: start + text.length };
}
