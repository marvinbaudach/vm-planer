import type { Foreground } from "@vm-planner/wall";

/** The foreground a client that sends none is taken to show: today's prompt, word for word. */
export const FULL_FOREGROUND: Foreground = { mannequin: true, table: true };

/**
 * The prompt of the promo video (accepted on 5 Dec 2026
 * with clip 7): the camera glides slowly forward and then drifts in a gentle arc to the right,
 * ending on a closer three-quarter view. The text is fixed except for the foreground: it names
 * only the mannequin and the table the arrangement actually has, so the model neither invents
 * them nor moves towards nothing. With a table and no mannequin it is the accepted text,
 * character for character; with neither, the camera moves towards and along the wall itself.
 */
export function videoPrompt(foreground: Foreground): string {
  // The table leads when both are there: it stands in front of the mannequin.
  const lead = foreground.table
    ? "the table"
    : foreground.mannequin
      ? "the mannequin"
      : undefined;
  const behind =
    foreground.table && foreground.mannequin
      ? "the mannequin and the stocked wall"
      : "the stocked wall";
  const move =
    lead === undefined
      ? "towards the stocked wall, then drifts in a gentle arc to the right along the wall, revealing the depth of the rails and shelves."
      : `towards ${lead}, then drifts in a gentle arc to the right past ${lead}, with clear parallax between ${lead} in the foreground and ${behind} behind.`;
  const kept = [
    "every garment",
    foreground.mannequin ? "the mannequin" : undefined,
    "the rails",
    "shelves",
    foreground.table ? "table" : undefined,
  ].filter((name) => name !== undefined);
  return (
    "One continuous cinematic take inside this luxury boutique, starting exactly on the image. " +
    `A smooth gimbal camera glides slowly forward at chest height ${move} ` +
    "The camera ends on a closer three-quarter view of the wall. " +
    "Premium fashion commercial look, steady and elegant motion. " +
    "Only the camera moves; the scene itself is completely still. " +
    `Keep ${kept.join(", ")}, walls, floor and lights exactly as in the image. ` +
    "Lettering on the wall stays exactly as it is. " +
    "No people, no new objects, no new text, no cuts."
  );
}
