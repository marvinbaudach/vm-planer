import { categoryStory } from "./category-story.ts";
import { colourStory } from "./colour-story.ts";
import { quietLuxury } from "./quiet-luxury.ts";
import type { Example } from "./types.ts";

export { categoryStory, colourStory, quietLuxury };
export type { Example };
export { spanOf } from "./span.ts";

export const EXAMPLES: readonly Example[] = [
  colourStory,
  categoryStory,
  quietLuxury,
];
