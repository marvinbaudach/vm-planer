/** A mask from rows of text: `#` is object, anything else is background. */
export function maskOf(rows: readonly string[]): {
  mask: Uint8Array;
  width: number;
  height: number;
} {
  const width = rows[0]?.length ?? 0;
  const mask = new Uint8Array(width * rows.length);
  rows.forEach((row, y) => {
    if (row.length !== width) throw new Error("Rows differ in length");
    for (let x = 0; x < width; x += 1) {
      mask[y * width + x] = row[x] === "#" ? 1 : 0;
    }
  });
  return { mask, width, height: rows.length };
}
