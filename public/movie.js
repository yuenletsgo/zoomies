// Writes MP4 and MOV files: H.264 video and, if there is any, AAC sound. The browser encodes, this puts the pieces in a file.

const TICKS = 90000; // per second
const u16 = (n) => [(n >> 8) & 255, n & 255];
const u32 = (n) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const text = (s) => [...s].map((c) => c.charCodeAt(0));
const zeros = (n) => new Array(n).fill(0);

function box(type, ...parts) {
  const size = 8 + parts.reduce((n, p) => n + p.length, 0), out = new Uint8Array(size);
  out.set([...u32(size), ...text(type)]);
  let at = 8;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

// Encoders can stall without an error. Nothing should take this long, so give up instead of waiting forever.
const PATIENCE = 20_000;
/** Waits until the encoder has caught up, so frames don't pile up in memory. */
export async function room(encoder) {
  for (const start = Date.now(); encoder.encodeQueueSize > 4; await new Promise((r) => setTimeout(r, 1))) if (Date.now() - start > PATIENCE) throw new Error("the encoder stalled");
}
export const finished = (encoder) => Promise.race([encoder.flush(), new Promise((_, fail) => setTimeout(fail, PATIENCE, new Error("the encoder stalled")))]);

/** Video sizes have to be even. */
export async function movieWriter({ width, height, mov, sound, quality, failed }) {
  const video = { samples: [], width, height }, pixels = width * height;
  // Baseline (42e0) is the simplest kind of H.264. The better ones hang in the iPhone simulator, and may put frames out of order.
  const config = { codec: pixels > 2_200_000 ? "avc1.42e033" : "avc1.42e02a", width, height, framerate: 30, bitrate: Math.round(Math.max(500_000, pixels * 4) * quality), avc: { format: "avc" } };
  if (!(await globalThis.VideoEncoder?.isConfigSupported(config).catch(() => null))?.supported) throw new Error("no H.264 encoder for this size");
  const encoder = new VideoEncoder({
    output(c, info) {
      if (info?.decoderConfig?.description) video.setup = bytes(info.decoderConfig.description);
      video.samples.push({ data: copy(c), key: c.type === "key" });
    },
    error: failed,
  });
  encoder.configure(config);
  const times = [];
  let at = 0, lastKey = -Infinity;
  return {
    async add(ctx, ms) {
      const frame = new VideoFrame(ctx.canvas, { timestamp: Math.round(at * 1000) }), keyFrame = at - lastKey >= 2000;
      if (keyFrame) lastKey = at;
      encoder.encode(frame, { keyFrame });
      frame.close();
      times.push(Math.round(at * 90));
      at += ms;
      await room(encoder);
    },
    async finish() {
      await finished(encoder);
      times.push(Math.round(at * 90));
      video.samples.forEach((s, i) => { s.length = times[i + 1] - times[i]; });
      const audio = sound && (await encodeSound(sound, failed));
      return new Blob(build(video, audio, mov), { type: mov ? "video/quicktime" : "video/mp4" });
    },
    stop: () => encoder.state !== "closed" && encoder.close(),
  };
}

const bytes = (b) => (ArrayBuffer.isView(b) ? new Uint8Array(b.buffer, b.byteOffset, b.byteLength) : new Uint8Array(b));
const copy = (c) => { const b = new Uint8Array(c.byteLength); c.copyTo(b); return b; };

const AAC = { codec: "mp4a.40.2", sampleRate: 48000, numberOfChannels: 2, bitrate: 128000 };
export const canEncodeSound = async () => !!(await globalThis.AudioEncoder?.isConfigSupported(AAC).catch(() => null))?.supported;

/** sound: two Float32Arrays, left and right, at 48kHz. */
async function encodeSound([left, right], failed) {
  const samples = [], encoder = new AudioEncoder({ output: (c) => samples.push({ data: copy(c), length: 1024, key: true }), error: failed });
  encoder.configure(AAC);
  for (let i = 0; i < left.length; i += 4800) {
    const part = [left.subarray(i, i + 4800), right.subarray(i, i + 4800)], n = part[0].length, data = new Float32Array(n * 2);
    data.set(part[0]);
    data.set(part[1], n);
    const chunk = new AudioData({ format: "f32-planar", sampleRate: 48000, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / 48000) * 1e6), data });
    encoder.encode(chunk);
    chunk.close();
  }
  await finished(encoder);
  encoder.close();
  return { samples };
}

function build(video, audio, mov) {
  const tracks = [video, ...(audio ? [audio] : [])];
  const ftyp = mov ? box("ftyp", text("qt  "), u32(512), text("qt  ")) : box("ftyp", text("isom"), u32(512), text("isomiso2avc1mp41"));
  const size = tracks.reduce((n, t) => n + t.samples.reduce((m, s) => m + s.data.length, 0), 0);
  // The index comes first so the file can start playing before it's all there. Its size doesn't depend on the positions in it.
  // ponytail: all sound comes after all video, interleave them if these files get streamed over slow connections.
  const start = ftyp.length + index(tracks, 0, mov).length + 8;
  return [ftyp, index(tracks, start, mov), Uint8Array.of(...u32(size + 8), ...text("mdat")), ...tracks.flatMap((t) => t.samples.map((s) => s.data))];
}

const MATRIX = [1 << 16, 0, 0, 0, 1 << 16, 0, 0, 0, 1 << 30].flatMap(u32);

function index(tracks, start, mov) {
  const length = (t, scale) => (t.samples.reduce((n, s) => n + s.length, 0) / (t.width ? TICKS : 48000)) * scale;
  const total = u32(Math.round(Math.max(...tracks.map((t) => length(t, 1000)))));
  let at = start;
  const traks = tracks.map((t, i) => {
    const offset = at, seen = !!t.width, scale = seen ? TICKS : 48000;
    at += t.samples.reduce((n, s) => n + s.data.length, 0);
    const handler = (kind, type) => box("hdlr", zeros(4), kind, text(type), zeros(12), [0]);
    return box("trak",
      box("tkhd", u32(7), zeros(8), u32(i + 1), zeros(4), u32(Math.round(length(t, 1000))), zeros(8), zeros(4), u16(seen ? 0 : 256), zeros(2), MATRIX, u32((t.width ?? 0) << 16), u32((t.height ?? 0) << 16)),
      box("mdia",
        box("mdhd", zeros(12), u32(scale), u32(Math.round(length(t, scale))), u16(0x55c4), zeros(2)),
        handler(mov ? text("mhlr") : zeros(4), seen ? "vide" : "soun"),
        box("minf",
          seen ? box("vmhd", u32(1), zeros(8)) : box("smhd", zeros(8)),
          ...(mov ? [handler(text("dhlr"), "url ")] : []),
          box("dinf", box("dref", zeros(4), u32(1), box("url ", u32(1)))),
          box("stbl",
            box("stsd", zeros(4), u32(1), seen ? picture(t) : speaker(mov)),
            runs("stts", t.samples.map((s) => s.length)),
            ...(seen ? [list("stss", t.samples.flatMap((s, n) => (s.key ? [n + 1] : [])))] : []),
            box("stsc", zeros(4), u32(1), u32(1), u32(t.samples.length), u32(1)),
            box("stsz", zeros(8), u32(t.samples.length), t.samples.flatMap((s) => u32(s.data.length))),
            list("stco", [offset])))));
  });
  return box("moov", box("mvhd", zeros(12), u32(1000), total, u32(1 << 16), u16(256), zeros(10), MATRIX, zeros(24), u32(tracks.length + 1)), ...traks);
}

const list = (type, values) => box(type, zeros(4), u32(values.length), values.flatMap(u32));
function runs(type, values) {
  const out = [];
  for (const v of values) out.at(-1)?.[1] === v ? out.at(-1)[0]++ : out.push([1, v]);
  return box(type, zeros(4), u32(out.length), out.flat().flatMap(u32));
}

function picture({ width, height, setup }) {
  const colr = box("colr", text("nclx"), u16(1), u16(1), u16(1), [0]); // BT.709, limited range. Safari says its video is full range, but it isn't.
  return box("avc1", zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(72 << 16), u32(72 << 16), zeros(4), u16(1), zeros(32), u16(24), [255, 255], box("avcC", setup), colr);
}

function speaker(mov) {
  const part = (tag, ...body) => [tag, body.flat().length, ...body.flat()];
  const esds = box("esds", zeros(4), part(3, u16(1), [0], part(4, [0x40, 0x15, 0, 0, 0], u32(128000), u32(128000), part(5, [0x11, 0x90])), part(6, [2])));
  const channels = u16(2), depth = u16(16), rate = u32(48000 * 65536);
  if (!mov) return box("mp4a", zeros(6), u16(1), zeros(8), channels, depth, zeros(4), rate, esds);
  // QuickTime files describe compressed sound in their own, longer way.
  return box("mp4a", zeros(6), u16(1), u16(1), zeros(6), channels, depth, u16(0xfffe), zeros(2), rate, u32(1024), u32(0), u32(0), u32(2),
    box("wave", box("frma", text("mp4a")), box("mp4a", zeros(4)), esds, zeros(8).with(3, 8)));
}
