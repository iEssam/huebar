import { CLEAR, over, parseColor, resolveColor, toHex } from './color.js';
import { beside, css, EDGES, UI } from './dom.js';
import type { Base } from './sampler.js';
import type { Edge } from './types.js';

/**
 * WebKit skips fixed elements 10px or thinner and reads 4px in from the edge,
 * so 12px is the smallest comfortable strip.
 */
export const STRIP = 12;

/** Fixed, untouchable, and free of the page's and the browser's own styles. */
const LAYER = { all: 'initial', display: 'block', position: 'fixed', 'pointer-events': 'none' };

/** `<meta name="theme-color">` for Chrome on Android, installed apps, Samsung and Safari 15–18. */
export class ThemeColor {
  private _meta: HTMLMetaElement | null = null;

  _write(color: string) {
    if (!this._meta) {
      this._meta = document.createElement('meta');
      this._meta.name = 'theme-color';
      this._meta.setAttribute(UI, '');
    }
    if (color !== this._meta.content) this._meta.content = color;
    // Browsers use the first matching tag, so ours goes ahead of any static
    // or media-specific ones. Client routers may also replace the head.
    if (!this._meta.isConnected) document.head?.prepend(this._meta);
  }

  _destroy() {
    this._meta?.remove();
    this._meta = null;
  }
}

/** The light edition has no bars beside the page. */
const USED = __LIGHT__ ? EDGES.slice(0, 2) : EDGES;

/** Fixed strips at each edge, which Safari 26+ reads for its bars. */
export class Strips {
  readonly _host = document.createElement('div');
  private _strips = {} as Record<Edge, HTMLElement>;
  private _colors: Partial<Record<Edge, string>> = {};
  private _hidden: Partial<Record<Edge, boolean>> = {};
  private _raised = false;

  constructor(feather: number) {
    this._host.setAttribute(UI, '');
    this._host.setAttribute('aria-hidden', 'true');
    css(this._host, {
      ...LAYER,
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      'z-index': '2147483647',
    });
    for (const edge of USED) {
      const strip = document.createElement('div');
      const side = beside(edge);
      strip.setAttribute('data-huebar-strip', edge);
      css(strip, {
        ...LAYER,
        [edge]: '0',
        [side ? 'top' : 'left']: '0',
        [side ? 'height' : 'width']: '100%',
        [side ? 'width' : 'height']: `${STRIP}px`,
        // Its own compositing layer: WebKit re-reads the edges when a fixed
        // layer repaints, not when a color changes inside a shared one.
        'will-change': 'transform',
      });
      this._strips[edge] = strip;
      this._host.append(strip);
    }
    this._feather(feather);
    this._attach();
  }

  /**
   * The mask hides the strip from people. WebKit takes the color from the
   * computed background, so a hidden strip still counts. `opacity` would not work.
   */
  _feather(px: number) {
    for (const edge of USED) {
      const mask = !__LIGHT__ && px > 0 && !beside(edge)
        ? `linear-gradient(to ${edge === 'top' ? 'bottom' : 'top'}, #000, transparent ${Math.min(px, STRIP)}px)`
        : 'linear-gradient(transparent, transparent)';
      css(this._strips[edge], { '-webkit-mask-image': mask, 'mask-image': mask });
    }
  }

  /** With no strip to read, Safari lets the page show through that bar. */
  _clear(edge: Edge, clear: boolean) {
    if (__LIGHT__) return;
    if (this._hidden[edge] === clear) return;
    this._hidden[edge] = clear;
    css(this._strips[edge], { display: clear ? 'none' : 'block' });
  }

  _write(edge: Edge, color: string) {
    this._attach();
    if (this._colors[edge] !== color) css(this._strips[edge], { 'background-color': (this._colors[edge] = color) });
  }

  /** Ask WebKit to read again after a transition, in case it skipped a frame. */
  _commit() {
    if (this._raised) return;
    css(this._host, { display: 'none' });
    void this._host.offsetHeight;
    css(this._host, { display: 'block' });
  }

  /**
   * WebKit keeps the old colors while a modal's backdrop covers the strips.
   * As a manual popover the strips sit above the backdrop and stay readable.
   */
  _raise() {
    if (__LIGHT__) return;
    this._lower();
    this._attach();
    this._host.setAttribute('popover', 'manual');
    try {
      this._host.showPopover();
      this._raised = true;
    } catch { // Not supported, or not allowed right now.
      this._host.removeAttribute('popover');
    }
  }

  _lower() {
    if (__LIGHT__) return;
    if (!this._host.hasAttribute('popover')) return;
    this._raised = false;
    this._host.removeAttribute('popover'); // Also closes it.
  }

  private _attach() {
    if (!this._host.isConnected) document.documentElement.append(this._host);
  }

  _destroy() {
    this._host.remove();
  }
}

/**
 * The area Safari on iPhone and iPad shows when a visitor pulls past the end of
 * the page. Safari fills it from the page's own background, which must not
 * change, so this uses two layers beneath everything instead. In-page layers
 * are clipped to the page and fixed ones are not: a fixed layer holds the color,
 * and an in-page layer in the page's own background hides it until the pull.
 * Nothing is needed at the top, where Safari stretches the top bar's color.
 */
export class PageEnd {
  private _parts: HTMLElement[] = [];
  private _shown = '';

  /** `lift` is for a fixed background, which would otherwise cover the color. */
  _show(color: string, canvas: string, end: number, lift: { z: number; height: number } | null) {
    const key = `${color}|${canvas}|${end}|${innerHeight}|${lift?.z}|${lift?.height}`;
    if (key === this._shown && this._parts[0]!.isConnected) return;
    this._shown = key;
    if (!this._parts.length) {
      this._parts = (__LIGHT__ ? [0, 1] : [0, 1, 2]).map(() => {
        const el = document.createElement('div');
        el.setAttribute(UI, '');
        el.setAttribute('aria-hidden', 'true');
        css(el, { ...LAYER, left: '0', width: '100%', 'z-index': '-2147483648' });
        return el;
      });
    }
    const [fill, cover, front] = this._parts as [HTMLElement, HTMLElement, HTMLElement]; // No `front` in the light edition.
    if (!fill.isConnected) document.documentElement.append(...this._parts);
    css(fill, { bottom: '0', height: '50%', 'background-color': color });
    // A shadow covers the screen without adding to the page's scroll height.
    // WebKit keeps the prefixed property apart, and `all: initial` lets it win.
    const shadow = `0 0 0 ${2 * innerHeight}px ${canvas}`;
    css(cover, { position: 'absolute', top: `${end}px`, height: '0', '-webkit-box-shadow': shadow, 'box-shadow': shadow });
    if (!__LIGHT__) css(front, {
      display: lift?.height ? 'block' : 'none',
      bottom: '0',
      // The overlap hides rounding, and a finger moving faster than one frame.
      height: `${(lift?.height ?? 0) + 8}px`,
      'z-index': `${lift?.z ?? 0}`,
      'background-color': color,
    });
  }

  _hide() {
    if (!this._shown) return;
    this._shown = '';
    for (const el of this._parts) el.remove();
  }
}

/** The color of the page canvas, or `null` when it has an image to show. */
export function canvasColor(base: Base): string | null {
  const own = base._html[3] > 0 || base._htmlImage !== 'none';
  if ((own ? base._htmlImage : base._bodyImage) !== 'none') return null;
  return toHex(over(own ? base._html : base._body, base._canvas));
}

type Saved = [HTMLElement, property: string, value: string, priority: string];

/**
 * The page's root background. Chrome on Android uses it for the system
 * navigation bar. Writing it must not recolor the page, so the original
 * color is pinned to `<body>` while the root is borrowed.
 */
export class Root {
  private _known: Base | null = null;
  private _saved: Saved[] = [];
  private _color: string | null = null;

  /** The page's own canvas colors, read without this library's changes. */
  _base = (): Base => {
    if (this._known) return this._known;
    const html = document.documentElement;
    const body = document.body as HTMLElement | null;
    const borrowed = this._color;
    this._restore();

    // A CSS transition would otherwise report the borrowed color here.
    const pause = __LIGHT__ ? [] : [html, body].filter((el): el is HTMLElement => !!el);
    const before = pause.map((el): Saved => save(el, 'transition'));
    if (!__LIGHT__ && borrowed) for (const el of pause) css(el, { transition: 'none' });
    const htmlStyle = getComputedStyle(html);
    const bodyStyle = body && getComputedStyle(body);
    const known: Base = {
      _html: parseColor(htmlStyle.backgroundColor) ?? CLEAR,
      _body: (bodyStyle && parseColor(bodyStyle.backgroundColor)) ?? CLEAR,
      _htmlImage: htmlStyle.backgroundImage,
      _bodyImage: bodyStyle?.backgroundImage ?? 'none',
      _htmlFixed: htmlStyle.backgroundAttachment === 'fixed',
      _bodyFixed: bodyStyle?.backgroundAttachment === 'fixed',
      _canvas: resolveColor('Canvas') ?? [1, 1, 1, 1],
    };
    this._known = known;
    if (!__LIGHT__) {
      if (borrowed) this._write(borrowed);
      if (borrowed) void html.offsetHeight;
      before.forEach(undo);
    }
    return known;
  };

  _forget() {
    this._known = null;
  }

  _write(color: string) {
    if (__LIGHT__) return;
    const base = this._base();
    const html = document.documentElement;
    const body = document.body as HTMLElement | null;
    if (!this._saved.length) {
      this._saved.push(save(html, 'background-color'));
      if (body) {
        this._saved.push(save(body, 'background-color'), save(body, 'isolation'));
        const fill = base._body[3] > 0 ? null : base._html[3] > 0 ? base._html : base._canvas;
        // A background image on the root still shows through a clear body.
        if (fill && base._htmlImage === 'none' && base._bodyImage === 'none') {
          css(body, { 'background-color': toHex(fill) });
        }
        // Keep negative z-index children above the body's own background.
        css(body, { isolation: 'isolate' });
      }
    }
    if (this._color !== color) css(html, { 'background-color': color });
    this._color = color;
  }

  _restore() {
    if (__LIGHT__) return;
    for (const entry of this._saved.reverse()) undo(entry);
    this._saved = [];
    this._color = null;
  }
}

const save = (el: HTMLElement, property: string): Saved => [
  el,
  property,
  el.style.getPropertyValue(property),
  el.style.getPropertyPriority(property),
];

function undo([el, property, value, priority]: Saved) {
  if (value) el.style.setProperty(property, value, priority);
  else el.style.removeProperty(property);
}
