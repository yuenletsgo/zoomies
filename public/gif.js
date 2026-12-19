// Reads and writes GIF files.
import { changed } from "./pixels.js";

/** Returns { width, height, frames: [{ ms, x, y, w, h, dispose, blend, image() }] }. image() gives that frame's own picture. */
export function readGif(b) {
  const u16 = (i) => b[i] | (b[i + 1] << 8);
  const table = (at, flags) => b.subarray(at, at + 3 * (2 << (flags & 7)));
  const width = u16(6), height = u16(8), frames = [];
  let p = 13, shared, next = {};
  if (b[10] & 128) { shared = table(p, b[10]); p += shared.length; }
  const blocks = () => {
    const parts = [];
    while (b[p]) { parts.push(b.subarray(p + 1, p + 1 + b[p])); p += b[p] + 1; }
    p++;
    return parts;
  };
  while (p < b.length && b[p] !== 0x3b) {
    const kind = b[p++];
    if (kind === 0x21) {
      if (b[p++] === 0xf9) {
        const cs = u16(p + 2);
        next = { ms: cs < 2 ? 100 : cs * 10, dispose: ["", "", "clear", "undo"][(b[p + 1] >> 2) & 7], clear: b[p + 1] & 1 ? b[p + 4] : -1 };
      }
      blocks();
    } else if (kind === 0x2c) {
      const x = u16(p), y = u16(p + 2), w = u16(p + 4), h = u16(p + 6), flags = b[p + 8];
      p += 9;
      let colors = shared;
      if (flags & 128) { colors = table(p, flags); p += colors.length; }
      const bits = b[p++], data = blocks(), { ms = 100, dispose = "", clear = -1 } = next;
      next = {};
      if (!colors || !w || !h) continue;
      const image = () => {
        const index = unpack(data, bits, new Uint8Array(w * h)), out = new ImageData(w, h), px = out.data;
        const rows = flags & 64 ? [[0, 8], [4, 8], [2, 4], [1, 2]].flatMap(([from, by]) => Array.from({ length: Math.ceil((h - from) / by) }, (_, i) => from + i * by)) : null;
        for (let i = 0; i < index.length; i++) {
          const c = index[i];
          if (c === clear) continue;
          const at = (rows ? rows[(i / w) | 0] * w + (i % w) : i) * 4;
          px[at] = colors[c * 3]; px[at + 1] = colors[c * 3 + 1]; px[at + 2] = colors[c * 3 + 2]; px[at + 3] = 255;
        }
        return createImageBitmap(out);
      };
      frames.push({ ms, x, y, w, h, dispose, blend: true, image });
    } else break; // damaged: keep what was read so far
  }
  return { width, height, frames };
}

/** LZW, the compression in GIF files. */
export function unpack(parts, min, out) {
  const clear = 1 << min, prefix = new Uint16Array(4096), suffix = new Uint8Array(4096), stack = new Uint8Array(4097);
  for (let i = 0; i < clear; i++) suffix[i] = i;
  let size = min + 1, next = clear + 2, prev = -1, first = 0, bits = 0, buffer = 0, o = 0;
  for (const part of parts) for (const byte of part) {
    buffer |= byte << bits;
    bits += 8;
    while (bits >= size) {
      const code = buffer & ((1 << size) - 1);
      buffer >>>= size;
      bits -= size;
      if (code === clear) { size = min + 1; next = clear + 2; prev = -1; continue; }
      if (code === clear + 1 || code > next || (prev < 0 && code > clear)) return out;
      let at = code, n = 0;
      if (prev >= 0 && code === next) { stack[n++] = first; at = prev; }
      while (at >= clear) { stack[n++] = suffix[at]; at = prefix[at]; }
      stack[n++] = first = suffix[at];
      while (n) out[o++] = stack[--n];
      if (prev >= 0 && next < 4096) {
        prefix[next] = prev;
        suffix[next++] = first;
        if (next === 1 << size && size < 12) size++;
      }
      prev = code;
    }
  }
  return out;
}

const seen = new Int32Array(1 << 20); // every (code, next pixel) pair, marked with the round it was added in
let round = 0;
export function pack(index, min) {
  const clear = 1 << min, out = new Uint8Array(index.length * 2 + 16);
  let size = min + 1, next = clear + 2, bits = 0, buffer = 0, o = 0, code = index[0];
  const put = (value) => {
    buffer |= value << bits;
    for (bits += size; bits >= 8; bits -= 8) { out[o++] = buffer; buffer >>>= 8; }
  };
  const restart = () => {
    if (++round === 1 << 19) { seen.fill(0); round = 1; }
    size = min + 1;
    next = clear + 2;
  };
  put(clear);
  restart();
  for (let i = 1; i < index.length; i++) {
    const key = (code << 8) | index[i], known = seen[key];
    if (known >>> 12 === round) { code = known & 4095; continue; }
    put(code);
    if (next === 4096) { put(clear); restart(); }
    else {
      if (next === 1 << size) size++;
      seen[key] = (round << 12) | next++;
    }
    code = index[i];
  }
  put(code);
  if (next === 1 << size && size < 12) size++;
  put(clear + 1);
  if (bits) out[o++] = buffer;
  return out.subarray(0, o);
}

/** Picks up to `max` colors for the pixels where use[i] is 1, and writes each one's number to index[i]. Returns the colors. */
export function reduce(rgba, use, index, max, exact) {
  if (exact) {
    const known = new Map();
    let i = 0, last = -1, number = 0;
    for (; i < use.length; i++) {
      if (!use[i]) continue;
      const color = (rgba[i * 4] << 16) | (rgba[i * 4 + 1] << 8) | rgba[i * 4 + 2];
      if (color !== last) {
        last = color;
        number = known.get(color);
        if (number === undefined) {
          if (known.size === max) break;
          known.set(color, (number = known.size));
        }
      }
      index[i] = number;
    }
    if (i === use.length) return [...known.keys()].map((c) => [c >> 16, (c >> 8) & 255, c & 255]);
  }
  // Too many colors. Group them by their first 5 bits, then keep splitting the most varied group where it varies most.
  const count = new Uint32Array(32768), sum = [0, 1, 2].map(() => new Float64Array(32768)), bins = [];
  const bin = (i) => ((rgba[i * 4] >> 3) << 10) | ((rgba[i * 4 + 1] >> 3) << 5) | (rgba[i * 4 + 2] >> 3);
  for (let i = 0; i < use.length; i++) {
    if (!use[i]) continue;
    const k = bin(i);
    if (!count[k]++) bins.push(k);
    for (let c = 0; c < 3; c++) sum[c][k] += rgba[i * 4 + c];
  }
  const measure = (list) => {
    let total = 0, best = { spread: 0 };
    for (const k of list) total += count[k];
    const mean = sum.map((s) => list.reduce((a, k) => a + s[k], 0) / total);
    for (let c = 0; c < 3; c++) {
      let spread = 0;
      for (const k of list) spread += count[k] * (sum[c][k] / count[k] - mean[c]) ** 2;
      if (spread > best.spread) best = { spread, axis: c };
    }
    return { list, mean, ...best };
  };
  const groups = [measure(bins)];
  while (groups.length < max) {
    const at = groups.reduce((a, g, i) => (g.spread > groups[a].spread ? i : a), 0), { list, mean, axis, spread } = groups[at];
    if (spread < 1e-6) break;
    const low = [], high = [];
    for (const k of list) (sum[axis][k] / count[k] < mean[axis] ? low : high).push(k);
    if (!low.length || !high.length) { groups[at].spread = 0; continue; }
    groups.splice(at, 1, measure(low), measure(high));
  }
  const colors = groups.map((g) => g.mean.map(Math.round)), nearest = new Uint8Array(32768);
  for (const k of bins) {
    const [r, g, b] = sum.map((s) => s[k] / count[k]);
    let least = Infinity;
    for (let i = 0; i < colors.length; i++) {
      const c = colors[i], far = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
      if (far < least) { least = far; nearest[k] = i; }
    }
  }
  for (let i = 0; i < use.length; i++) if (use[i]) index[i] = nearest[bin(i)];
  return colors;
}

/** exact: the pixels come from a GIF, so equal means equal. Videos and WebP have noise. alpha: some pixels are see-through. quality: 0 to 1, lower uses fewer colors and skips small changes. */
export function gifWriter({ width, height, forever, alpha, exact, quality }) {
  const u16 = (n) => [n & 255, n >> 8], frames = [];
  const most = Math.max(8, Math.round(255 * quality ** 1.5)), slack = (exact ? 0 : 5) + Math.round((1 - quality) * 24);
  let before = null;
  return {
    add(ctx, ms) {
      const { data } = ctx.getImageData(0, 0, width, height);
      let box = { x: 0, y: 0, w: width, h: height }, same = null;
      if (alpha) {
        // See-through GIFs are written as whole frames: a GIF can't make a pixel see-through again any other way.
      } else {
        const found = changed(before, data, width, height, slack);
        if (!found) return void (frames.at(-1).ms += ms);
        ({ box, same } = found);
        before ??= data; // `changed` keeps this one up to date
      }
      const { x, y, w, h } = box, crop = new Uint8ClampedArray(w * h * 4), use = new Uint8Array(w * h), index = new Uint8Array(w * h);
      for (let row = 0; row < h; row++) {
        const from = (y + row) * width + x;
        crop.set(data.subarray(from * 4, (from + w) * 4), row * w * 4);
        for (let i = 0; i < w; i++) use[row * w + i] = same ? !same[from + i] : data[(from + i) * 4 + 3] > 127;
      }
      const colors = reduce(crop, use, index, most, exact), clear = colors.length;
      for (let i = 0; i < use.length; i++) if (!use[i]) index[i] = clear;
      const bits = Math.max(1, Math.ceil(Math.log2(clear + 1)));
      const table = new Uint8Array(3 << bits);
      table.set(colors.flat());
      const packed = pack(index, Math.max(2, bits)), blocks = [];
      for (let i = 0; i < packed.length; i += 255) { const part = packed.subarray(i, i + 255); blocks.push(Uint8Array.of(part.length), part); }
      frames.push({ ms, clear, rest: [Uint8Array.of(0x2c, ...u16(x), ...u16(y), ...u16(w), ...u16(h), 128 | (bits - 1)), table, Uint8Array.of(Math.max(2, bits)), ...blocks, Uint8Array.of(0)] });
    },
    finish() {
      const text = (s) => [...s].map((c) => c.charCodeAt(0));
      const loop = forever ? [0x21, 0xff, 11, ...text("NETSCAPE2.0"), 3, 1, 0, 0, 0] : [];
      const head = Uint8Array.of(...text("GIF89a"), ...u16(width), ...u16(height), 0, 0, 0, ...loop);
      const body = frames.flatMap((f) => [Uint8Array.of(0x21, 0xf9, 4, (alpha ? 8 : 4) | 1, ...u16(Math.round(f.ms / 10)), f.clear, 0), ...f.rest]);
      return new Blob([head, ...body, Uint8Array.of(0x3b)], { type: "image/gif" });
    },
  };
}
