# Recipes

## React

```jsx
import { useEffect } from 'react'
import { createHuebar } from 'huebar'

export function Bars() {
  useEffect(() => {
    const bar = createHuebar()
    return () => bar.destroy()
  }, [])
  return null
}
```

Render `<Bars />` once, near the root. In the Next.js App Router, put `'use client'` at the top of the file and render it in `app/layout`. Route changes need no extra code.

## Vue

```js
import { onMounted, onUnmounted } from 'vue'
import { createHuebar } from 'huebar'

let bar
onMounted(() => (bar = createHuebar()))
onUnmounted(() => bar?.destroy())
```

## A custom overlay

An overlay with an opaque background that covers the edge is detected. If yours animates in, starts clipped, or uses `pointer-events: none`, hold the color while it is open:

```js
function openMenu() {
  const release = bar.push('#161618')
  menu.addEventListener('close', release, { once: true })
}
```

## A scene that sets its own background

Scroll-driven scenes often write one color to a fixed element with `pointer-events: none`. Hand it over directly:

```js
bar.source(world, () => world.style.backgroundColor)
```

Changes to `style` are noticed, so there is nothing to call per frame.

## GSAP and scroll-driven animation

Detection reads whatever is on screen, so tweens of `background-color` work as they are. For a tween that already runs every frame, turn Huebar's own transition off so the two don't chase each other:

```js
createHuebar({ transition: false })
```

## Let the page scroll behind the bottom bar

A sticky header colors the top bar, and the page shows through behind Safari's glass buttons at the bottom:

```js
createHuebar({ colors: { bottom: 'transparent' } })
```

To do it for one part of the page only, mark that part. The rest keeps its solid bar:

```html
<article data-huebar-bottom="transparent">…</article>
```

This needs Safari 26 or later on iPhone. Elsewhere the bar takes the page color as usual.

## Darken the bars slightly

```js
createHuebar({ adjust: (color) => `color-mix(in oklab, ${color}, black 8%)` })
```

## Color your own header where the browser won't

```css
.app-header {
  background: var(--huebar-top);
  color: var(--huebar-top-text);
  transition: background-color 0.24s, color 0.24s;
}
```

Add `data-huebar="ignore"` to that header, or it will read its own color back.

## A panel that fits between the toolbars

```css
.panel {
  height: var(--huebar-height, 100dvh);
  padding-bottom: var(--huebar-safe-bottom);
}
```

For something pinned to the bottom in Chrome on Android, use `bottom: env(safe-area-inset-bottom)`, as [Chrome's edge-to-edge guide](https://developer.chrome.com/docs/css-ui/edge-to-edge) recommends. The browser can then move it without a layout.

## A decorative layer that shouldn't count

Click-through layers and pseudo-element backdrops are read like any other background. To keep one out, such as a faint noise texture:

```html
<div class="noise" data-huebar="ignore"></div>
```

A pseudo-element can't carry an attribute. Move it to an element of its own, or mark the area it covers with the color you want.
