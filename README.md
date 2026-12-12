# <img src="docs/icon.svg" width="26" alt="">&nbsp; Zoomies

Change the speed of a GIF or a video, and make it loop smoothly.

![The Zoomies editor: a cat kneading at 6x speed, with the settings on the right](docs/preview.png)

- Opens GIF, animated WebP, MP4, MOV and WebM
- Any speed from 0.5× to 10×, with a live preview
- Loops forever, plays once, or goes back and forth so there's no jump when it restarts
- Saves as GIF, WebP, MP4 or MOV, at any smaller size
- Keeps or removes a video's sound
- Works in the browser, on phones too. Your files are never uploaded
- No dependencies

## Run it locally

You need [Bun](https://bun.sh). There is nothing to install.

```bash
bun run dev    # http://localhost:5187
bun test
```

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

## Project structure

| Path | What it does |
| --- | --- |
| `public/app.js` | The page: settings, preview and saving |
| `public/convert.js` | Opens a file and makes the new one |
| `public/timeline.js` | Decides which frames to keep and for how long |
| `public/gif.js`, `webp.js`, `movie.js` | Read and write each kind of file |
| `public/pixels.js` | Finds what changed between two frames |
| `public/mov-sound.js` | Gets the sound out of MOV files for Safari |
| `dev.js` | The local server |

## License

[MIT](LICENSE)
