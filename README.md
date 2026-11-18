# Teleprompter

A simple teleprompter that runs in the browser. Paste a script, press Start, and read it off
your laptop screen while you record. Built for recording on a Mac when the desktop video editor
has no teleprompter of its own.

Live: https://farprima.github.io/teleprompter/

## Use

1. Paste or type the script (or open a `.txt` file). It is saved in the browser as you type.
2. Set the speed, font size, text width, reading line and countdown.
3. Press **Start** (or `Ctrl`/`Cmd` + `Enter`). After the countdown the text scrolls past the
   yellow reading line.

| Key | Action |
| --- | --- |
| `Space` or click | Play / pause |
| `Up` / `Down` | Faster / slower |
| `Left` / `Right` | Jump back / ahead three lines |
| Scroll or swipe | Move the text by hand |
| `+` / `-` | Bigger / smaller text |
| `M` | Mirror the text (for a beam-splitter glass) |
| `F` | Full screen |
| `R` | Back to the top |
| `Esc` | Back to the editor |

The controls and cursor hide while the text scrolls and come back when you move the mouse. The
screen is kept awake while the prompter is open (Screen Wake Lock, where the browser supports it).

Tip: place the browser window at the top of the screen, close to the camera, and set the reading
line high so your eyes stay near the lens.

## Develop

TypeScript and Vite, no framework.

```sh
npm install
npm run dev        # http://localhost:5173
npm run lint
npm test
npm run build      # static site in dist/
```

Every push to `main` is checked and deployed to GitHub Pages by `.github/workflows/pages.yml`.

## License

MIT
