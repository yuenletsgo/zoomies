// The code people paste in their own site in Hover mode.

const round = (n) => Number(n.toFixed(2));

const bare = (name) => name.replace(/\.\w+$/, "");

export const NOTE = "/* don't forget to update the path */";

/**
 * A GIF can't change speed while it plays, so this flips through a picture of all frames with steps(). No JavaScript.
 * To change speed without jumping to another frame, the same animation runs twice: one at the slower speed, and one that adds the
 * difference and pauses when it isn't needed. Both go forward, because running one backward to slow down makes the picture shake.
 * The second starts half a frame ahead, so at equal speeds the two take turns instead of skipping frames together.
 * `add` sums the two positions, and the picture repeats as a background, so any sum lands on a frame.
 * name: the file's name, used to describe the picture. style: "zoom" | "wake" | "freeze". rest and rush: the speed normally and on hover.
 * reset: back to the first frame when the mouse leaves. An animation only restarts if its name goes away for a moment. So the box holds
 * the name in --go, which is "none" on hover and changes back 50ms late, and the ::before that plays it takes the name from there.
 * (It has to be a parent and a child: an element can't use its own late value.) Browsers from before 2025 may carry on instead.
 * cover: for "wake", the frame shown before the hover: a paused animation that starts partway through stays on that frame.
 * For "freeze", the frame shown during the hover: the animation goes away, and so it starts over when the mouse leaves (no reset needed).
 * duration: one round at 1×, in milliseconds. alternate: go back and forth (strip() puts the way back in the picture for "zoom").
 */
export function snippet({ name, url, width, height, count, across, duration, style, rest, rush, alternate, reset, cover = 0 }) {
  if (style === "freeze") reset = false;
  const id = "zoomies", label = bare(name).replace(/[&<"]/g, (c) => `&#${c.charCodeAt(0)};`);
  const play = (speed, more = "") => `${round(duration / 1000 / speed)}s steps(${count}, jump-none) infinite${alternate ? " alternate" : ""}${more}`;
  const slow = Math.min(rest, rush), extra = style === "zoom" ? Math.max(rest, rush) - slow : 0;
  const still = cover ? ` -${(((cover + 0.5) * duration) / 1000 / rush / count).toFixed(3)}s` : "";
  const animation = style === "wake" ? play(rush, `${still} paused`) : extra ? `${play(slow)}, ${play(extra, ` -${(duration / 2000 / extra / count).toFixed(3)}s${rush > rest ? " paused" : ""}`)}` : play(rest);
  const onHover = extra && rush < rest ? "running, paused" : "running", at = `${round((cover / (count - 1)) * 100)}%`;
  const names = extra ? `${id}, ${id}` : id, player = reset ? "::before" : "", hover = `.${id}:is(:hover, :focus-visible)`;
  const lines = [
    `.${id} {`,
    `  width: ${width}px; max-width: 100%;`,
    ...(reset ? [`  --go: ${names}; transition: --go 0s 50ms allow-discrete;`, "}", `.${id}::before {`, `  content: ""; display: block;`] : []),
    `  aspect-ratio: ${width} / ${height};`,
    `  background: url("${url}") 0 0 / ${across ? `${count}00% 100%` : `100% ${count}00%`}; ${NOTE}`,
    `  animation: ${animation};`,
    `  animation-name: ${reset ? "var(--go)" : names};`,
    ...(extra ? ["  animation-composition: replace, add;"] : []),
    "}",
    `@keyframes ${id} { from { background-position: 0 0; } to { background-position: ${across ? "100% 0" : "0 100%"}; } }`,
    `@media (prefers-reduced-motion: reduce) { .${id}${player} { animation-play-state: paused; } }`,
    ...(reset ? [`${hover} { --go: none; transition: none; }`] : []),
    style === "freeze" ? `${hover} { animation: none; background-position: ${across ? `${at} 0` : `0 ${at}`}; }` : `${hover}${player} { ${reset ? `animation-name: ${names}; ` : ""}animation-play-state: ${onHover}; }`,
  ];
  return `<div class="${id}" tabindex="0" role="img" aria-label="${label}"></div>\n<style>\n${lines.map((l) => `  ${l}\n`).join("")}</style>`;
}

const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The page that goes in the zip next to the picture. It shows the effect, so it also proves the picture works. */
export function guide(code, picture) {
  const shown = escape(code).replace(`"${picture}"`, `"<mark>${picture}</mark>"`).replace(NOTE, `<em>${NOTE}</em>`);
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Zoomies: how to use</title>
<style>
  :root { color-scheme: light dark; --text: #1f2328; --muted: #57606a; --line: #d8dee4; --soft: #f6f8fa; --page: #fbf4f0; --accent: #cb440b; }
  @media (prefers-color-scheme: dark) { :root { --text: #f0f1f2; --muted: #b7bec7; --line: #3f444c; --soft: #292d33; --page: #16181c; } }
  body { margin: 0; padding: 40px 20px; background: var(--page); color: var(--text); font: 16px/1.55 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; letter-spacing: -.015em; }
  main { max-width: 640px; margin: 0 auto; }
  h1 { margin: 0; font-size: 28px; letter-spacing: -.03em; }
  h2 { margin: 32px 0 8px; font-size: 18px; }
  p { margin: 8px 0 0; color: var(--muted); }
  b { color: var(--text); }
  .g-demo { margin-top: 20px; padding: 28px 12px; display: grid; justify-items: center; border: 1px dashed var(--line); border-radius: 12px; }
  ol { margin: 0; padding-left: 22px; color: var(--muted); }
  li { margin-top: 4px; }
  .g-box { position: relative; margin-top: 14px; }
  pre { margin: 0; max-height: 300px; padding: 14px; overflow: auto; border: 1px solid var(--line); border-radius: 8px; background: var(--soft); color: var(--text); font: 12px/1.55 ui-monospace, Menlo, monospace; letter-spacing: 0; }
  mark { padding: 2px 0; border-radius: 3px; color: inherit; background: color-mix(in srgb, var(--accent) 25%, transparent); }
  em { color: var(--accent); font-style: normal; font-weight: 600; }
  button { position: absolute; top: 8px; right: 8px; height: 30px; padding: 0 12px; border: 1px solid var(--line); border-radius: 7px; background: var(--page); color: var(--text); font: inherit; font-size: 13px; cursor: pointer; }
  footer { margin-top: 36px; font-size: 13px; }
</style>
</head>
<body>
<main>
  <h1>Your Zoomies picture</h1>
  <p>Hover over it. On a phone, tap it.</p>
  <div class="g-demo">${code}</div>
  <h2>Put it on your site</h2>
  <ol>
    <li>Upload <b>${picture}</b> to your site.</li>
    <li>Paste this code where you want the picture.</li>
    <li>Change the highlighted path to where you uploaded it.</li>
  </ol>
  <div class="g-box">
    <pre><code id="g-code">${shown}</code></pre>
    <button type="button" id="g-copy">Copy code</button>
  </div>
  <p>Using it twice on one page? In the second copy, change every <b>zoomies</b> in the code to another word.</p>
  <footer>Made with Zoomies</footer>
</main>
<script>
  document.getElementById("g-copy").onclick = async (e) => {
    const code = document.getElementById("g-code");
    try { await navigator.clipboard.writeText(code.textContent); } catch { return getSelection().selectAllChildren(code); }
    e.target.textContent = "Copied";
    setTimeout(() => { e.target.textContent = "Copy code"; }, 1400);
  };
</script>
</body>
</html>
`;
}
