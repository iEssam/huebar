# Changelog

## 0.2.0

Added

- Fixed and absolute `::before` and `::after` backgrounds are detected, on `<html>`, `<body>` and ordinary elements, in the order the browser paints them.
- Backgrounds with `pointer-events: none` are detected without a `data-huebar` attribute.
- `background-attachment: fixed` gradients are read at the right point. Safari on iPhone and iPad scrolls them, so they are read that way there.
- Safari on iPhone and iPad shows the bottom color, and not a bare background, when someone pulls past the end of the page. The new `overscroll` option turns this off.
- `huebar/light`, a smaller edition for simpler sites.
- `huebar/tailwind`, a plugin for Tailwind CSS 3 and 4.

Changed

- Scrolling reads far fewer styles from the page, because everything learned about an element is shared within a frame. Scrolling inside an element that is not at an edge is ignored.
- When `<html>` and `<body>` both have a background, the body's now counts only where the body is.
- The full build is about 1.4 kB larger gzipped.

## 0.1.1

Corrected the author name. The library is unchanged.

## 0.1.0

First release.
