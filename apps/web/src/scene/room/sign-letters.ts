/**
 * The letters of the wall sign, drawn as outlines of a plain geometric sans
 * with an even stroke, so no typeface is needed. Pure data: the capital height
 * is the unit, x runs right and y up from the letter's bottom-left corner.
 *
 * Every letter is ONE outline with its holes (no overlapping stroke pieces,
 * which would put coplanar faces on top of each other once extruded).
 */

export type Point = readonly [x: number, y: number];

export type LetterOutline = {
  char: string;
  /** Advance of the glyph's own box, without spacing. */
  width: number;
  outer: readonly Point[];
  holes: readonly (readonly Point[])[];
};

/** The brand on the sign. The spelling is fixed on purpose. */
export const SIGN_TEXT = "TALVERN";

/** Stroke thickness, in capital heights. */
export const STROKE = 0.15;
/** Space between two letters, in capital heights. */
export const LETTER_GAP = 0.16;
const ARC_SEGMENTS = 18;
const FULL_TURN = Math.PI * 2;

const letter = (
  char: string,
  width: number,
  outer: readonly Point[],
  holes: readonly (readonly Point[])[] = [],
): LetterOutline => ({ char, width, outer, holes });

/** Horizontal width of a diagonal stroke whose edges rise `slope` across per unit of height. */
function diagonalWidth(slope: number): number {
  return STROKE * Math.sqrt(1 + slope * slope);
}

function buildT(): LetterOutline {
  const w = 0.72;
  const half = STROKE / 2;
  const c = w / 2;
  return letter("T", w, [
    [0, 1],
    [w, 1],
    [w, 1 - STROKE],
    [c + half, 1 - STROKE],
    [c + half, 0],
    [c - half, 0],
    [c - half, 1 - STROKE],
    [0, 1 - STROKE],
  ]);
}

function buildA(): LetterOutline {
  const w = 0.84;
  const apexHalf = 0.075;
  const slope = w / 2 - apexHalf;
  const foot = diagonalWidth(slope);
  /** x of the inner edge of the left leg at height y. */
  const inner = (y: number): number => foot + slope * y;
  const barBottom = 0.27;
  const barTop = barBottom + STROKE * 0.9;
  const counterTop = (w / 2 - foot) / slope;
  return letter(
    "A",
    w,
    [
      [0, 0],
      [foot, 0],
      [inner(barBottom), barBottom],
      [w - inner(barBottom), barBottom],
      [w - foot, 0],
      [w, 0],
      [w / 2 + apexHalf, 1],
      [w / 2 - apexHalf, 1],
    ],
    [
      [
        [inner(barTop), barTop],
        [w - inner(barTop), barTop],
        [w / 2, counterTop],
      ],
    ],
  );
}

function buildL(): LetterOutline {
  const w = 0.54;
  return letter("L", w, [
    [0, 0],
    [w, 0],
    [w, STROKE],
    [STROKE, STROKE],
    [STROKE, 1],
    [0, 1],
  ]);
}

function buildV(): LetterOutline {
  const w = 0.8;
  const tipHalf = 0.07;
  const slope = w / 2 - tipHalf;
  const arm = diagonalWidth(slope);
  const innerTipY = 1 - (w / 2 - arm) / slope;
  return letter("V", w, [
    [0, 1],
    [arm, 1],
    [w / 2, innerTipY],
    [w - arm, 1],
    [w, 1],
    [w / 2 + tipHalf, 0],
    [w / 2 - tipHalf, 0],
  ]);
}

function buildE(): LetterOutline {
  const w = 0.58;
  const middleLength = w * 0.88;
  const middle = STROKE / 2;
  return letter("E", w, [
    [0, 0],
    [w, 0],
    [w, STROKE],
    [STROKE, STROKE],
    [STROKE, 0.5 - middle],
    [middleLength, 0.5 - middle],
    [middleLength, 0.5 + middle],
    [STROKE, 0.5 + middle],
    [STROKE, 1 - STROKE],
    [w, 1 - STROKE],
    [w, 1],
    [0, 1],
  ]);
}

/** Points on a circle from `fromRad` to `toRad` (counter-clockwise when the second is larger), ends included. */
function arc(
  centerX: number,
  centerY: number,
  radius: number,
  fromRad: number,
  toRad: number,
): Point[] {
  return Array.from({ length: ARC_SEGMENTS + 1 }, (_, i): Point => {
    const t = fromRad + ((toRad - fromRad) * i) / ARC_SEGMENTS;
    return [centerX + radius * Math.cos(t), centerY + radius * Math.sin(t)];
  });
}

function buildR(): LetterOutline {
  const w = 0.64;
  const bowlBottom = 0.4;
  const radius = (1 - bowlBottom) / 2;
  const centerX = w - radius;
  const centerY = bowlBottom + radius;
  // The leg's right edge leaves the bowl's outer arc at this x.
  const legJoinX = 0.4;
  const legJoinAngle = Math.atan2(
    -Math.sqrt(radius * radius - (legJoinX - centerX) ** 2),
    legJoinX - centerX,
  );
  const outer: Point[] = [
    [0, 0],
    [STROKE, 0],
    [STROKE, bowlBottom],
    [0.22, bowlBottom],
    [0.46, 0],
    [w, 0],
    ...arc(centerX, centerY, radius, legJoinAngle, FULL_TURN / 4),
    [0, 1],
  ];
  const counter: Point[] = [
    [STROKE, bowlBottom + STROKE],
    ...arc(centerX, centerY, radius - STROKE, -FULL_TURN / 4, FULL_TURN / 4),
    [STROKE, 1 - STROKE],
  ];
  return letter("R", w, outer, [counter]);
}

function buildN(): LetterOutline {
  const w = 0.78;
  const rise = 0.72;
  return letter("N", w, [
    [0, 0],
    [STROKE, 0],
    [STROKE, rise],
    [w - STROKE, 0],
    [w, 0],
    [w, 1],
    [w - STROKE, 1],
    [w - STROKE, 1 - rise],
    [STROKE, 1],
    [0, 1],
  ]);
}

const BUILDERS: Readonly<Record<string, () => LetterOutline>> = {
  T: buildT,
  A: buildA,
  L: buildL,
  V: buildV,
  E: buildE,
  R: buildR,
  N: buildN,
};

/** A letter placed on the sign: its outline moved to `x`, in capital heights from the sign's left end. */
export type PlacedLetter = LetterOutline & { x: number };

export type SignLayout = {
  letters: readonly PlacedLetter[];
  /** Total width in capital heights; the height is 1. */
  width: number;
};

/** `SIGN_TEXT` laid out left to right. */
export function signLayout(text: string = SIGN_TEXT): SignLayout {
  let cursor = 0;
  const letters = Array.from(text).map((char): PlacedLetter => {
    const build = BUILDERS[char];
    if (!build) throw new Error(`No outline for the letter "${char}"`);
    const placed = { ...build(), x: cursor };
    cursor += placed.width + LETTER_GAP;
    return placed;
  });
  return { letters, width: cursor - LETTER_GAP };
}
