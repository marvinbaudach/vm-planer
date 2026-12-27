import { FixtureTypeSchema } from "@vm-planner/wall";
import { z } from "zod";
import type { ToolDefinition } from "../model/types.ts";

export const DETECT_TOOL_NAME = "report_fixtures";

export const DETECT_SYSTEM = `You look at a photo of one area of a shop wall and list the shop furniture in it, left to right, by calling the tool \`report_fixtures\` exactly once. Types: \`rail\` (a clothes rail or hanging rod), \`shelf\` (a shelf unit or wall shelves), \`table\` (a display table or bench), \`mannequin\` (a mannequin or dress form), \`cabinet\` (a tall closed cabinet or cupboard). For each piece give the box that covers it in the photo: \`x\`, its left edge, and \`width\`, as fractions of the image width, and \`y\`, its top edge, and \`height\`, as fractions of the image height, all between 0 and 1 (\`y\` counts from the top). The box is what the piece covers as it is visible: it includes the merchandise on or in it (clothes hanging on a rail, goods on a table or shelf, the garment on a mannequin) and the whole piece down to where it stands. Also report \`empty\` for each piece: \`true\` only when its box shows no merchandise and no decoration at all, so nothing hangs on the piece and nothing stands or lies on it, in it, under it or in front of it. Other furniture in the box does not count. Answer \`false\` when the box shows anything else, and when you are not sure. Report every physical piece exactly once, under the one type that fits it best: never list the same piece twice, and never split one block into a \`cabinet\` and a \`table\`. A low block, plinth, counter or bench that goods lie on or could lie on is a \`table\`; so are stools and side tables. A \`cabinet\` is tall closed storage with doors or drawers. A \`rail\` is only a rod made for clothes on hangers: window bars and mullions, handrails, curtain rods, lighting tracks and door handles are not rails, and a rod with nothing hanging on it that is not clearly a clothes rail is left out. Leave out anything you are not sure is shop furniture. Ignore lamps, mirrors, plants, signs and the architecture. If there is no furniture, report an empty list.`;

export const DETECT_USER_TEXT = "List the shop furniture in this photo.";

/**
 * What the tool call must carry. The numbers are plain numbers on purpose: an
 * entry that is out of range is dropped or cut afterwards, it does not make the
 * whole answer invalid. `y` and `height` are optional for the same reason: an
 * answer without a box still lists the furniture, the page then marks the
 * entry's whole span. A value that is not a number (`null`, a string) counts as
 * no box instead of failing the answer, which would cost a second model call. `empty` is the
 * same: a value that is not a boolean counts as absent.
 */
export const ReportedFixturesSchema = z.object({
  fixtures: z.array(
    z.object({
      type: FixtureTypeSchema,
      x: z.number().describe("Left edge, as a fraction of the image width."),
      width: z.number().describe("Width, as a fraction of the image width."),
      y: z
        .number()
        .optional()
        .catch(undefined)
        .describe("Top edge, as a fraction of the image height."),
      height: z
        .number()
        .optional()
        .catch(undefined)
        .describe("Height, as a fraction of the image height."),
      empty: z
        .boolean()
        .optional()
        .catch(undefined)
        .describe(
          "True only when the box shows no merchandise and no decoration.",
        ),
    }),
  ),
});

export type ReportedFixtures = z.infer<typeof ReportedFixturesSchema>;

export const DETECT_TOOL: ToolDefinition = {
  name: DETECT_TOOL_NAME,
  description: "Report the shop furniture seen in the photo, left to right.",
  inputSchema: z.toJSONSchema(ReportedFixturesSchema),
};
