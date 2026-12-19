const PICTURE = "https://raw.githubusercontent.com/yuenletsgo/zoomies/main/codepen/ball.webp";
const PICTURE_SIZE = { width: 240, height: 120, count: 24, duration: 1200 };
const NOTE = "/* don't forget to update the path */";

const form = document.getElementById("options");
const stage = document.getElementById("stage");
const code = document.getElementById("code");
const pick = form.elements;
const round = (n) => Number(n.toFixed(2));

function snippet({ width, height, count, duration, style, rest, rush, reset }) {
  const id = "zoomies";
  if (style === "freeze") reset = false;
  const play = (speed, more = "") => `${round(duration / 1000 / speed)}s steps(${count}, jump-none) infinite${more}`;
  const slow = Math.min(rest, rush);
  const extra = style === "zoom" ? Math.max(rest, rush) - slow : 0;
  const animation = style === "wake" ? play(rush, " paused") : extra ? `${play(slow)}, ${play(extra, ` -${(duration / 2000 / extra / count).toFixed(3)}s${rush > rest ? " paused" : ""}`)}` : play(rest);
  const onHover = extra && rush < rest ? "running, paused" : "running";
  const names = extra ? `${id}, ${id}` : id;
  const player = reset ? "::before" : "";
  const hover = `.${id}:is(:hover, :focus-visible)`;
  const lines = [
    `.${id} {`,
    `  width: ${width}px; max-width: 100%;`,
    ...(reset ? [`  --go: ${names}; transition: --go 0s 50ms allow-discrete;`, "}", `.${id}::before {`, `  content: ""; display: block;`] : []),
    `  aspect-ratio: ${width} / ${height};`,
    `  background: url("${PICTURE}") 0 0 / 100% ${count}00%; ${NOTE}`,
    `  animation: ${animation};`,
    `  animation-name: ${reset ? "var(--go)" : names};`,
    ...(extra ? ["  animation-composition: replace, add;"] : []),
    "}",
    `@keyframes ${id} { from { background-position: 0 0; } to { background-position: 0 100%; } }`,
    `@media (prefers-reduced-motion: reduce) { .${id}${player} { animation-play-state: paused; } }`,
    ...(reset ? [`${hover} { --go: none; transition: none; }`] : []),
    style === "freeze" ? `${hover} { animation: none; background-position: 0 0%; }` : `${hover}${player} { ${reset ? `animation-name: ${names}; ` : ""}animation-play-state: ${onHover}; }`,
  ];
  return `<div class="${id}" tabindex="0" role="img" aria-label="Rolling ball"></div>\n<style>\n${lines.map((line) => `  ${line}\n`).join("")}</style>`;
}

function draw() {
  const html = snippet({ ...PICTURE_SIZE, style: pick.style.value, rest: 1, rush: Number(pick.rush.value), reset: pick.reset.checked });
  stage.innerHTML = html;
  code.textContent = html;
  pick.rush.forEach((input) => (input.disabled = pick.style.value === "freeze"));
  pick.reset.disabled = pick.style.value === "freeze";
}

form.addEventListener("change", draw);
draw();
