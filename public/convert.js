// Opens a file and makes the new one. Nothing is uploaded: all of this runs in the browser.
import { gifWriter, readGif } from "./gif.js";
import { movSound } from "./mov-sound.js";
import { movieWriter } from "./movie.js";
import { length, plan, strip } from "./timeline.js";
import { readWebp, webpWriter } from "./webp.js";

export class Problem extends Error {} // has a message for the visitor

const once = (target, type) => new Promise((done, fail) => {
  const end = (e) => {
    for (const t of [type, "error"]) target.removeEventListener(t, end);
    e.type === type ? done() : fail(target.error ?? new Error(type));
  };
  for (const t of [type, "error"]) target.addEventListener(t, end);
});

// setTimeout waits a second in background tabs, messages don't.
const breathe = () => new Promise((done) => {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = () => { port1.close(); done(); };
  port2.postMessage(0);
});

/** Returns { type, width, height, duration, alpha, draw(ctx, frame, w, h), close() } plus `frames` for images, or `url` and `sound` for videos. */
export async function open(file, progress = () => {}) {
  const start = String.fromCharCode(...new Uint8Array(await file.slice(0, 12).arrayBuffer()));
  if (start.startsWith("GIF8")) return openImage("gif", readGif, file, progress);
  if (/^RIFF[^]{4}WEBP/.test(start)) return openImage("webp", readWebp, file, progress);
  return openVideo(file);
}

// Decoded frames stay in memory (4 bytes per pixel), so long, large images are kept smaller.
// ponytail: a fixed limit for all frames together, decode on the fly if people need large originals.
const ROOM = matchMedia("(pointer: coarse)").matches ? 60e6 : 150e6; // pixels

async function openImage(type, read, file, progress) {
  const { width: w, height: h, frames } = read(new Uint8Array(await file.arrayBuffer()));
  if (!frames.length || !w || !h) throw new Problem(type === "gif" ? "That GIF can't be read." : "That WebP isn't animated.");
  if (frames.length < 2) throw new Problem("That GIF has only one frame, so there's no speed to change.");
  const scale = Math.min(1, Math.sqrt(ROOM / (w * h * frames.length)));
  const width = Math.round(w * scale), height = Math.round(h * scale);
  const canvas = Object.assign(document.createElement("canvas"), { width: w, height: h }), ctx = canvas.getContext("2d", { willReadFrequently: true });
  const pictures = [];
  let undo = null, alpha = false;
  for (const [i, f] of frames.entries()) {
    const image = await f.image();
    if (f.dispose === "undo") undo = ctx.getImageData(f.x, f.y, f.w, f.h);
    if (!f.blend) ctx.clearRect(f.x, f.y, f.w, f.h);
    ctx.drawImage(image, f.x, f.y);
    image.close();
    if (!alpha) {
      const { data } = ctx.getImageData(0, 0, w, h);
      for (let p = 3; p < data.length; p += 4) if (data[p] < 250) { alpha = true; break; }
    }
    pictures.push(scale < 1 ? await createImageBitmap(canvas, { resizeWidth: width, resizeHeight: height, resizeQuality: "high" }) : await createImageBitmap(canvas));
    if (f.dispose === "clear") ctx.clearRect(f.x, f.y, f.w, f.h);
    if (f.dispose === "undo") ctx.putImageData(undo, f.x, f.y);
    progress((i + 1) / frames.length);
    await breathe();
  }
  return {
    type, width, height, alpha, reduced: scale < 1,
    frames: frames.map(({ ms }) => ({ ms })),
    duration: frames.reduce((n, f) => n + f.ms, 0),
    draw(to, frame, outW, outH) { to.drawImage(pictures[frame], 0, 0, outW, outH); },
    close() { for (const p of pictures) p.close(); },
  };
}

export const loadVideo = (url) => Object.assign(document.createElement("video"), { muted: true, playsInline: true, preload: "auto", src: url });

async function openVideo(file) {
  const url = URL.createObjectURL(file), video = loadVideo(url);
  try {
    video.load();
    await once(video, "loadeddata");
    if (video.duration === Infinity) { // recordings made in a browser don't say how long they are until you jump to the end
      video.currentTime = 1e7;
      while (video.duration === Infinity) await once(video, "durationchange");
    }
    if (!video.videoWidth) throw new Error("no picture");
  } catch {
    URL.revokeObjectURL(url);
    throw new Problem(/^video|\.(mp4|m4v|mov|webm)$/i.test(file.type || file.name) ? "This browser can't play that video. Try another browser, or an MP4." : "Use a GIF, an animated WebP, or an MP4, MOV or WebM video.");
  }
  return {
    type: /quicktime/.test(file.type) || /\.mov$/i.test(file.name) ? "mov" : "mp4",
    width: video.videoWidth, height: video.videoHeight, duration: video.duration * 1000, alpha: false, url,
    // Rejects if there's no sound.
    sound: readSound(file),
    async draw(to, ms, outW, outH) {
      const ready = once(video, "seeked");
      video.currentTime = ms / 1000;
      await ready;
      to.drawImage(video, 0, 0, outW, outH);
    },
    close() { video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); },
  };
}

async function readSound(file) {
  const decode = (buffer) => new OfflineAudioContext(2, 1, 48000).decodeAudioData(buffer);
  try {
    return await decode(await file.arrayBuffer());
  } catch (e) {
    const aac = movSound(new Uint8Array(await file.arrayBuffer()));
    if (!aac) throw e;
    return decode(aac.buffer);
  }
}

/** The sound at the new speed (and so a higher or lower pitch), as left and right. Plays backward in the second half of a bounce. */
async function respeed(buffer, speed, seconds, bounce) {
  const total = Math.round(seconds * 48000), forward = Math.min(total, Math.round((buffer.duration / speed) * 48000));
  const ctx = new OfflineAudioContext(2, forward, 48000), node = ctx.createBufferSource();
  node.buffer = buffer;
  node.playbackRate.value = speed;
  node.connect(ctx.destination);
  node.start();
  const made = await ctx.startRendering();
  return [0, 1].map((c) => {
    const from = made.getChannelData(c), out = new Float32Array(total);
    out.set(from);
    if (bounce) out.set(from.slice().reverse().subarray(0, total - forward), forward);
    return out;
  });
}

/** The size of the new file in pixels. All formats except GIF need even numbers (WebP only in Safari). */
export function sizeFor(source, width, format) {
  const step = format === "gif" ? 1 : 2, fit = (n) => Math.max(step, Math.round(n / step) * step);
  return { width: fit(width), height: fit((width * source.height) / source.width) };
}

/** options: { speed, loop: "forever" | "once" | "bounce", format, width, quality: 10 to 100, sound }. Returns the new file as a Blob. */
export async function convert(source, options, { progress, signal }) {
  const { speed, loop, format } = options, frames = plan(source, options), movie = format === "mp4" || format === "mov";
  const { width, height } = sizeFor(source, options.width, format);
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const ctx = canvas.getContext("2d", { willReadFrequently: !movie });
  ctx.imageSmoothingQuality = "high";
  let error = null;
  const setup = { width, height, forever: loop !== "once", alpha: source.alpha && !movie, exact: source.type === "gif", quality: options.quality / 100, mov: format === "mov", failed: (e) => (error ??= e) };
  if (movie && options.sound) setup.sound = await respeed(await source.sound, speed, length(frames) / 1000, loop === "bounce");
  const writer = await (format === "gif" ? gifWriter : format === "webp" ? webpWriter : movieWriter)(setup);
  try {
    for (const [i, { frame, ms }] of frames.entries()) {
      if (movie) { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, width, height); } // videos can't be see-through
      else ctx.clearRect(0, 0, width, height);
      await source.draw(ctx, frame, width, height);
      await writer.add(ctx, ms);
      progress((i + 1) / frames.length);
      await breathe();
      signal.throwIfAborted();
      if (error) throw error;
    }
    const blob = await writer.finish();
    if (error) throw error;
    return blob;
  } finally {
    writer.stop?.();
  }
}

/** Hover mode: every frame in one picture. A WebP, or in Safari (which can't make those from a canvas) a JPEG, or a PNG if it's see-through. */
export async function makeStrip(source, { width: wide, quality, both }, { progress, signal }) {
  const { width, height } = sizeFor(source, wide, "gif"), { frames, across } = strip(source, width, height, both);
  const canvas = Object.assign(document.createElement("canvas"), { width: across ? width * frames.length : width, height: across ? height : height * frames.length });
  const ctx = canvas.getContext("2d");
  ctx.imageSmoothingQuality = "high";
  for (const [i, frame] of frames.entries()) {
    ctx.setTransform(1, 0, 0, 1, across ? i * width : 0, across ? 0 : i * height);
    await source.draw(ctx, frame, width, height);
    progress((i + 1) / frames.length);
    await breathe();
    signal.throwIfAborted();
  }
  const save = (type) => new Promise((done) => canvas.toBlob(done, type, (0.8 * quality) / 100));
  let blob = await save("image/webp");
  if (blob && blob.type !== "image/webp" && !source.alpha) blob = await save("image/jpeg");
  signal.throwIfAborted();
  if (!blob) throw new Error("the picture is too big for this browser");
  return blob;
}
