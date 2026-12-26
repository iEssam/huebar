# Tailwind CSS

The plugin adds utility classes that do what the `data-huebar` attributes do. It works with Tailwind 3 and 4, and with both editions of Huebar. You still need to start Huebar on the page.

**Tailwind 4**, in your CSS:

```css
@import "tailwindcss";
@plugin "huebar/tailwind";
```

**Tailwind 3**, in `tailwind.config.js`:

```js
module.exports = {
  plugins: [require('huebar/tailwind')],
}
```

## Color the bars

```html
<section class="bg-emerald-900 huebar-emerald-950">…</section>
<footer class="huebar-bottom-black dark:huebar-bottom-white">…</footer>
<header class="huebar-ignore">…</header>
```

| Class | Effect |
| --- | --- |
| `huebar-<color>` | Use this color for the element and everything in it |
| `huebar-top-<color>`, `-bottom-`, `-left-`, `-right-` | The same, for one edge. They win over `huebar-<color>` |
| `huebar-[#123456]`, `huebar-red-500/50` | Arbitrary colors and opacity |
| `huebar-transparent` | Let the page show through the bar. Full edition only |
| `huebar-ignore` | Look through the element |
| `huebar-auto` | Return to detection inside a marked parent |

`ignore`, `auto` and `transparent` also work for one edge, as in `huebar-top-ignore`. Any color in your theme works, and so do variants such as `dark:` and `md:`. A `data-huebar` attribute wins over a class.

## Use the bar colors and sizes

| Name | Value | Example |
| --- | --- | --- |
| `huebar-top`, `huebar-bottom` | Current target color of each bar | `bg-huebar-top` |
| `huebar-top-text`, `huebar-bottom-text` | Black or white, whichever is readable on it | `text-huebar-top-text` |
| `huebar-screen` | Visible height, or `100dvh` before Huebar starts | `h-huebar-screen` |
| `huebar-safe-top`, `-right`, `-bottom`, `-left` | Safe-area insets | `pb-huebar-safe-bottom` |
| `huebar-keyboard` | Height covered by the on-screen keyboard | `mb-huebar-keyboard` |

The light edition doesn't measure the toolbar, so there `huebar-screen` stays `100dvh`, the safe areas use the browser's own values, and `huebar-keyboard` is `0px`.
