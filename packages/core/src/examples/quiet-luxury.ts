import type { Example } from "./types.ts";
import { spanOf } from "./span.ts";

const guideline =
  "Few pieces, generous spacing: at most 4 per rail. A complete look at the entrance. Group by category.";

export const quietLuxury: Example = {
  id: "quiet-luxury",
  title: "Quiet luxury",
  guideline,
  ruleSet: {
    rules: [
      {
        id: "r1",
        source: spanOf(guideline, "at most 4 per rail"),
        type: "maxPerFixture",
        scope: {},
        max: 4,
      },
      {
        id: "r2",
        source: spanOf(guideline, "A complete look at the entrance."),
        type: "lookOnMannequin",
        lookId: "look-evening",
        zone: "entrance",
      },
      {
        id: "r3",
        source: spanOf(guideline, "Group by category."),
        type: "groupByCategory",
        scope: {},
        order: ["outerwear", "knit", "top", "trousers", "dress"],
      },
    ],
    unsupported: [
      {
        text: "Few pieces, generous spacing",
        reason:
          "The number of pieces shown and their spacing are not rules yet.",
      },
    ],
  },
};
