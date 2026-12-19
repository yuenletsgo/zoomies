// Reads and writes animated WebP files. The browser handles the pictures, this handles the file around them.
import { finished, room } from "./movie.js";
import { changed } from "./pixels.js";

const name = (b, at) => String.fromCharCode(...b.subarray(at, at + 4));
const u24 = (b, at) => b[at] | (b[at + 1] << 8) | (b[at + 2] << 16);
const put24 = (n) => [n & 255, (n >> 8) & 255, (n >> 16) & 255];

function chunk(type, ...parts) {
  const size = parts.reduce((n, p) => n + p.length, 0), out = new Uint8Array(8 + size + (size & 1));
  out.set([...type].map((c) => c.charCodeAt(0)));
  new DataView(out.buffer).setUint32(4, size, true);
  let at = 8;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}
const file = (...chunks) => chunk("RIFF", new TextEncoder().encode("WEBP"), ...chunks);
const header = (flags, w, h) => chunk("VP8X", [flags, 0, 0, 0, ...put24(w - 1), ...put24(h - 1)]);

function* chunks(b, at, end) {
  const view = new DataView(b.buffer, b.byteOffset);
  while (at + 8 <= end) {
    const size = view.getUint32(at + 4, true);
    yield { type: name(b, at), body: b.subarray(at + 8, at + 8 + size), whole: b.subarray(at, at + 8 + size + (size & 1)) };
    at += 8 + size + (size & 1);
  }
}

/** Same result as readGif. */
export function readWebp(b) {
  const frames = [];
  let width = 0, height = 0;
  for (const { type, body: f } of chunks(b, 12, b.length)) {
    if (type === "VP8X") { width = u24(f, 4) + 1; height = u24(f, 7) + 1; }
    if (type !== "ANMF" || f.length < 24) continue;
    const w = u24(f, 6) + 1, h = u24(f, 9) + 1, ms = u24(f, 12);
    const parts = [...chunks(f, 16, f.length)];
    const alpha = parts.some((c) => c.type === "ALPH");
    const picture = parts.filter((c) => /^(ALPH|VP8 |VP8L)$/.test(c.type)).map((c) => c.whole);
    const image = () => createImageBitmap(new Blob([file(...(alpha ? [header(16, w, h)] : []), ...picture)], { type: "image/webp" }));
    frames.push({ ms: ms <= 10 ? 100 : ms, x: u24(f, 0) * 2, y: u24(f, 3) * 2, w, h, dispose: f[15] & 1 ? "clear" : "", blend: !(f[15] & 2), image });
  }
  return { width, height, frames };
}

const toBlob = (canvas, quality = 1) => new Promise((done) => canvas.toBlob(done, "image/webp", 0.8 * quality));
let native; // Safari can't turn a canvas into WebP (it gives a PNG instead)
const canWrite = () => (native ??= toBlob(Object.assign(document.createElement("canvas"), { width: 1, height: 1 })).then((b) => b?.type === "image/webp"));

export async function webpWriter({ width, height, forever, alpha, exact, quality, failed }) {
  const frames = [], canvas = document.createElement("canvas"), part = canvas.getContext("2d");
  const vp8 = (await canWrite()) ? null : vp8Encoder(width, height, frames, quality, failed);
  let before = null;
  return {
    async add(ctx, ms) {
      const { data } = ctx.getImageData(0, 0, width, height);
      const found = changed(before, data, width, height, (exact ? 0 : 5) + Math.round((1 - quality) * 12));
      if (!found) return void (frames.at(-1).ms += ms);
      before ??= data;
      let { x, y, w, h } = found.box;
      if (vp8) {
        frames.push({ ms, x: 0, y: 0, w: width, h: height, alpha: alpha ? chunk("ALPH", [1], packAlpha(data)) : null });
        return vp8.add(data);
      }
      // A frame can only start at an even position.
      w += x & 1; x -= x & 1; h += y & 1; y -= y & 1;
      canvas.width = w;
      canvas.height = h;
      part.drawImage(ctx.canvas, -x, -y);
      const picture = new Uint8Array(await (await toBlob(canvas, quality)).arrayBuffer());
      frames.push({ ms, x, y, w, h, picture: [...chunks(picture, 12, picture.length)].filter((c) => /^(ALPH|VP8 |VP8L)$/.test(c.type)).map((c) => c.whole) });
    },
    async finish() {
      await vp8?.finish();
      const body = frames.map((f) => chunk("ANMF", [...put24(f.x / 2), ...put24(f.y / 2), ...put24(f.w - 1), ...put24(f.h - 1), ...put24(Math.round(f.ms)), 2], ...(f.alpha ? [f.alpha] : []), ...f.picture));
      return new Blob([file(header(alpha ? 18 : 2, width, height), chunk("ANIM", [0, 0, 0, 0, forever ? 0 : 1, 0]), ...body)], { type: "image/webp" });
    },
    stop: () => vp8?.stop(),
  };
}

/** For Safari: a WebP picture is one whole frame of VP8 video, and Safari does have a VP8 encoder. */
function vp8Encoder(w, h, frames, quality, failed) {
  let done = 0, sent = 0;
  const encoder = new VideoEncoder({
    output(c) { const b = new Uint8Array(c.byteLength); c.copyTo(b); frames[done++].picture = [chunk("VP8 ", b)]; },
    error: failed,
  });
  encoder.configure({ codec: "vp8", width: w, height: h, framerate: 25, bitrate: w * h * 25 * quality }); // 1 bit per pixel at full quality
  return {
    async add(data) {
      const frame = new VideoFrame(toYuv(data, w, h), { format: "I420", codedWidth: w, codedHeight: h, timestamp: sent++ * 40000 });
      encoder.encode(frame, { keyFrame: true });
      frame.close();
      await room(encoder);
    },
    finish: () => finished(encoder),
    stop: () => encoder.state !== "closed" && encoder.close(),
  };
}

/** Turns pixels into the format video encoders use, with the colors WebP expects (BT.601). Width and height are even. */
function toYuv(d, w, h) {
  const size = w * h, row = w * 4, out = new Uint8Array(size * 1.5);
  for (let i = 0, p = 0; i < size; i++, p += 4) out[i] = 16.5 + (65.738 * d[p] + 129.057 * d[p + 1] + 25.064 * d[p + 2]) / 256;
  // The two color channels are stored once for every 2 × 2 pixels, hence 1024.
  for (let y = 0, o = size; y < h; y += 2) for (let x = 0, p = y * row; x < w; x += 2, p += 8, o++) {
    const r = d[p] + d[p + 4] + d[p + row] + d[p + row + 4], g = d[p + 1] + d[p + 5] + d[p + row + 1] + d[p + row + 5], b = d[p + 2] + d[p + 6] + d[p + row + 2] + d[p + row + 6];
    out[o] = 128.5 + (-37.945 * r - 74.494 * g + 112.439 * b) / 1024;
    out[o + size / 4] = 128.5 + (112.439 * r - 94.154 * g - 18.285 * b) / 1024;
  }
  return out;
}

/**
 * The see-through part of a picture as a tiny WebP-lossless stream: every pixel is 0 or 255, stored as runs.
 * All codes are fixed. 4 bits: 0, 255 and the four shortest runs. 5 bits: the other twenty run lengths.
 */
export function packAlpha(rgba) {
  const out = [];
  let buffer = 0, bits = 0;
  const put = (value, n) => { buffer |= value << bits; for (bits += n; bits >= 8; bits -= 8) { out.push(buffer & 255); buffer >>>= 8; } };
  const code = (value, n) => { for (let i = n - 1; i >= 0; i--) put((value >> i) & 1, 1); }; // codes go in highest bit first
  put(0, 3); // no transform, no color cache, one set of codes
  put(0, 1); put(4, 4); // 8 code length codes follow, in the order 17 18 0 1 2 3 4 5
  for (const n of [0, 2, 0, 0, 0, 0, 2, 1]) put(n, 3); // "5" is 0, "4" is 10, "18: many zeros" is 11
  put(0, 1);
  code(2, 2); // 0
  code(3, 2); put(138 - 11, 7); code(3, 2); put(116 - 11, 7); // 1 to 254 aren't used
  for (let i = 0; i < 5; i++) code(2, 2); // 255 and runs 0 to 3
  for (let i = 0; i < 20; i++) code(0, 1); // runs 4 to 23
  for (const symbol of [0, 0, 0, 1]) { put(1, 1); put(0, 2); put(symbol, 1); } // red, blue, alpha: always 0. Distance: always the pixel before
  const on = (i) => rgba[i * 4 + 3] > 127, total = rgba.length / 4;
  for (let i = 0; i < total; ) {
    const value = on(i);
    code(value ? 1 : 0, 4);
    let run = 1;
    while (i + run < total && on(i + run) === value) run++;
    for (let left = run - 1; left > 0; ) {
      const n = Math.min(left, 4096), d = n - 1;
      let symbol = d, extra = 0;
      if (d > 3) { const top = 31 - Math.clz32(d); extra = top - 1; symbol = 2 * top + ((d >> extra) & 1); }
      symbol < 4 ? code(symbol + 2, 4) : code(symbol + 8, 5);
      if (extra) put(d & ((1 << extra) - 1), extra);
      left -= n;
    }
    i += run;
  }
  if (bits) out.push(buffer & 255);
  return Uint8Array.from(out);
}
