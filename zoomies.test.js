import { expect, test } from "bun:test";
import { pack, reduce, unpack } from "./public/gif.js";
import { unlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { guide, snippet } from "./public/hover.js";
import { zip } from "./public/zip.js";
import { changed } from "./public/pixels.js";
import { length, plan, strip } from "./public/timeline.js";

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

test("the hover picture keeps every frame if it can, and stays within the size limits", () => {
  const cat = { ...gif(22, 80), duration: 1760 };
  expect(strip(cat, 180, 220)).toEqual({ frames: Array.from({ length: 22 }, (_, i) => i), across: true, duration: 1760, choppy: false });
  expect(strip({ ...gif(4, 100), duration: 400 }, 10, 10, true)).toMatchObject({ frames: [0, 1, 2, 3, 2, 1], duration: 600 });
  const uneven = { frames: [{ ms: 300 }, { ms: 100 }], duration: 400 };
  expect(strip(uneven, 10, 10).frames).toEqual([0, 0, 0, 1]);
  for (const [w, h] of [[320, 180], [100, 100], [1080, 1920], [4000, 3000]]) {
    for (const both of [false, true]) {
      const { frames, across } = strip({ duration: 60_000 }, w, h, both);
      expect(across ? w * frames.length : h * frames.length).toBeLessThanOrEqual(16383);
      expect(frames.length).toBeGreaterThanOrEqual(2);
      expect(Math.max(...frames)).toBeLessThan(60_000);
    }
  }
  expect(strip({ duration: 60_000 }, 320, 180).choppy).toBe(true);
});

test("the hover code can't be broken by a file name", () => {
  const options = { url: "x.webp", width: 10, height: 20, count: 4, across: true, duration: 1000, style: "zoom", rest: 2, rush: 5 };
  expect(snippet({ ...options, name: 'a"><script>b.gif' })).not.toContain("<script");
});

test("on hover, the two animations add up to the right speed", () => {
  const options = { name: "cat.gif", url: "x.webp", width: 10, height: 20, count: 4, across: true, duration: 1000, style: "zoom" };
  const round = (rest, rush, reset) => {
    const code = snippet({ ...options, rest, rush, reset });
    const sum = (list) => list.reduce((a, [, s]) => a + 1 / Number(s), 0);
    const runs = [...code.matchAll(/ ([\d.]+)s steps\(4, jump-none\) infinite(?: -[\d.]+s)?( paused)?/g)], hover = code.match(/:focus-visible\).*animation-play-state: (.*);/)[1].split(", ");
    return [sum(runs.filter((r) => !r[2])), sum(runs.filter((_, i) => hover[i % hover.length] === "running"))];
  };
  for (const [rest, rush] of [[1, 2], [2, 4.5], [2, 1], [4, 0.25], [2, 2]]) for (const reset of [true, false]) {
    const [normal, hovered] = round(rest, rush, reset);
    expect(normal).toBeCloseTo(rest, 1);
    expect(hovered).toBeCloseTo(rush, 1);
  }
});

test("wake up starts on the cover frame", () => {
  const options = { name: "cat.gif", url: "x.webp", width: 10, height: 20, count: 4, across: true, duration: 1000, style: "wake", rest: 1, rush: 2 };
  expect(snippet(options)).toContain("0.5s steps(4, jump-none) infinite paused");
  expect(snippet({ ...options, cover: 2 })).toContain("0.5s steps(4, jump-none) infinite -0.313s paused");
});

test("freeze stops on the cover frame", () => {
  const options = { name: "cat.gif", url: "x.webp", width: 10, height: 20, count: 5, across: true, duration: 1000, style: "freeze", rest: 1, rush: 2, reset: true };
  const code = snippet({ ...options, cover: 3 });
  expect(code).toContain(":focus-visible) { animation: none; background-position: 75% 0; }");
  expect(code).not.toContain("::before");
  expect(snippet({ ...options, across: false, cover: 0 })).toContain("background-position: 0 0%; }");
});

test("the zip opens, with the files unchanged", async () => {
  const picture = new Uint8Array([1, 2, 3, 250]), path = `${tmpdir()}/zoomies-test.zip`;
  await Bun.write(path, zip([{ name: "zoomies.webp", data: picture }, { name: "zoomies-how-to-use.html", data: new TextEncoder().encode("<p>é</p>") }]));
  const check = Bun.spawnSync(["unzip", "-t", path]);
  expect(check.stdout.toString()).toContain("No errors");
  expect([...Bun.spawnSync(["unzip", "-p", path, "zoomies.webp"]).stdout]).toEqual([...picture]);
  expect(Bun.spawnSync(["unzip", "-p", path, "zoomies-how-to-use.html"]).stdout.toString()).toBe("<p>é</p>");
  unlinkSync(path);
});

test("the instructions page shows the effect once and the code once", () => {
  const code = snippet({ name: "cat.gif", url: "zoomies.webp", width: 10, height: 20, count: 4, across: true, duration: 1000, style: "zoom", rest: 1, rush: 3 });
  const page = guide(code, "zoomies.webp");
  expect(page.split('<div class="zoomies"').length).toBe(2);
  expect(page).toContain('&lt;div class="zoomies"');
  expect(page).toContain("<mark>zoomies.webp</mark>");
  expect(page).toContain("https://zoomies.yuendev-s.workers.dev/?ref=zip-howto");
  expect(page).not.toContain("Using it twice");
});
