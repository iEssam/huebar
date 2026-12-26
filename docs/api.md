# API

## `createHuebar(options?)`

Starts the library and returns a `Huebar` instance. Use one instance per page. During server rendering it returns an instance whose methods do nothing.

`import 'huebar/auto'` starts one with default options and puts it on `window.huebar`.

The [light edition](#light-edition) is at the end of this page.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `auto` | `true` | Read colors from the page |
| `colors` | none | Colors to hold from the start, as in `set()` |
| `transition` | `240` ms, `ease-out`, `oklab` | A duration, `false`, or `{ duration, easing, space }` |
| `respectReducedMotion` | `true` | Change instantly when the visitor prefers reduced motion |
| `adjust` | none | `(color, edge) => color`, applied before painting |
| `probes` | `[0.1, 0.5, 0.9]` | Where to read along the top and bottom, as fractions of the width. The most common color wins. Side bars use seven fixed points |
| `probeOffset` | `2` | Distance from the edge to read, in px |
| `minCoverage` | `0.4` | Skip elements narrower than this share of the viewport. Buttons and cards more than 8px clear of both sides are always skipped |
| `media` | `true` | Read pixels from images, video and canvas |
| `mediaInterval` | `120` | Milliseconds between reads of a canvas or playing video. Slows to a quarter of this rate while the color holds still |
| `themeColor` | `true` | Maintain `<meta name="theme-color">` from the top color |
| `strips` | `'auto'` | Add the edge strips Safari 26+ reads. `'auto'` adds them in WebKit only |
| `stripFeather` | `0` | Show this many pixels of each strip, fading out |
| `overscroll` | `'auto'` | Fill the area past the end of the page with the bottom color. `'auto'` does so in Safari and other browsers on iPhone and iPad |
| `root` | `'auto'` | Which edge drives the `<html>` background. `'auto'` is `'bottom'` in Chrome on Android and off elsewhere |
| `cssVars` | `true` | Publish the `--huebar-*` variables |

`easing` takes `linear`, `ease`, `ease-in`, `ease-out`, `ease-in-out`, or a function from 0–1 to 0–1. `space` is `oklab` or `srgb`.

## Methods

**`set(colors, transition?)`** holds colors until you release them. `colors` is a CSS color for every edge, or any of `{ top, bottom, left, right }`. An edge you leave out is untouched. `'auto'` or `null` releases an edge. `'transparent'` lets the page show through (below). Throws a `TypeError` for an invalid color.

**`auto(edge?)`** releases one edge or all of them.

**`push(colors, transition?)`** adds a temporary layer above `set()` and detection. Returns a function that removes it. Layers can be removed in any order.

**`source(element, fn)`** supplies the color of an element. `fn` receives `{ edge, element, x, y }` and returns a CSS color, or `null` to use normal detection. Returns a function that removes it. Call `sample()` when the answer changes and nothing on the page does.

**`sample()`** reads the page now, synchronously.

**`refresh()`** forgets cached page colors and reads again. Use it after changing a stylesheet through the CSSOM, which raises no event.

**`configure(options)`** changes options at runtime.

**`on(type, listener)`** returns a function that unsubscribes.

| Event | When | Payload |
| --- | --- | --- |
| `change` | A target color changed, before its transition | `HuebarState` |
| `paint` | Colors were written, on each frame of a transition | `{ top, bottom }` |
| `viewport` | Toolbar, safe-area or keyboard geometry changed | `ViewportState` |

**`destroy()`** removes every element, style and listener, and restores the original root styles.

## Transparent bars

`'transparent'` works anywhere a color does: `colors`, `set()`, `push()`, `source()` and the `data-huebar` attributes. Any fully transparent color counts.

In Safari 26+ on iPhone the page then scrolls behind the bar, with only Safari's glass buttons on top. Other browsers can't do this, so they keep getting the page color, and so do the CSS variables. While a modal `<dialog>` is open, the bar takes the color of the sheet or backdrop as usual, then turns transparent again. Safari still colors the bar if your own page has a fixed or sticky element across that edge.

## Properties

**`state`** is `{ top, bottom, left, right }`. `left` and `right` are `null` unless Safari on iPhone has a bar beside the page, as on a closed iPhone Duo or in landscape. Each has:

- `color`: the target color, as `#rrggbb`
- `source`: `'auto'`, `'manual'` or `'layer'`
- `scheme`: `'dark'` when white text reads better on it, otherwise `'light'`
- `transparent`: `true` while the edge is set to `'transparent'`. `color` is then the page color behind the bar

**`viewport`** has `height`, `small`, `large`, `collapsed`, `dynamic`, `keyboard` and `safeArea`.

**`support`** describes the current browser: `browser`, `engine`, `platform`, `version`, `standalone`, `top`, `bottom`, `independent` and `notes`. Each edge has a `control` of `'live'`, `'initial'`, `'none'` or `'unknown'`. It is a best guess from the user agent, so use it for messages and not for logic. `detectSupport()` returns the same object without starting anything.

## Attributes

| Attribute | Effect |
| --- | --- |
| `data-huebar="<color>"` | Use this color for the element and everything in it |
| `data-huebar-top`, `-bottom`, `-left`, `-right` | The same, for one edge. They win over `data-huebar` |
| `data-huebar="transparent"` | Let the page show through the bar while this element is at the edge |
| `data-huebar="ignore"` | Look through the element |
| `data-huebar="auto"` | Return to detection inside a marked parent |

Elements with `pointer-events: none` are treated as backgrounds, beneath anything that responds to the pointer. They can be marked too. A mark on a modal `<dialog>` also covers its backdrop, so the whole edge takes that color.

The [Tailwind plugin](tailwind.md) has a class for each of these.

## Light edition

`import { createHuebar } from 'huebar/light'` takes two options: `colors`, and `transition` as a duration in ms or `false`. `import 'huebar/light/auto'` starts one on `window.huebar`.

It returns `set()`, `auto()`, `sample()`, `refresh()`, `destroy()` and `state`. They work as described above, for the top and bottom only. Each edge in `state` has `color`, `source` and `scheme`. The [README](../README.md#light-edition) lists what is left out.

A modal is not followed. Hold its colors while it is open:

```js
dialog.showModal()
bar.set({ bottom: '#fff' })
dialog.addEventListener('close', () => bar.auto(), { once: true })
```
