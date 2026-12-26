# Huebar

Huebar keeps the browser's top and bottom bars the same color as your page. It reads the color at each edge of the viewport and updates the bars as people scroll, open modals, switch themes, change routes, or watch a canvas move.

- Colors the top and bottom bars separately where the browser allows it
- Works with any framework, or none
- Finds fixed gradients, `::before` and `::after` backdrops, and layers that ignore the pointer
- Fills the area past the end of the page in Safari on iPhone and iPad
- No dependencies: about 14 kB gzipped, or 8 kB for the [light edition](#light-edition)
- A [Tailwind CSS plugin](docs/tailwind.md) for versions 3 and 4
- TypeScript types included

```sh
npm install huebar
```

```js
import { createHuebar } from 'huebar'

const bar = createHuebar()
```

That is the whole setup for most pages. For a page without a build step:

```html
<script src="https://cdn.jsdelivr.net/npm/huebar"></script>
<script>const bar = Huebar.createHuebar()</script>
```

## Light edition

For a site of plain sections, gradients and themes, import a smaller build:

```js
import { createHuebar } from 'huebar/light'

const bar = createHuebar()
```

Or as a script tag:

```html
<script src="https://cdn.jsdelivr.net/npm/huebar/dist/huebar-light.global.js"></script>
```

| | Full | Light |
| --- | --- | --- |
| Gzipped | about 14 kB | about 8 kB |
| Sections, gradients, themes, route changes | Yes | Yes |
| Fixed backdrops on `<html>` and `<body>`, click-through layers | Yes | Yes |
| `::before` and `::after` on other elements | Yes | No |
| Safari past the page end | Yes | Yes, except over a fixed backdrop |
| `data-huebar` attributes and Tailwind classes | Yes | Yes |
| `set()`, `auto()`, `sample()`, `refresh()`, `state`, `destroy()` | Yes | Yes |
| Bar color and text color variables | Yes | Yes |
| Bottom bar in Chrome on Android | Yes | No |
| Modals, popovers, shadow roots, conic gradients | Yes | No |
| Images, video and canvas | Yes | No |
| Transparent bars, bars beside the page | Yes | No |
| `push()`, `source()`, `configure()`, events, toolbar and safe-area variables | Yes | No |

The shared names mean the same in both, so moving up only changes the import.

## What works where

No library can make every browser behave the same, because some bars can't be colored by a page at all. This is what each one allows:

| Browser | Top bar | Bottom bar |
| --- | --- | --- |
| Safari 26+ on iPhone | Yes | Yes, separately |
| Safari 26+ on iPhone Duo, closed | No top bar. The bar beside the page: yes | Yes, separately |
| Safari 26+ on iPhone Duo, open | Yes | No bottom bar |
| Safari 26+ on iPad | Until the first scroll or tap | No bottom bar |
| Safari 26+ on Mac | Until the first scroll or click | No bottom bar |
| Safari 15–18 | Yes | Not separately |
| Chrome on Android phones | In light mode, except near-white | Yes, separately |
| Samsung Internet | Yes | Unconfirmed |
| Installed web apps in Chrome or Edge | Yes | Android only |
| Home Screen apps on iOS 26+ | Status bar area only | No bottom bar |
| Firefox | No | No |
| Desktop tabs in Chrome and Edge | No | No |

Where a bar can't be colored, Huebar does nothing to it. The events and CSS variables still work, so you can color your own header with them.

Safari 26 blends the color with Liquid Glass, so expect a close tint and not an exact match. [Browser support](docs/browser-support.md) has the evidence and limits for each row, and says what has and hasn't been tested on real devices.

## Point it at the right color

Detection handles solid colors, translucent layers, gradients, fixed backdrops, images, video and canvas. When you want something else, say so in the markup:

```html
<section data-huebar="#0f3d2e">…</section>

<!-- Look straight through this element -->
<header data-huebar="ignore">…</header>

<!-- One edge only. CSS variables work. -->
<footer data-huebar-bottom="var(--ink)">…</footer>
```

## Take control

```js
bar.set('#101010')                     // hold both bars
bar.set({ top: '#fff' })               // hold one, leave the other
bar.set({ bottom: 'transparent' })     // let the page show through (Safari 26+ on iPhone)
bar.auto()                             // back to detection

const release = bar.push({ bottom: '#fff' })  // a temporary layer
release()

bar.on('change', ({ top, bottom }) => {
  console.log(top.color, top.scheme)   // '#0f3d2e', 'dark'
})

bar.destroy()                          // removes everything it added
```

Layers beat `set()`, and `set()` beats detection.

## Modals

Native `<dialog>` elements and popovers need no code. Huebar blends the backdrop over the page and lets a bottom sheet color the bottom bar. For a custom overlay that detection can't see, use `push()`.

## WebGL

A WebGL frame is cleared after it is shown, so read it in the same task as the draw:

```js
renderer.render(scene, camera)
if (frame++ % 8 === 0) bar.sample()
```

If you already know the color, skip the pixels:

```js
bar.source(canvas, ({ edge }) => (edge === 'top' ? sky : ground))
```

## Toolbars and safe areas

Huebar publishes these on `:root` and keeps them current as toolbars expand, collapse and rotate:

| Variable | Value |
| --- | --- |
| `--huebar-top`, `--huebar-bottom` | Current target color of each bar |
| `--huebar-top-text`, `--huebar-bottom-text` | `#000` or `#fff`, whichever is readable on it |
| `--huebar-height` | Visible height, in px |
| `--huebar-collapsed` | `0` with toolbars expanded, `1` with them collapsed |
| `--huebar-safe-top`, `-right`, `-bottom`, `-left` | Safe-area insets, in px |
| `--huebar-keyboard` | Height covered by the on-screen keyboard |

Safe areas are `0` unless your viewport tag includes `viewport-fit=cover`:

```html
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
```

## Avoid a flash on load

Huebar starts after your script loads. Set the first color in the HTML so the bars are right from the first paint:

```html
<meta name="theme-color" content="#0f3d2e">
<style>html { background: #0f3d2e }</style>
```

Leave that tag in place. Huebar adds its own ahead of it and removes it on `destroy()`.

## More

- [API reference](docs/api.md)
- [Tailwind CSS plugin](docs/tailwind.md)
- [Recipes for React, Vue, Next.js, GSAP and custom overlays](docs/recipes.md)
- [Browser support, evidence and limits](docs/browser-support.md)
- [How it works](docs/how-it-works.md)
- [Contributing](CONTRIBUTING.md)

MIT © [Essam Ateq](https://www.iessam.com)
