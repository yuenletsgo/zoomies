// Decides which frames end up in the file and for how long. Times are in milliseconds.

// Browsers play frames of 10ms or less at about 100ms, so every frame stays at 20ms or more. GIF counts in steps of 10ms.
const IMAGE = { step: 10, min: 20, video: 40 };
const MOVIE = { step: 1000 / 60, min: 1000 / 60, video: 1000 / 30 };
export const FORMATS = { gif: IMAGE, webp: { ...IMAGE, step: 1 }, mp4: MOVIE, mov: MOVIE };

/**
 * source: { frames: [{ ms }] } for an image, { duration } for a video.
 * Returns [{ frame, at, ms }]. `frame` is a position in `frames`, or a time in the video.
 */
export function plan(source, { speed, loop, format }) {
  const rule = FORMATS[format];
  let list;
  if (source.frames) list = source.frames.map((f, i) => ({ frame: i, ms: f.ms / speed }));
  else {
    // ponytail: takes every video for 30 frames a second, browsers don't say the real number. 60fps video loses every other frame.
    const ms = Math.max(rule.video, 1000 / 30 / speed);
    const count = Math.max(1, Math.round(source.duration / speed / ms));
    list = Array.from({ length: count }, (_, i) => ({ frame: Math.min((i + 0.5) * ms * speed, source.duration - 1), ms }));
  }
  // The first and last frame aren't repeated, so the turns don't stutter.
  if (loop === "bounce") list = [...list, ...list.slice(1, -1).reverse()];
  return thin(list, rule);
}

/** Skips frames that would be shown for less than `min`. Rounds the running time, not each frame, so the total stays right. */
function thin(list, { step, min }) {
  const snap = (t) => Math.round(t / step) * step;
  const out = [];
  let time = 0;
  for (const { frame, ms } of list) {
    const at = snap(time);
    if (!out.length || at - out.at(-1).at > min - 0.001) out.push({ frame, at });
    time += ms;
  }
  const end = Math.max(snap(time), out.at(-1).at + min);
  return out.map((f, i) => ({ ...f, ms: (out[i + 1]?.at ?? end) - f.at }));
}

/**
 * The frames for Hover mode: all equally long, because CSS steps() can't hold one frame longer than another.
 * They go in one picture, side by side along the short side (`across`) or below each other.
 * `both` adds the way back too, for going back and forth. `duration` is one round through the picture.
 * WebP stops at 16383 pixels per side, and iPhones can't draw more than 16 million pixels at once.
 */
export function strip(source, width, height, both) {
  const shortest = source.frames ? Math.min(...source.frames.map((f) => f.ms)) : 40;
  const wanted = Math.max(2, Math.round(source.duration / shortest));
  const room = Math.min(Math.floor(16383 / Math.min(width, height)), Math.floor(16e6 / (width * height)));
  const count = Math.max(2, Math.min(wanted, both ? Math.floor(room / 2) + 1 : room));
  let at = 0, end = source.frames?.[0].ms;
  const frames = Array.from({ length: count }, (_, i) => {
    const time = ((i + 0.5) * source.duration) / count;
    if (!source.frames) return time;
    while (time > end && at < source.frames.length - 1) end += source.frames[++at].ms;
    return at;
  });
  if (both) frames.push(...frames.slice(1, -1).reverse());
  return { frames, across: width < height, duration: (source.duration * frames.length) / count, choppy: count < wanted && source.duration / count > 125 };
}

export const length = (frames) => frames.at(-1).at + frames.at(-1).ms;
