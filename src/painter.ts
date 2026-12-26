import { CLEAR, parseColor, resolveColor, toHex } from './color.js';
import type { Edge, RGBA } from './types.js';

export const EDGES: readonly Edge[] = ['top', 'bottom', 'left', 'right'];

/** Whether an edge runs down the side of the page. */
export const beside = (edge: Edge) => edge === 'left' || edge === 'right';

/**
 * WebKit skips fixed elements 10px or thinner and reads 4px in from the edge,
 * so 12px is the smallest comfortable strip.
 */
export const STRIP = 12;

const css = (el: HTMLElement, styles: Record<string, string>) => {
  for (const name in styles) el.style.setProperty(name, styles[name]!, 'important');
};

/** `<meta name="theme-color">` for Chrome on Android, installed apps, Samsung and Safari 15–18. */
export class ThemeColor {
  private meta: HTMLMetaElement | null = null;
  private value = '';

  write(color: string) {
    if (!this.meta) {
      this.meta = document.createElement('meta');
      this.meta.name = 'theme-color';
      this.meta.setAttribute('data-huebar-ui', '');
    }
    if (color !== this.value) this.meta.content = this.value = color;
    // Browsers use the first matching tag, so ours goes ahead of any static
    // or media-specific ones. Client routers may also replace the head.
    if (!this.meta.isConnected) document.head?.prepend(this.meta);
  }

  destroy() {
    this.meta?.remove();
    this.meta = null;
    this.value = '';
  }
}

/** Fixed strips at each edge, which Safari 26+ reads for its bars. */
export class Strips {
  readonly host = document.createElement('div');
  private strips = {} as Record<Edge, HTMLElement>;
  private colors: Partial<Record<Edge, string>> = {};
  private raised = false;

  constructor(feather: number) {
    this.host.setAttribute('data-huebar-ui', '');
    this.host.setAttribute('aria-hidden', 'true');
    css(this.host, {
      // Also clears the browser's own popover styles, for raise().
      all: 'initial',
      display: 'block',
      position: 'fixed',
      top: '0',
      left: '0',
      width: '0',
      height: '0',
      'pointer-events': 'none',
      'z-index': '2147483647',
    });
    for (const edge of EDGES) {
      const strip = document.createElement('div');
      const side = beside(edge);
      strip.setAttribute('data-huebar-strip', edge);
      css(strip, {
        all: 'initial',
        display: 'block',
        position: 'fixed',
        [edge]: '0',
        [side ? 'top' : 'left']: '0',
        [side ? 'height' : 'width']: '100%',
        [side ? 'width' : 'height']: `${STRIP}px`,
        'pointer-events': 'none',
        // Its own compositing layer: WebKit re-reads the edges when a fixed
        // layer repaints, not when a color changes inside a shared one.
        'will-change': 'transform',
      });
      this.strips[edge] = strip;
      this.host.append(strip);
    }
    this.feather(feather);
    this.attach();
  }

  /**
   * The mask hides the strip from people. WebKit takes the color from the
   * computed background, so a hidden strip still counts. `opacity` would not work.
   */
  feather(px: number) {
    for (const edge of EDGES) {
      const direction = edge === 'top' ? 'to bottom' : 'to top';
      const mask = px > 0 && !beside(edge)
        ? `linear-gradient(${direction}, #000, transparent ${Math.min(px, STRIP)}px)`
        : 'linear-gradient(transparent, transparent)';
      css(this.strips[edge], { '-webkit-mask-image': mask, 'mask-image': mask });
    }
  }

  /** With no strip to read, Safari lets the page show through that bar. */
  clear(edge: Edge, clear: boolean) {
    css(this.strips[edge], { display: clear ? 'none' : 'block' });
  }

  write(edge: Edge, color: string) {
    this.attach();
    if (this.colors[edge] !== color) css(this.strips[edge], { 'background-color': (this.colors[edge] = color) });
  }

  /** Ask WebKit to read again after a transition, in case it skipped a frame. */
  commit() {
    if (this.raised) return;
    css(this.host, { display: 'none' });
    void this.host.offsetHeight;
    css(this.host, { display: 'block' });
  }

  /**
   * WebKit keeps the old colors while a modal's backdrop covers the strips.
   * As a manual popover the strips sit above the backdrop and stay readable.
   */
  raise() {
    if (!this.host.showPopover) return;
    this.lower();
    this.attach();
    this.host.setAttribute('popover', 'manual');
    try {
      this.host.showPopover();
      this.raised = true;
    } catch {
      this.host.removeAttribute('popover');
    }
  }

  lower() {
    if (!this.host.hasAttribute('popover')) return;
    this.raised = false;
    this.host.removeAttribute('popover'); // Also closes it.
  }

  private attach() {
    if (!this.host.isConnected) document.documentElement.append(this.host);
  }

  destroy() {
    this.host.remove();
  }
}

interface Base {
  html: RGBA;
  body: RGBA;
  htmlImage: string;
  bodyImage: string;
  canvas: RGBA;
}

type Saved = [HTMLElement, property: string, value: string, priority: string];

/**
 * The page's root background. Chrome on Android uses it for the system
 * navigation bar. Writing it must not recolor the page, so the original
 * color is pinned to `<body>` while the root is borrowed.
 */
export class Root {
  private known: Base | null = null;
  private saved: Saved[] = [];
  private color: string | null = null;

  /** The page's own canvas colors, read without this library's changes. */
  base = (): Base => {
    if (this.known) return this.known;
    const html = document.documentElement;
    const body = document.body as HTMLElement | null;
    const borrowed = this.color;
    this.restore();

    // A CSS transition would otherwise report the borrowed color here.
    const pause = [html, body].filter((el): el is HTMLElement => !!el);
    const before = pause.map((el): Saved => save(el, 'transition'));
    if (borrowed) for (const el of pause) css(el, { transition: 'none' });
    const htmlStyle = getComputedStyle(html);
    const bodyStyle = body && getComputedStyle(body);
    const known: Base = {
      html: parseColor(htmlStyle.backgroundColor) ?? CLEAR,
      body: (bodyStyle && parseColor(bodyStyle.backgroundColor)) ?? CLEAR,
      htmlImage: htmlStyle.backgroundImage,
      bodyImage: bodyStyle?.backgroundImage ?? 'none',
      canvas: resolveColor('Canvas') ?? [1, 1, 1, 1],
    };
    this.known = known;
    if (borrowed) this.write(borrowed);
    if (borrowed) void html.offsetHeight;
    before.forEach(undo);
    return known;
  };

  forget() {
    this.known = null;
  }

  write(color: string) {
    const base = this.base();
    const html = document.documentElement;
    const body = document.body as HTMLElement | null;
    if (!this.saved.length) {
      this.saved.push(save(html, 'background-color'));
      if (body) {
        this.saved.push(save(body, 'background-color'), save(body, 'isolation'));
        const fill = base.body[3] > 0 ? null : base.html[3] > 0 ? base.html : base.canvas;
        // A background image on the root still shows through a clear body.
        if (fill && base.htmlImage === 'none' && base.bodyImage === 'none') {
          css(body, { 'background-color': toHex(fill) });
        }
        // Keep negative z-index children above the body's own background.
        css(body, { isolation: 'isolate' });
      }
    }
    if (this.color !== color) css(html, { 'background-color': color });
    this.color = color;
  }

  restore() {
    for (const entry of this.saved.reverse()) undo(entry);
    this.saved = [];
    this.color = null;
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
