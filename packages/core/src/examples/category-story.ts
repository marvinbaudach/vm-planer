import type { Example } from "./types.ts";
import { spanOf } from "./span.ts";

const guideline =
  "Outerwear first at the entrance, then knitwear, then trousers. Fold the knitwear on the centre table. Hero pieces at eye level.";

export const categoryStory: Example = {
  id: "category-story",
  title: "Category story",
  guideline,
  ruleSet: {
    rules: [
      {
        id: "r1",
        source: spanOf(guideline, "Outerwear first at the entrance"),
        type: "zonePlacement",
        selector: { categories: ["outerwear"] },
        zone: "entrance",
      },
      {
        id: "r2",
        source: spanOf(
          guideline,
          "Outerwear first at the entrance, then knitwear, then trousers.",
        ),
        type: "groupByCategory",
        scope: {},
        order: ["outerwear", "knit", "trousers"],
      },
      {
        id: "r3",
        source: spanOf(guideline, "Fold the knitwear on the centre table."),
        type: "zonePlacement",
        selector: { categories: ["knit"] },
        zone: "center",
      },
      {
        id: "r4",
        source: spanOf(guideline, "Hero pieces at eye level."),
        type: "heroAtEyeLevel",
        selector: { tags: ["hero"] },
      },
    ],
    unsupported: [],
  },
};
