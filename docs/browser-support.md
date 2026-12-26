# Browser support

The bars belong to the browser. A page can only leave hints, and each browser reads different ones. This page lists what is known, where it comes from, and what is not promised.

## How sure is this?

| Claim | Evidence |
| --- | --- |
| Safari 26+ edge rules | Read from WebKit's source at [`52009c01cc`](https://github.com/WebKit/WebKit/tree/52009c01cc593c04dfdb76d6c1a9adbdb4cfd0be) (December 2026) |
| Chrome on Android rules | Read from Chromium's source at [`c6fa7ec2d0`](https://github.com/chromium/chromium/tree/c6fa7ec2d01758cc8247ab1111557c31ece54258) (December 2026) |
| Safari 26+ on iPhone and iPad | Bar pixels compared with the page in the iOS Simulator: iPhone on 26.2 and 27.3, iPad on 27.3 (December 2026) |
| Safari on iPhone Duo | The same comparison on the 27.3 simulator: closed and open in both orientations, half open in one (December 2026) |
| Safari 26+ ignores `theme-color` | Developer reports, and seen in the 26.2 simulator. Apple hasn't documented it |
| Safari 15–18, Samsung Internet, Firefox | Published compatibility data |
| Huebar's detection and output | Automated tests in Chromium, on desktop and an emulated Pixel. CI also runs them in Firefox and Playwright's WebKit |

**The final bar colors have not been checked on physical devices.** They were checked by eye and by pixel in the iOS Simulator, but automated tests have no bars to look at. Shipped Safari can also differ from WebKit's main branch. If you see a mismatch on a device, please open an issue with the OS version and a screenshot.

## Safari 26 and later

Safari checks a point 4px in from the middle of each edge. It uses the first fixed or sticky element there that passes these tests, all in `LocalFrameView::fixedContainerEdges()`:

- It spans at least 90% of the edge.
- It is thicker than 10px.
- Its opacity is at least 0.1 and it isn't hidden.
- It has a `background-color`. With a gradient or image, Safari reads painted pixels the first time and then keeps that color for the same element.
- It has no `backdrop-filter`. With one, Safari reports no single color.

Behaviors that follow from the source:

- **Full-screen fixed elements stick.** If an element covers the whole viewport, Safari keeps the color it already had. A fixed canvas or stage alone can leave both bars on their first color.
- **With nothing fixed at an edge, the page shows through.** Only the glass buttons sit on top. `'transparent'` uses this by dropping one strip, and was checked on iPhone in the 26.2 and 27.3 simulators. At the very top of the page there is nothing behind the status bar, so it shows the `<html>` background. iPad is untested.
- **Updates need a repaint.** Safari looks again when a fixed element's own compositing layer repaints. A color changed inside a shared layer can be missed.
- **Modals freeze the colors.** With a `<dialog>` backdrop over the edge, Safari keeps the previous color.
- **iPad and Mac lock the top.** Once the visitor scrolls or interacts, the top color stops updating. Only iPhones are exempt. Without a strip, iPad Safari keeps tinting its bar from the page as it scrolls, so on a page with several colors the locked strip can match worse than Safari alone. Pass `strips: false` there if that matters more than the opening color.

Limits:

- Safari draws its buttons and address field in Liquid Glass over the color. On iPhone the area around them matched the hex value in the simulator. On iPad the whole bar is a close tint.
- iPad Safari has no bottom bar. The page reaches the screen edge.
- Turning off "Allow Website Tinting" didn't change the result on iPhone in the 27.3 simulator. Private Browsing is untested.

### Bars beside the page

Safari also reads the left and right edges. On iPhone, Huebar adds strips there whenever the page is narrower than the screen:

- **iPhone Duo, closed:** the clock and buttons sit in a bar on the right, or on the left when rotated. There is no top bar.
- **Other iPhones in landscape:** the empty gutters on both sides.

One bar runs past many sections, so it takes the color that covers most of that side. It can't be transparent, because no page lies beneath it. Pages without a `width=device-width` viewport are laid out wider than the screen, so their side bars are not detected.

An open or half-open Duo has one bar on top and none at the bottom. Its color is a close tint, as on iPad, but it kept following the page after a swipe. Safari sends the same user agent and screen size open and closed, so `support` can't tell the two apart and still reports the bottom as `live`.

## Safari 15 to 18

Safari takes one color from `theme-color`. It ignores values that make its controls hard to read. The bottom bar can't be set separately.

## Chrome on Android

Two mechanisms, which is why the edges can differ:

- **Top:** `theme-color`, in `TopUiThemeColorProvider`. In a normal tab it is ignored in dark mode, on tablets, in Incognito, and when it is lighter than 94%, which includes white. Installed apps are exempt from the dark mode, tablet and brightness rules.
- **Bottom:** the system navigation bar takes the page's background color, in `TabbedNavigationBarColorController`. Other browser UI at the bottom takes priority.

If the visitor moves the address bar to the bottom, `theme-color` goes with it.

To drive the bottom bar, Huebar writes the `<html>` background. It first copies your original color to `<body>`, so transparent sections look the same. Set `root: false` to turn this off. It can show in one case: if `<body>` is shorter than the viewport, the space below it takes the bar's color. `body { min-height: 100vh }` avoids that.

## Other Chromium browsers

Samsung Internet supports `theme-color`. How it colors its bottom bar isn't documented, so Huebar reports `unknown`. Edge and Opera on Android are treated like Chrome, though they can differ.

## Installed apps

- **Chrome and Edge:** `theme-color` colors the title bar or status bar while the app is open. The splash screen uses the manifest.
- **iOS Home Screen:** there are no browser bars. With the default status bar style, the area behind the clock still follows the top strip, live, in the 26.2 and 27.3 simulators. `support` reports `none` because it describes browser bars. Other values of `apple-mobile-web-app-status-bar-style` are untested.

## Past the ends of the page

Safari on iPhone lets people pull a page beyond its top and bottom. This was tested by holding a pull in the iOS 27.3 simulator:

- **Top:** Safari stretches the top bar's color over the space, so the strip is enough.
- **Bottom:** Safari shows the page's root background, which is often white under a dark footer. Huebar adds layers beneath the page that show the bottom color there. Your page's styles, size and scroll height don't change.

Nothing is added when the root background is a gradient or image, because that would hide it, when the bottom bar is transparent, or while a theme change is animating. Other browsers are left alone.

## Not possible

- Coloring bars in Firefox, or in desktop Chrome and Edge tabs
- Coloring the bars of Chrome, Firefox or in-app browsers on iOS, which draw their own around a WebKit view. They decide whether to follow the page
- Gradients in a bar. Each bar takes one flat color
- Choosing the color of the clock, icons or address text. The browser picks one for contrast

## What detection can't see

- **Elements with `pointer-events: none` that sit in front of other content.** The browser leaves them out of hit tests, so they are treated as backgrounds. Only the 500 elements nearest `<body>` are searched. Add `data-huebar` to one further down.
- **`::before` and `::after` that are not `fixed` or `absolute`**, or that are rotated or skewed.
- **CSS `url()` backgrounds.** Their pixels aren't readable, so the color beneath is used. Add `data-huebar`, or use an `<img>`.
- **Cross-origin images, video and canvas** without CORS headers. The background behind them is used.
- **Iframes.** Mark the `<iframe>` with a color.
- **Closed shadow roots.** Mark the host.
- **Filters, blend modes, masks and `clip-path`** don't affect the color that is read.
- **`background-size` and `background-position` on gradients.** Gradients are assumed to fill their box.
