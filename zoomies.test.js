import { expect, test } from "bun:test";
import { pack, reduce, unpack } from "./public/gif.js";
import { changed } from "./public/pixels.js";
import { length, plan } from "./public/timeline.js";

const gif = (count, ms) => ({ frames: Array.from({ length: count }, () => ({ ms })) });

test("every GIF and WebP frame lasts 20ms or more and the total time is right", () => {
  for (const format of ["gif", "webp"]) for (const speed of [0.5, 1, 1.75, 3, 6, 10]) for (const ms of [20, 30, 40, 70, 100]) {
    const frames = plan(gif(120, ms), { speed, loop: "forever", format });
    for (const f of frames) expect(f.ms).toBeGreaterThanOrEqual(20);
    expect(Math.abs(length(frames) - (120 * ms) / speed)).toBeLessThanOrEqual(20);
  }
});

test("bounce goes back without repeating the first and last frame", () => {
  expect(plan(gif(4, 100), { speed: 1, loop: "bounce", format: "gif" }).map((f) => f.frame)).toEqual([0, 1, 2, 3, 2, 1]);
  expect(plan(gif(2, 100), { speed: 1, loop: "bounce", format: "gif" }).map((f) => f.frame)).toEqual([0, 1]);
});

test("a video is sampled over its whole length", () => {
  const frames = plan({ duration: 8000 }, { speed: 4, loop: "once", format: "mp4" });
  expect(frames).toHaveLength(60);
  expect(length(frames)).toBeCloseTo(2000);
  expect(frames.at(-1).frame).toBeGreaterThan(7800);
  expect(plan({ duration: 10 }, { speed: 10, loop: "forever", format: "gif" })).toHaveLength(1);
});

test("GIF compression gives back the same pixels", () => {
  for (const colors of [2, 5, 256]) for (const size of [1, 2, 300, 5000, 400000]) for (const noise of [true, false]) {
    const min = Math.max(2, Math.ceil(Math.log2(colors)));
    const pixels = Uint8Array.from({ length: size }, (_, i) => (noise ? Math.random() * colors : (i >> 6) % colors));
    expect(Buffer.compare(unpack([pack(pixels, min)], min, new Uint8Array(size)), pixels)).toBe(0);
  }
});

test("few colors stay exact, many are reduced to the limit", () => {
  const index = new Uint8Array(4096), use = new Uint8Array(4096).fill(1);
  const few = Uint8ClampedArray.from({ length: 4096 * 4 }, (_, i) => (i % 4 === 3 ? 255 : (i >> 2) % 200));
  const exact = reduce(few, use, index, 255, true);
  expect(exact).toHaveLength(200);
  for (let i = 0; i < 4096; i++) expect(exact[index[i]][0]).toBe(few[i * 4]);
  const many = Uint8ClampedArray.from({ length: 4096 * 4 }, () => Math.random() * 256);
  const reduced = reduce(many, use, index, 255, true);
  expect(reduced).toHaveLength(255);
  expect(Math.max(...index)).toBeLessThan(255);
});

test("only the part that changed is stored", () => {
  const before = new Uint8ClampedArray(10 * 8 * 4), after = before.slice();
  expect(changed(before, after, 10, 8, 0)).toBeNull();
  after[(3 * 10 + 4) * 4] = 9;
  after[(5 * 10 + 7) * 4] = 9;
  expect(changed(before, after, 10, 8, 0).box).toEqual({ x: 4, y: 3, w: 4, h: 3 });
  expect(changed(before, after, 10, 8, 0)).toBeNull();
});
