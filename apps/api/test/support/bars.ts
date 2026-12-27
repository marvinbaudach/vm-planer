import sharp from "sharp";

const RGB = 3;
const WALL = 235;

type Bar = { at: number; size: number; grey: number };

/** Pseudo-random bars, so that every stretch along an edge holds distinct structure. */
function makeBars(length: number): readonly Bar[] {
  let seed = 11;
  const next = (below: number): number => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return seed % below;
  };
  const bars: Bar[] = [];
  for (let at = 0; at < length; at += 14 + next(30)) {
    bars.push({ at, size: 3 + next(9), grey: next(150) });
  }
  return bars;
}

/**
 * Dark bars on a light wall, running across the image (`vertical` false: they
 * cross a left or right edge; true: a top or bottom edge). `shiftAt` says how
 * far the bars sit further along at a pixel, to make a distorted copy.
 */
export function barsPng(
  width: number,
  height: number,
  vertical: boolean,
  shiftAt: (x: number, y: number) => number = () => 0,
): Promise<Buffer> {
  const grey = new Uint8Array(vertical ? width : height).fill(WALL);
  for (const bar of makeBars(grey.length)) {
    grey.fill(bar.grey, bar.at, Math.min(grey.length, bar.at + bar.size));
  }
  const data = Buffer.alloc(width * height * RGB);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const along = (vertical ? x : y) - shiftAt(x, y);
      const at = (y * width + x) * RGB;
      data.fill(grey[along] ?? WALL, at, at + RGB);
    }
  }
  return sharp(data, { raw: { width, height, channels: RGB } })
    .png()
    .toBuffer();
}
