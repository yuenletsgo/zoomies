/**
 * Finds what changed since the last frame, so the file only has to store that part.
 * Returns null if nothing did, or { box, same } where same[i] is 1 for pixels that can stay.
 * `before` is updated with the pixels that changed. Differences up to `slack` per channel count as the same.
 */
export function changed(before, data, width, height, slack) {
  const same = new Uint8Array(width * height);
  if (!before) return { box: { x: 0, y: 0, w: width, h: height }, same };
  let left = width, right = -1, top = -1, bottom = -1;
  for (let y = 0, i = 0; y < height; y++) for (let x = 0; x < width; x++, i++) {
    const p = i * 4;
    if (Math.abs(data[p] - before[p]) <= slack && Math.abs(data[p + 1] - before[p + 1]) <= slack && Math.abs(data[p + 2] - before[p + 2]) <= slack && data[p + 3] === before[p + 3]) { same[i] = 1; continue; }
    before[p] = data[p]; before[p + 1] = data[p + 1]; before[p + 2] = data[p + 2]; before[p + 3] = data[p + 3];
    if (top < 0) top = y;
    bottom = y;
    if (x < left) left = x;
    if (x > right) right = x;
  }
  return top < 0 ? null : { box: { x: left, y: top, w: right - left + 1, h: bottom - top + 1 }, same };
}
