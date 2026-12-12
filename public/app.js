import { Problem, convert, loadVideo, open, sizeFor } from "./convert.js";
import { canEncodeSound } from "./movie.js";
import { length, plan } from "./timeline.js";

const $ = (id) => document.getElementById(id);
const page = document.body.classList;
const NAMES = { gif: "GIF", webp: "WebP", mp4: "MP4", mov: "MOV" };
const MIME = { gif: "image/gif", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime" };
const touch = matchMedia("(pointer: coarse)").matches;

let file = null;
let source = null; // the open file, see open() in convert.js
let options = { speed: 2, loop: "forever", format: "gif", width: 0, sound: false };
let sized = false; // true once the visitor has picked a width
let hasSound = false;
let soundWorks = false;
let made = null; // the finished file, until a setting changes
let job = null; // stops the conversion that's running
let waiting; // timer for the automatic conversion
let latest = 0; // the newest file; ones opened earlier are ignored

const press = (box, value) => { for (const b of $(box).querySelectorAll("button")) b.setAttribute("aria-pressed", b.value === value); };
const size = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
const isMovie = () => options.format === "mp4" || options.format === "mov";

// A GIF or WebP as wide as a video would be huge, so those start at 480 pixels until the visitor picks a width.
const width = () => (sized ? options.width : source.url && !isMovie() ? Math.min(480, source.width) : source.width);
const settings = () => ({ ...options, width: width(), sound: options.sound && hasSound && soundWorks });

function draw() {
  const frames = plan(source, options), out = sizeFor(source, width(), options.format);
  $("speed").value = options.speed;
  $("speedText").value = `${options.speed}×`;
  press("speeds", String(options.speed));
  press("loop", options.loop);
  press("format", options.format);
  press("sound", options.sound ? "keep" : "");
  $("width").value = width();
  $("widthText").value = `${out.width} × ${out.height}`;
  $("widthNote").textContent = source.reduced ? "This file is very large, so Zoomies works with a smaller copy." : "";
  $("loopNote").textContent = isMovie() && options.loop !== "bounce" ? `An ${NAMES[options.format]} can't say if it repeats. The app that plays it decides.` : "";
  $("formatNote").textContent = isMovie() && source.alpha ? "Videos can't be see-through, so the background turns white." : "";
  $("soundBox").hidden = !hasSound;
  for (const b of $("sound").children) b.disabled = !isMovie() || !soundWorks;
  $("soundNote").textContent = !isMovie() ? `${NAMES[options.format]} files are always silent.` : !soundWorks ? "This browser can't save sound. Try Chrome or Safari." : options.sound && options.speed !== 1 ? `Sounds ${options.speed > 1 ? "higher" : "lower"}, like a tape at the wrong speed.` : "";
  const seconds = length(frames) / 1000;
  $("status").textContent = `${seconds < 10 ? seconds.toFixed(2) : seconds.toFixed(1)} s · ${frames.length} frames`;
  $("sizes").innerHTML = made ? `${size(file.size)} → <b>${size(made.size)}</b>` : `Original ${size(file.size)}`;
  if (!job) $("save").textContent = made ? (canShare() ? "Save" : "Download") : `Make ${NAMES[options.format]}`;
  return { frames, work: frames.length * out.width * out.height };
}

/** A setting changed, so the finished file is out of date. */
function change(next = {}) {
  options = { ...options, ...next };
  made = null;
  job?.abort();
  job = null;
  const { frames, work } = draw();
  player.set(frames);
  clearTimeout(waiting);
  if (work < 25e6) waiting = setTimeout(make, 500); // quick enough to do without asking
}

async function make() {
  clearTimeout(waiting);
  const mine = (job = new AbortController());
  const bar = (part) => { if (job === mine) $("save").textContent = `${Math.floor(part * 100)}%`; };
  bar(0);
  try {
    const blob = await convert(source, settings(), { progress: bar, signal: mine.signal });
    if (job === mine) made = new File([blob], `${file.name.replace(/\.\w+$/, "")}-${options.speed}x.${options.format}`, { type: MIME[options.format] });
  } catch (e) {
    if (job !== mine) return;
    console.error(e);
    job = null;
    draw();
    $("sizes").textContent = e instanceof Problem ? e.message : `Couldn't make this ${NAMES[options.format]}. Try a smaller size or another format.`;
    return;
  }
  if (job !== mine) return;
  job = null;
  draw();
}

// Phones get the share sheet, which can save to Photos. Computers download.
const canShare = () => touch && !!navigator.canShare?.({ files: [new File(["x"], `x.${options.format}`, { type: MIME[options.format] })] });
$("save").addEventListener("click", async () => {
  if (!source || job) return;
  if (!made) return make();
  if (canShare()) return navigator.share({ files: [made] }).catch((e) => { if (e.name !== "AbortError") download(); });
  download();
});
function download() {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(made), download: made.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

// Plays the preview. Images are drawn from the same frames that go in the file. Videos play in a <video>.
const player = {
  element: null, frames: [], total: 0, began: 0, shown: -1, back: false, held: 0, over: false, // over: "Once" has played to the end
  open() {
    this.element?.remove();
    this.over = this.back = false;
    this.element = source.url ? Object.assign(loadVideo(source.url), { autoplay: false }) : Object.assign(document.createElement("canvas"), { width: source.width, height: source.height });
    this.ctx = this.element.getContext?.("2d");
    $("stage").prepend(this.element);
    page.toggle("paused", matchMedia("(prefers-reduced-motion: reduce)").matches);
  },
  set(frames) {
    if (this.over) page.remove("paused");
    this.over = false;
    this.frames = frames;
    this.total = length(frames);
    if (source.url) {
      const v = this.element;
      v.playbackRate = v.defaultPlaybackRate = options.speed;
      v.preservesPitch = false;
      v.muted = !settings().sound || !isMovie();
      v.loop = options.loop === "forever";
      if (options.loop !== "bounce") this.back = false;
      if (!page.contains("paused") && !this.back) this.run();
    } else {
      this.restart();
      if (page.contains("paused")) this.paint(0);
    }
    this.label();
  },
  restart() { this.began = performance.now(); this.shown = -1; },
  paint(i) {
    if (i === this.shown) return;
    this.shown = i;
    this.ctx.clearRect(0, 0, source.width, source.height);
    source.draw(this.ctx, this.frames[i].frame, source.width, source.height);
  },
  run() {
    const v = this.element;
    if (v.ended) v.currentTime = 0;
    v.play().catch(() => { page.add("paused"); this.label(); }); // the browser wants a tap first
  },
  stop() { page.add("paused"); this.held = performance.now() - this.began; this.element.pause?.(); this.label(); },
  toggle() {
    if (!page.contains("paused")) return this.stop();
    page.remove("paused");
    this.over = false;
    if (source.url) { this.back ? this.turn() : this.run(); }
    else if (options.loop === "once" && this.shown === this.frames.length - 1) this.restart();
    else this.began = performance.now() - this.held;
    this.label();
  },
  label() { $("play").ariaLabel = $("play").title = page.contains("paused") ? "Play" : "Pause"; },
  turn() { this.back = true; this.from = this.element.currentTime; this.began = performance.now(); },
  tick(now) {
    if (!source || page.contains("paused")) return;
    const v = this.element;
    if (source.url) {
      if (v.ended && options.loop === "bounce" && !this.back) this.turn();
      else if (v.ended && options.loop === "once") { this.stop(); this.over = true; }
      if (!this.back || v.seeking) return;
      // Browsers can't play a video backward, so jump back step by step. The finished file is smoother than this.
      const time = this.from - ((now - this.began) / 1000) * options.speed;
      v.currentTime = Math.max(0, time);
      if (time <= 0) { this.back = false; this.run(); }
      return;
    }
    let t = now - this.began;
    if (options.loop === "once" && t >= this.total) { this.paint(this.frames.length - 1); this.stop(); this.over = true; return; }
    t = Math.max(0, t) % this.total;
    this.paint(this.frames.findLastIndex((f) => f.at <= t));
  },
};
requestAnimationFrame(function loop(now) { player.tick(now); requestAnimationFrame(loop); });

async function load(next) {
  if (!next) return;
  const mine = ++latest, say = (text) => { $(page.contains("empty") ? "message" : "status").textContent = text; };
  say("Opening…");
  let opened;
  try {
    opened = await open(next, (part) => { if (mine === latest) say(`Opening… ${Math.floor(part * 100)}%`); });
  } catch (e) {
    if (mine !== latest) return;
    if (!(e instanceof Problem)) console.error(e);
    return say(e instanceof Problem ? e.message : "That file can't be opened.");
  }
  if (mine !== latest) return opened.close();
  job?.abort();
  source?.close();
  source = opened;
  file = next;
  sized = hasSound = false;
  options = { ...options, format: source.type, sound: false };
  $("name").textContent = file.name;
  $("width").max = source.width;
  $("width").min = Math.min(source.width, 64);
  $("message").textContent = "";
  page.remove("empty");
  player.open();
  change();
  scrollTo(0, 0);
  source.sound?.then(() => { if (source === opened) { hasSound = true; draw(); } }, () => {});
}
canEncodeSound().then((yes) => { soundWorks = yes; });

const picker = $("file");
picker.addEventListener("change", () => { load(picker.files[0]); picker.value = ""; });
$("another").addEventListener("click", () => picker.click());
$("home").addEventListener("click", () => {
  latest++;
  if (!source) return;
  job?.abort();
  job = null;
  clearTimeout(waiting);
  source.close();
  player.element.remove();
  player.element = source = file = made = null;
  $("name").textContent = $("message").textContent = "";
  page.add("empty");
});
$("play").addEventListener("click", () => player.toggle());

$("speed").addEventListener("input", (e) => change({ speed: Number(e.target.value) }));
$("width").addEventListener("input", (e) => { sized = true; change({ width: Number(e.target.value) }); });
for (const [box, read] of [["speeds", (v) => ({ speed: Number(v) })], ["loop", (loop) => ({ loop })], ["format", (format) => ({ format })], ["sound", (v) => ({ sound: !!v })]]) {
  $(box).addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) change(read(b.value)); });
}

// Drop a file anywhere on the page.
addEventListener("dragover", (e) => { e.preventDefault(); page.add("dragging"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) page.remove("dragging"); });
addEventListener("drop", (e) => { e.preventDefault(); page.remove("dragging"); load(e.dataTransfer.files[0]); });

$("pageTheme").addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  setTheme(button.value);
  try { localStorage.theme = button.value } catch {}
  press("pageTheme", button.value);
});
press("pageTheme", theme);

$("streaks").innerHTML = Array.from({ length: 16 }, (_, i) => {
  const seconds = 2 + Math.random() * 5;
  return `<i style="top:${(i + Math.random()) * 6.25}%;width:${80 + Math.random() * 240}px;animation-duration:${seconds}s;animation-delay:-${Math.random() * seconds}s"></i>`;
}).join("");
