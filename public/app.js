import { Problem, convert, loadVideo, makeStrip, open, sizeFor } from "./convert.js";
import { NOTE, guide, snippet } from "./hover.js";
import { canEncodeSound } from "./movie.js";
import { length, plan, strip } from "./timeline.js";
import { zip } from "./zip.js";

const $ = (id) => document.getElementById(id);
const page = document.body.classList;
const NAMES = { gif: "GIF", webp: "WebP", mp4: "MP4", mov: "MOV" };
const MIME = { gif: "image/gif", webp: "image/webp", mp4: "video/mp4", mov: "video/quicktime" };
const touch = matchMedia("(pointer: coarse)").matches;

let file = null;
let source = null;
let options = { speed: 2, loop: "forever", format: "gif", quality: 100, sound: false };
let hover = { style: "zoom", rest: 1, rush: 3, back: false, reset: true, cover: 0 };
let hasSound = false;
let soundWorks = false;
let made = null;
let bytes = null;
let job = null;
let waiting;
let latest = 0;

const press = (box, value) => { for (const b of $(box).querySelectorAll("button")) b.setAttribute("aria-pressed", b.value === value); };
const size = (bytes) => (bytes < 1e6 ? `${Math.max(1, Math.round(bytes / 1000))} KB` : `${(bytes / 1e6).toFixed(1)} MB`);
const hovering = () => page.contains("hovering");
const isMovie = () => !hovering() && (options.format === "mp4" || options.format === "mov");

const width = () => (hovering() ? Math.min(320, source.width) : source.url && !isMovie() ? Math.min(480, source.width) : source.width);
const baked = () => hover.back && hover.style === "zoom";
const settings = () => ({ ...options, width: width(), both: baked(), sound: options.sound && hasSound && soundWorks });
const playing = () => (hovering() ? { speed: hover.rest, loop: hover.back ? "bounce" : "forever", format: "webp" } : options);
const HOVER = {
  zoom: () => (hover.rush < hover.rest ? "Slows down when you hover." : "Speeds up when you hover."),
  wake: () => "Stays still until you hover.",
  freeze: () => "Stops on the cover frame when you hover.",
};

function draw() {
  $("quality").value = options.quality;
  $("qualityText").value = `${options.quality}% quality`;
  press("mode", hovering() ? "hover" : "file");
  return hovering() ? drawHover() : drawFile();
}

function drawFile() {
  const frames = plan(source, options), out = sizeFor(source, width(), options.format);
  $("speed").value = options.speed;
  $("speedText").value = `${options.speed}×`;
  press("speeds", String(options.speed));
  press("loop", options.loop);
  press("format", options.format);
  $("loopSelect").value = options.loop;
  $("formatSelect").value = options.format;
  press("sound", options.sound ? "keep" : "");
  $("sizeNote").textContent = source.reduced ? "This file is very large, so Zoomies works with a smaller copy." : source.width > width() ? `${NAMES[options.format]} files made from a video are ${width()} pixels wide, or they'd be huge.` : "";
  $("loopNote").textContent = isMovie() && options.loop !== "bounce" ? `An ${NAMES[options.format]} can't say if it repeats. The app that plays it decides.` : "";
  $("formatNote").textContent = isMovie() && source.alpha ? "Videos can't be see-through, so the background turns white." : "";
  $("soundBox").hidden = !hasSound;
  for (const b of $("sound").children) b.disabled = !isMovie() || !soundWorks;
  $("soundNote").textContent = !isMovie() ? `${NAMES[options.format]} files are always silent.` : !soundWorks ? "This browser can't save sound. Try Chrome or Safari." : options.sound && options.speed !== 1 ? `Sounds ${options.speed > 1 ? "higher" : "lower"}, like a tape at the wrong speed.` : "";
  const seconds = length(frames) / 1000;
  $("status").textContent = `${out.width} × ${out.height} · ${seconds < 10 ? seconds.toFixed(2) : seconds.toFixed(1)} s · ${frames.length} frames`;
  const saved = made ? Math.round((1 - made.size / file.size) * 100) : 0;
  $("sizes").innerHTML = made ? `${size(file.size)} → <b>${size(made.size)}</b>${saved ? ` · ${Math.abs(saved)}% ${saved > 0 ? "smaller" : "bigger"}` : ""}` : `Original ${size(file.size)}`;
  if (!page.contains("making")) $("save").textContent = made ? (canShare() ? "Save" : "Download") : `Make ${NAMES[options.format]}`;
  return { frames, work: frames.length * out.width * out.height };
}

function drawHover() {
  const out = sizeFor(source, width(), "gif"), { frames, choppy } = strip(source, out.width, out.height, baked());
  $("rest").value = hover.rest;
  $("rush").value = hover.rush;
  $("restText").value = `${hover.rest}×`;
  $("rushText").value = `${hover.rush}×`;
  $("restBox").hidden = hover.style === "wake";
  $("coverBox").hidden = hover.style === "zoom";
  $("resetBox").hidden = hover.style === "freeze";
  $("coverNote").textContent = hover.style === "wake" ? "The frame people see before they hover." : "The frame it stops on when people hover.";
  $("cover").max = frames.length - 1;
  $("cover").value = hover.cover = Math.min(hover.cover, frames.length - 1);
  $("coverText").value = `${hover.cover + 1} / ${frames.length}`;
  $("rushBox").hidden = hover.style === "freeze";
  press("hoverStyle", hover.style);
  $("back").checked = hover.back;
  $("reset").checked = hover.reset;
  $("hoverNote").textContent = `${HOVER[hover.style]()} On phones, tap it.`;
  $("sizeNote").textContent = choppy ? "This clip is too long to fit every frame, so it looks choppy. Use a shorter one." : "";
  $("status").textContent = `${out.width} × ${out.height} · ${(source.duration / 1000).toFixed(2)} s · ${frames.length} frames`;
  $("sizes").innerHTML = made ? `Picture <b>${size(made.size)}</b>` : `Original ${size(file.size)}`;
  if (!page.contains("making")) $("save").textContent = made ? (canShare() ? "Save" : "Download") : "Make picture";
  $("codeRow").hidden = $("only").hidden = !made;
  if (made) {
    const [start, rest] = code(made.name).split(`"${made.name}"`), [middle, end] = rest.split(NOTE), el = (tag, textContent) => Object.assign(document.createElement(tag), { textContent });
    $("code").replaceChildren(`${start}"`, el("mark", made.name), `"${middle}`, el("em", NOTE), end);
  }
  return { frames: plan(source, playing()), work: frames.length * out.width * out.height };
}

function code(url) {
  const out = sizeFor(source, width(), "gif"), { frames, across, duration } = strip(source, out.width, out.height, baked());
  return snippet({ ...hover, ...out, name: file.name, url, count: frames.length, across, duration, alternate: hover.back && !baked() });
}

let shown = "";
function show() {
  URL.revokeObjectURL(shown);
  const on = !!made && (hovering() || (options.quality < 100 && !page.contains("paused")));
  page.toggle("covered", on);
  if (!on) return $("result").replaceChildren();
  shown = URL.createObjectURL(made);
  player.element.pause?.();
  if (hovering()) {
    $("result").style.setProperty("--ratio", source.width / source.height);
    return $("result").replaceChildren(document.createRange().createContextualFragment(code(shown)));
  }
  const movie = isMovie(), view = movie ? loadVideo(shown) : Object.assign(new Image(), { src: shown, alt: "" });
  $("result").replaceChildren(view);
  if (!movie) return;
  view.loop = options.loop !== "once";
  view.muted = !settings().sound;
  view.play().catch(() => { });
}

function changeHover(next) {
  const before = baked();
  hover = { ...hover, ...next };
  if (baked() !== before) return change();
  const { frames } = draw();
  made ? show() : player.set(frames);
}

function busy(on) {
  page.toggle("making", on);
  $("save").disabled = on;
  if (!on) return;
  $("percent").textContent = "0%";
  $("save").textContent = touch ? "Save" : "Download";
}

function change(next = {}) {
  options = { ...options, ...next };
  made = null;
  show();
  job?.abort();
  job = null;
  const { frames, work } = draw();
  player.set(frames);
  clearTimeout(waiting);
  busy(work < 25e6);
  if (work < 25e6) waiting = setTimeout(make, 500);
}

async function make() {
  clearTimeout(waiting);
  const mine = (job = new AbortController());
  const bar = (part) => { if (job === mine) $("percent").textContent = `${Math.floor(part * 100)}%`; };
  busy(true);
  try {
    const blob = await (hovering() ? makeStrip : convert)(source, settings(), { progress: bar, signal: mine.signal });
    const data = hovering() ? new Uint8Array(await blob.arrayBuffer()) : null;
    if (job !== mine) return;
    if (hovering()) { made = new File([blob], `zoomies.${blob.type.slice(6).replace("jpeg", "jpg")}`, { type: blob.type }); bytes = data; }
    else made = new File([blob], `zoomies-${file.name.replace(/\.\w+$/, "")}-${options.speed}x.${options.format}`, { type: MIME[options.format] });
  } catch (e) {
    if (job !== mine) return;
    console.error(e);
    job = null;
    busy(false);
    draw();
    $("sizes").textContent = e instanceof Problem ? e.message : hovering() ? "Couldn't make the picture. Try a shorter clip." : `Couldn't make this ${NAMES[options.format]}. Try another format or a shorter clip.`;
    return;
  }
  job = null;
  busy(false);
  draw();
  show();
}

const canShare = (f = made) => touch && !!navigator.canShare?.({ files: [f] });
function bundle() {
  const page = new TextEncoder().encode(guide(code(made.name), made.name));
  return new File([zip([{ name: made.name, data: bytes }, { name: "zoomies-how-to-use.html", data: page }])], "zoomies.zip", { type: "application/zip" });
}
function deliver(f) {
  if (canShare(f)) return navigator.share({ files: [f] }).catch((e) => { if (e.name !== "AbortError") download(f); });
  download(f);
}
$("save").addEventListener("click", () => {
  if (!source || job) return;
  if (!made) return make();
  deliver(hovering() ? bundle() : made);
});
$("only").addEventListener("click", () => made && deliver(made));
function download(f) {
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(f), download: f.name });
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
}

$("try").textContent = touch ? "Tap the picture to see the effect" : "Hover over the picture to see the effect";
for (const type of ["pointerover", "focusin"]) $("result").addEventListener(type, (e) => { if (e.target.closest("#result > div")) page.add("tried"); });

if (matchMedia("(max-width: 560px)").matches) $("codeRow").open = false;
$("copy").addEventListener("click", async (e) => {
  const button = e.currentTarget;
  try { await navigator.clipboard.writeText($("code").textContent); } catch { return getSelection().selectAllChildren($("code")); }
  const copied = (yes) => {
    button.classList.toggle("copied", yes);
    button.firstChild.textContent = yes ? "Copied" : "Copy code";
    button.querySelector("use").setAttribute("href", yes ? "#checkIcon" : "#copyIcon");
  };
  copied(true);
  setTimeout(copied, 1400, false);
});

const player = {
  element: null, frames: [], total: 0, began: 0, shown: -1, back: false, held: 0, over: false,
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
    ({ speed: this.speed, loop: this.loop } = playing());
    this.total = length(frames);
    if (source.url) {
      const v = this.element;
      v.playbackRate = v.defaultPlaybackRate = this.speed;
      v.preservesPitch = false;
      v.muted = !settings().sound || !isMovie();
      v.loop = this.loop === "forever";
      if (this.loop !== "bounce") this.back = false;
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
    v.play().catch((e) => { if (e.name !== "AbortError") { page.add("paused"); this.label(); } });
  },
  stop() { page.add("paused"); this.held = performance.now() - this.began; this.element.pause?.(); this.label(); show(); },
  toggle() {
    if (!page.contains("paused")) return this.stop();
    page.remove("paused");
    this.over = false;
    if (source.url) { this.back ? this.turn() : this.run(); }
    else if (this.loop === "once" && this.shown === this.frames.length - 1) this.restart();
    else this.began = performance.now() - this.held;
    this.label();
    show();
  },
  label() { $("play").ariaLabel = $("play").title = page.contains("paused") ? "Play" : "Pause"; },
  turn() { this.back = true; this.from = this.element.currentTime; this.began = performance.now(); },
  tick(now) {
    if (!source || page.contains("paused") || page.contains("covered")) return;
    const v = this.element;
    if (source.url) {
      if (v.ended && this.loop === "bounce" && !this.back) this.turn();
      else if (v.ended && this.loop === "once") { this.stop(); this.over = true; }
      if (!this.back || v.seeking) return;
      const time = this.from - ((now - this.began) / 1000) * this.speed;
      v.currentTime = Math.max(0, time);
      if (time <= 0) { this.back = false; this.run(); }
      return;
    }
    let t = now - this.began;
    if (this.loop === "once" && t >= this.total) { this.paint(this.frames.length - 1); this.stop(); this.over = true; return; }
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
  page.remove("tried");
  hasSound = false;
  hover.cover = 0;
  options = { ...options, format: source.type, sound: false };
  $("name").textContent = file.name;
  $("message").textContent = "";
  page.remove("empty");
  player.open();
  change();
  scrollTo(0, 0);
  source.sound?.then(() => { if (source === opened) { hasSound = true; draw(); } }, () => { });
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
  busy(false);
  source.close();
  made = null;
  show();
  player.element.remove();
  player.element = source = file = null;
  $("name").textContent = $("message").textContent = "";
  page.add("empty");
});
$("play").addEventListener("click", () => player.toggle());

$("speed").addEventListener("input", (e) => change({ speed: Number(e.target.value) }));
$("quality").addEventListener("input", (e) => change({ quality: Number(e.target.value) }));
$("mode").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) { page.toggle("hovering", b.value === "hover"); change(); } });
for (const id of ["rest", "rush", "cover"]) $(id).addEventListener("input", (e) => changeHover({ [id]: Number(e.target.value) }));
$("hoverStyle").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) changeHover({ style: b.value }); });
$("back").addEventListener("change", (e) => changeHover({ back: e.target.checked }));
$("reset").addEventListener("change", (e) => changeHover({ reset: e.target.checked }));
for (const [id, key] of [["loopSelect", "loop"], ["formatSelect", "format"]]) $(id).addEventListener("change", (e) => change({ [key]: e.target.value }));
for (const [box, read] of [["speeds", (v) => ({ speed: Number(v) })], ["loop", (loop) => ({ loop })], ["format", (format) => ({ format })], ["sound", (v) => ({ sound: !!v })]]) {
  $(box).addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) change(read(b.value)); });
}

addEventListener("dragover", (e) => { e.preventDefault(); page.add("dragging"); });
addEventListener("dragleave", (e) => { if (!e.relatedTarget) page.remove("dragging"); });
addEventListener("drop", (e) => { e.preventDefault(); page.remove("dragging"); load(e.dataTransfer.files[0]); });

$("pageTheme").addEventListener("click", (e) => {
  const button = e.target.closest("button");
  if (!button) return;
  const group = $("pageTheme");
  if (!matchMedia("(hover: hover)").matches && !group.classList.contains("open")) return group.classList.add("open");
  group.classList.remove("open");
  setTheme(button.value);
  try { localStorage.theme = button.value } catch { }
  press("pageTheme", button.value);
});
press("pageTheme", theme);
addEventListener("click", (e) => { if (!e.target.closest("#pageTheme")) $("pageTheme").classList.remove("open"); });

if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const words = ["GIF", "WebP", "MP4", "MOV", "WebM"];
  let w = 0;
  setInterval(() => {
    if (!page.contains("empty")) return;
    $("word").textContent = words[(w = (w + 1) % words.length)];
    $("word").animate([{ opacity: 0, transform: "translateY(.35em)" }, { opacity: 1, transform: "none" }], { duration: 350, easing: "cubic-bezier(.2, .8, .3, 1.2)" });
  }, 1600);
}

$("streaks").innerHTML = Array.from({ length: 16 }, (_, i) => {
  const seconds = 2 + Math.random() * 5;
  return `<i style="top:${(i + Math.random()) * 6.25}%;width:${80 + Math.random() * 240}px;animation-duration:${seconds}s;animation-delay:-${Math.random() * seconds}s"></i>`;
}).join("");

const today = new Date();
page.toggle("xmas", today.getMonth() === 11 && today.getDate() < 26);
page.toggle("newyear", today < new Date(2027, 0, 8));

let seen;
try { seen = localStorage.cookies; } catch { }
$("cookies").hidden = !!seen;
$("cookiesOk").addEventListener("click", () => {
  $("cookies").hidden = true;
  try { localStorage.cookies = "ok"; } catch { }
});
const cookieCat = document.querySelector(".cat");
cookieCat.addEventListener("click", (e) => {
  if (matchMedia("(hover: hover)").matches || cookieCat.classList.contains("hi")) return;
  e.preventDefault();
  cookieCat.classList.add("hi");
});
addEventListener("click", (e) => { if (!cookieCat.contains(e.target)) cookieCat.classList.remove("hi"); });
cookieCat.addEventListener("transitionrun", () => kneading(cookieCat)?.updatePlaybackRate(cookieCat.matches(":hover, :focus-visible, .hi") ? 4 : 1));

const kitty = $("kitty");
const LINES = {
  slow: ["Hover me!", "Hover me, Psssssst", "Hover me. Hover over me. Hellooo?", "Hover over me already!", "Psst. Over here.", "I sat on your GIF."],
  fast: ["Faster!!", "Wheee!", "Hehehe", "Did I do that?", "Let's GOOOOO"],
};
let excited = false, turn = 0, quiet;
const kneading = (cat) => cat.firstElementChild.getAnimations().find((a) => a.animationName === "knead");
function excite(on) {
  excited = on;
  kitty.classList.toggle("hi", on);
  speak();
}
function speak() {
  clearTimeout(quiet);
  kneading(kitty)?.updatePlaybackRate(excited ? 4 : 0.6);
  const lines = LINES[excited ? "fast" : "slow"];
  const bubble = $("say"), phone = matchMedia("(max-width: 560px)").matches, pick = (a) => a[Math.floor(Math.random() * a.length)];
  bubble.textContent = lines[turn++ % lines.length];
  bubble.className = phone ? "bubble" : `bubble ${pick(["l", "r"])} ${pick(["t", "b"])}`;
  bubble.style.setProperty("--tilt", `${(Math.random() * 12 - 6).toFixed(1)}deg`);
  kitty.classList.add("talking");
  quiet = setTimeout(() => kitty.classList.remove("talking"), excited ? 1300 : 2400);
}
if (!matchMedia("(prefers-reduced-motion: reduce)").matches) {
  const tick = () => { if (page.contains("empty")) speak(); setTimeout(tick, excited ? 2000 : 5500 + Math.random() * 1500); };
  setTimeout(tick, 1200);
  if (matchMedia("(hover: hover)").matches) {
    kitty.addEventListener("mouseenter", () => excite(true));
    kitty.addEventListener("mouseleave", () => excite(false));
  }
  kitty.addEventListener("focus", () => excite(true));
  kitty.addEventListener("blur", () => excite(false));
  kitty.addEventListener("click", () => { if (!matchMedia("(hover: hover)").matches) excite(!excited); });
} else $("say").parentElement.classList.add("talking");
