# How it works

```
scroll, resize, DOM changes, CSS transitions, theme, sample()
        │
     Sampler        what color is at each edge?
        │
  push() › set() › detected
        │
      Tween         one per edge, retargets without a jump
        │
  ┌─────┼──────────┬───────────────┐
strips  theme-color  <html> background  CSS variables
Safari  Android top, Android bottom     everywhere
26+     Safari 15–18
```

## Reading the page

For each edge, Huebar takes the stack of elements at three points, or seven down a side, and composites them from the top down: marks and source functions, media pixels, gradients, background colors and opacity, stopping once the result is opaque. The color most points agree on wins.

Gradients are calculated from their computed CSS, not painted and read back. Pixels are only read from images, video and canvas.

A modal makes the page behind it inert, which can hide it from hit tests. Huebar remembers the scene from before the modal opened and blends the backdrop over that.

## When it runs

Everything is event-driven. Scrolling reads at most once per frame, and DOM changes at most every 60ms. A canvas or playing video at an edge is read on a timer, because pixels raise no events. When nothing changes, no frames are requested, and a test enforces that.

`npm run bench` measures the cost of reading both edges on a page with about 4,000 elements.

## The Safari strips

Fixed 12px strips sit at the top and bottom, and at the sides while Safari has bars there. Each one exists to pass a specific check in WebKit:

| Property | Why |
| --- | --- |
| `height: 12px` | WebKit skips anything 10px or thinner |
| `background-color` | Read straight from CSS, with no pixel sampling |
| A transparent mask | Hides the strip from people. WebKit ignores masks here, but skips low `opacity` |
| `will-change: transform` | Gives it a layer, so a color change triggers a new reading |
| `popover="manual"` during a modal | Puts it above the backdrop, which would otherwise freeze the color |

A transparent edge has its strip taken out of layout. With nothing fixed there to read, Safari lets the page show through.

After each transition the strips are removed from layout and put back in one step. WebKit reads the edges again whenever a fixed element is added, so this catches any frame it skipped.

## Where the idea came from

The library grew out of [iessam.com](https://www.iessam.com), which solved parts of this by hand:

- `cinema/core/surface.js` keeps the root background and `theme-color` in step, watches each dialog's `open` attribute, and applies modal colors in one step because Safari missed gradual changes. That symptom fits WebKit's repaint rule above.
- `cinema/styles/style.css` adds fixed 16px strips in iOS, because a full-screen canvas alone left both bars on the opening color. That matches WebKit's rule for viewport-sized elements.
- `new/js/app.js` finds the section behind the bottom toolbar on scroll and passes its color to the root background.

Huebar shares no code with the site. It replaces the hand-written color tables with detection, and drives each edge separately.
