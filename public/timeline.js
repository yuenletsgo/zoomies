const IMAGE = { step: 10, min: 20, video: 40 };
const MOVIE = { step: 1000 / 60, min: 1000 / 60, video: 1000 / 30 };
export const FORMATS = { gif: IMAGE, webp: { ...IMAGE, step: 1 }, mp4: MOVIE, mov: MOVIE };

export function plan(source, { speed, loop, format }) {
  const rule = FORMATS[format];
  let list;
  if (source.frames) list = source.frames.map((f, i) => ({ frame: i, ms: f.ms / speed }));
  else {
    const ms = Math.max(rule.video, 1000 / 30 / speed);
    const count = Math.max(1, Math.round(source.duration / speed / ms));
    list = Array.from({ length: count }, (_, i) => ({ frame: Math.min((i + 0.5) * ms * speed, source.duration - 1), ms }));
  }
  if (loop === "bounce") list = [...list, ...list.slice(1, -1).reverse()];
  return thin(list, rule);
}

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
