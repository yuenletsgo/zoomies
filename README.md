# <img src="docs/icon.svg" width="26" alt="">&nbsp; Zoomies

Change the speed of a GIF or a video, make it smaller, or give it a hover effect for your site.

![The Zoomies editor: a cat kneading at 6x speed, with the settings on the right](docs/preview.png)

- Opens GIF, animated WebP, MP4, MOV and WebM
- Any speed from 0.5× to 10×, with a live preview
- Loops forever, plays once, or goes back and forth so there's no jump when it restarts
- Saves as GIF, WebP, MP4 or MOV
- Keeps or removes a video's sound
- Compresses files with one slider, and shows the result before you save
- Hover effects for your own site: speed up, wake up or freeze when someone hovers (or taps, on phones). Downloads as a zip: the picture, and a page that shows the effect and how to put it on a site
- Works in the browser, on phones too. Your files are never uploaded (the live site only counts visits with Google Analytics)
- No dependencies

## Run it locally

You need [Bun](https://bun.sh). There is nothing to install.

```bash
bun run dev    # http://localhost:5187
bun test
```

## Hover effects

A GIF can't change speed while it plays. So Zoomies puts every frame in one picture and gives you a short piece of HTML
and CSS that flips through it with `steps()`. No JavaScript. Changing the duration on hover would make it jump to another
frame, so a second copy of the animation adds the extra speed, and `animation-composition: add` sums the two.
That needs a browser from 2023 or later. In older ones, "Zoomies" stays still until you hover.

1. Open a file and pick **Hover effect**.
2. Download the picture and put it on your site.
3. Paste the code where you want it and change the highlighted path to where the picture is.

When the mouse leaves, it goes back to the first frame, or stays where it is if you turn off **Reset on leave**. Browsers from before 2025
may stay where they are either way.

On phones a tap starts the effect. On iPhones it goes on until you tap a link or another button.

It suits short loops. One picture only has room for so many frames, so a long clip loses some and looks choppy. For
people who turned on reduced motion, the picture stays still at first.

## Good to know

- **Speeding up skips frames.** Browsers slow down GIF and WebP frames of 10 ms or less, so Zoomies keeps every frame at
  20 ms or more and leaves some out instead. That also makes the file smaller.
- **Sound changes pitch** with the speed, like a tape. Only MP4 and MOV can have sound.
- **Videos don't store how they loop.** The app that plays them decides. Back and forth always works, because the
  backward part is in the file.
- **Very large GIFs are made smaller**, because every frame has to fit in memory.
- Videos are read at 30 frames a second, so a 60 fps video loses every other frame.

| | Chrome | Safari, iPhone | Firefox |
| --- | --- | --- | --- |
| GIF, WebP | Yes | Yes, WebP files are bigger | Should work, not tested |
| MP4, MOV | Yes | Yes, from version 16.4 | Should work on computers, not tested |
| Sound | Yes | Yes, from version 26 | No |

## CodePen demo

`codepen/` holds the pieces of a live demo for CodePen: paste `pen.html`, `pen.css` and `pen.js` into the three panels. The picture, `ball.webp`, is a rolling ball with 24 frames, stacked top to bottom.

## Host your own

<details>
<summary>Deploy to Cloudflare Workers (free)</summary>

1. Fork this repository.
2. In Cloudflare, go to **Workers & Pages > Create application**, connect GitHub, and choose your fork.
3. Name it `zoomies`, keep the other settings as they are, and deploy.

</details>

## Project structure

| Path | What it does |
| --- | --- |
| `public/app.js` | The page: settings, preview and saving |
| `public/convert.js` | Opens a file and makes the new one |
| `public/hover.js` | Writes the code for hover effects |
| `public/timeline.js` | Decides which frames to keep and for how long |
| `public/gif.js`, `webp.js`, `movie.js` | Read and write each kind of file |
| `public/pixels.js` | Finds what changed between two frames |
| `public/mov-sound.js` | Gets the sound out of MOV files for Safari |
| `dev.js` | The local server |

## License

[MIT](LICENSE)
