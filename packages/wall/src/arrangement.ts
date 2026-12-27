import { z } from "zod";
import { MAX_STACK } from "./fixture-kinds.ts";
import {
  DisplaySchema,
  FinishSchema,
  FixtureTypeSchema,
  OriginSchema,
} from "./vocab.ts";

/** The most fixtures, pieces per fixture and characters of a product name the render spec carries. */
export const MAX_ARRANGED_FIXTURES = 24;
export const MAX_PIECES_PER_FIXTURE = 9;
export const MAX_PIECE_NAME_CHARS = 100;

/** One occupied slot: the product by name, how it is shown and, on a mannequin, which part of the body it wears. */
export const ArrangedPieceSchema = z.object({
  product: z.string().min(1).max(MAX_PIECE_NAME_CHARS),
  display: DisplaySchema,
  quantity: z.number().int().min(1).max(MAX_STACK),
  position: z.enum(["top", "bottom", "head"]).optional(),
});
export type ArrangedPiece = z.infer<typeof ArrangedPieceSchema>;

/**
 * A fixture of the area, with its occupied slots in slot order and its finish, if any. One without
 * pieces is furniture that stays empty.
 */
export const ArrangedFixtureSchema = z.object({
  type: FixtureTypeSchema,
  origin: OriginSchema,
  finish: FinishSchema.optional(),
  pieces: z.array(ArrangedPieceSchema).max(MAX_PIECES_PER_FIXTURE),
});
export type ArrangedFixture = z.infer<typeof ArrangedFixtureSchema>;

/** The arrangement in words for the render prompt: every fixture of the area, from left to right. */
export const ArrangementSchema = z
  .array(ArrangedFixtureSchema)
  .max(MAX_ARRANGED_FIXTURES);
export type Arrangement = z.infer<typeof ArrangementSchema>;
