import type { Example } from "./types.ts";
import { spanOf } from "./span.ts";

const guideline =
  "Hang everything as a colour gradient from light to dark. Hero pieces at eye level. Dress the window mannequin in a complete look. No more than 6 pieces per rail.";

export const colourStory: Example = {
  id: "colour-story",
  title: "Colour story",
  guideline,
  ruleSet: {
    rules: [
      {
        id: "r1",
        source: spanOf(guideline, "a colour gradient from light to dark"),
        type: "colorGradient",
        scope: {},
        direction: "lightToDark",
      },
      {
        id: "r2",
        source: spanOf(guideline, "Hero pieces at eye level."),
        type: "heroAtEyeLevel",
        selector: { tags: ["hero"] },
      },
      {
        id: "r3",
        source: spanOf(
          guideline,
          "Dress the window mannequin in a complete look.",
        ),
        type: "lookOnMannequin",
        lookId: "look-city",
        zone: "window",
      },
      {
        id: "r4",
        source: spanOf(guideline, "No more than 6 pieces per rail."),
        type: "maxPerFixture",
        scope: {},
        max: 6,
      },
    ],
    unsupported: [
      {
        text: "Hang everything",
        reason:
          "The presentation mode (hanging or folded) cannot be set by a rule yet.",
      },
    ],
  },
};
