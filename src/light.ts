import { readTransition, Tween } from './animate.js';
import { resolveColor, schemeOf, toHex } from './color.js';
import { isOurs, UI } from './dom.js';
import { canvasColor, PageEnd, Root, Strips, ThemeColor } from './painter.js';
import { ATTRIBUTES, Sampler } from './sampler.js';
import type { BarColors, RGBA } from './types.js';

type Side = 'top' | 'bottom';
const SIDES: readonly Side[] = ['top', 'bottom'];

/** DOM changes that are not scrolling are read at most this often, in ms. */
const DELAY = 60;
/** How long a CSS transition may keep moving the page's colors. */
const MAX_BUSY = 3000;

export interface LightOptions {
  /** Colors to hold from the start, overriding detection. */
  colors?: LightColors;
  /** Fade duration in ms, or `false` for none. Default `240`. */
  transition?: number | false;
}

export type LightColors = string | Partial<Record<Side, string | null>>;

export interface LightState {
  /** The color this edge is at, or moving to, as `#rrggbb`. */
  color: string;
  source: 'auto' | 'manual';
  /** Whether light or dark text is readable on it. */
  scheme: 'light' | 'dark';
}

export interface LightHuebar {
  /** Hold colors. Pass `'auto'` or `null` for an edge to release it. */
  set(colors: LightColors, transition?: number | false): void;
  /** Release every edge, or one, back to detection. */
  auto(edge?: Side): void;
  /** Read the page now, synchronously. */
  sample(): void;
  /** Forget cached page colors and read again. */
  refresh(): void;
  readonly state: Record<Side, LightState>;
  /** Remove every listener, element and style this instance added. */
  destroy(): void;
}

class Light implements LightHuebar {
  private _manual: Partial<Record<Side, string>> = {};
  private _detected: Partial<Record<Side, RGBA>> = {};
  private _tweens = { top: new Tween(), bottom: new Tween() };
  private _sampler = new Sampler();
  private _root = new Root();
  private _theme = new ThemeColor();
  private _strips: Strips | null = null;
  private _end: PageEnd | null = null;
  private _vars = document.createElement('style');
  private _abort = new AbortController();
  private _observer = new MutationObserver((records) => this._mutated(records));
  private _frame = 0;
  private _timer = 0;
  private _busy = 0;
  private _dirty = false;
  /** Set by the first touch or scroll. Nobody can pull a page before that. */
  private _awake = false;
  private _still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(private _options: LightOptions) {
    const { userAgent, maxTouchPoints } = navigator;
    const webkit = CSS.supports('font', '-apple-system-body') || (/AppleWebKit\//.test(userAgent) && !/Chrome\//.test(userAgent));
    this._vars.setAttribute(UI, '');
    document.documentElement.append(this._vars);
    if (webkit) {
      this._strips = new Strips(0);
      if (/iP(?:hone|ad|od)/.test(userAgent) || (/Mac/.test(userAgent) && maxTouchPoints > 1)) {
        this._end = new PageEnd();
        this._sampler._ignoreFixed = true;
      }
    }
    this._sampler._base = this._root._base;
    this._sampler._options = { probes: [0.1, 0.5, 0.9], probeOffset: 2, minCoverage: 0.4, media: false, mediaInterval: 0 };
    this._listen();
    this._read(true);
    this.set(_options.colors ?? {}, false);
  }

  set(colors: BarColors, transition?: number | false) {
    const wide = typeof colors === 'string' ? { top: colors, bottom: colors } : colors;
    for (const side of SIDES) {
      const value = wide[side];
      if (value && value !== 'auto' && !resolveColor(value)) throw new TypeError(`huebar: "${value}" is not a CSS color`);
    }
    for (const side of SIDES) {
      const value = wide[side];
      if (value === null || value === 'auto') delete this._manual[side];
      else if (value) this._manual[side] = value;
    }
    this._read();
    this._update(transition);
  }

  auto(edge?: Side) {
    this.set(edge ? { [edge]: null } : 'auto');
  }

  sample() {
    if (this._abort.signal.aborted) return;
    this._mutated(this._observer.takeRecords()); // Changes made just before this call.
    this._read(true);
    this._update();
  }

  refresh() {
    this._sampler._forget();
    this._root._forget();
    this.sample();
  }

  get state() {
    const read = (side: Side): LightState => {
      const color = this._tweens[side].target!;
      return { color: toHex(color), source: this._manual[side] ? 'manual' : 'auto', scheme: schemeOf(color) };
    };
    return { top: read('top'), bottom: read('bottom') };
  }

  destroy() {
    this._abort.abort();
    this._observer.disconnect();
    cancelAnimationFrame(this._frame);
    clearTimeout(this._timer);
    this._theme._destroy();
    this._strips?._destroy();
    this._end?._hide();
    this._vars.remove();
  }

  private _read(force = false) {
    this._dirty = false;
    const now = performance.now();
    if (now < this._busy) this._root._forget();
    this._sampler._begin(now, force);
    const past = scrollY - this._limit();
    for (const side of SIDES) {
      // There is no page to read beyond its ends, so keep the last color.
      if (this._detected[side] && (side === 'top' ? scrollY < 0 : this._end && past > 0)) continue;
      const sample = this._sampler._read(side);
      if (sample) this._detected[side] = sample._color;
    }
    if (now < this._busy) this._request(DELAY);
    else if (this._sampler._late) this._request(DELAY);
  }

  private _limit = () => Math.max(0, document.documentElement.scrollHeight - innerHeight);

  private _update(override?: number | false) {
    if (this._abort.signal.aborted) return;
    const instant = this._still.matches || document.hidden;
    const transition = readTransition(instant ? false : (override ?? this._options.transition));
    let changed = false;
    for (const side of SIDES) {
      const held = this._manual[side];
      const color = (held && resolveColor(held)) || this._detected[side] || this._tweens[side].target || ([1, 1, 1, 1] as const);
      if (this._tweens[side].to([color[0], color[1], color[2], 1], transition, performance.now())) changed = true;
    }
    if (!changed) return;
    const { state } = this;
    const vars = SIDES.map((side) => {
      const { color, scheme } = state[side];
      return `--huebar-${side}:${color};--huebar-${side}-text:${scheme === 'dark' ? '#fff' : '#000'}`;
    });
    this._vars.textContent = `:root{${vars.join(';')}}`;
    this._paint();
  }

  private _paint() {
    const { top, bottom } = this._tweens;
    this._theme._write(toHex(top.current!));
    this._strips?._write('top', toHex(top.current!));
    this._strips?._write('bottom', toHex(bottom.current!));
    if (top.active || bottom.active) this._schedule();
    else this._strips?._commit();
    this._paintEnd();
  }

  /** Color the area past the end of the page, once its end is near. */
  private _paintEnd() {
    if (!this._end) return;
    const end = this._limit();
    // WebKit animates the strips at a lower frame rate with these layers around.
    // They only show in a pull, so without one they wait for the final color.
    const idle = scrollY > end || !(this._tweens.top.active || this._tweens.bottom.active);
    const near = idle && this._awake && scrollY > end - innerHeight && performance.now() >= this._busy;
    const canvas = near && canvasColor(this._root._base());
    if (!canvas) return this._end._hide();
    this._end._show(toHex(this._tweens.bottom.current!), canvas, end, null);
  }

  private _request = (delay = 0) => {
    if (this._abort.signal.aborted) return;
    if (!delay) {
      this._dirty = true;
      this._schedule();
      return;
    }
    this._timer ||= window.setTimeout(() => {
      this._timer = 0;
      this._request();
    }, delay);
  };

  private _schedule() {
    this._frame ||= requestAnimationFrame((now) => {
      this._frame = 0;
      const { top, bottom } = this._tweens;
      const running = top.active || bottom.active;
      if (this._dirty) {
        this._read();
        this._update();
        if (!running) this._paintEnd();
      }
      if (!running) return;
      top.step(now);
      bottom.step(now);
      this._paint();
    });
  }

  private _listen() {
    const { signal } = this._abort;
    const passive = { signal, passive: true, capture: true };
    const forget = () => {
      this._sampler._forget();
      this._root._forget();
      this._request();
      this._request(DELAY);
    };
    const moved = () => {
      this._awake = true;
      this._request();
    };
    addEventListener('scroll', moved, passive);
    addEventListener('touchstart', moved, { ...passive, once: true });
    addEventListener('resize', forget, passive);
    addEventListener('load', ({ target }) => (target instanceof HTMLLinkElement ? forget() : this._request(DELAY)), passive);
    addEventListener('pageshow', forget, { signal });
    document.addEventListener('visibilitychange', forget, { signal });
    matchMedia('(prefers-color-scheme: dark)').addEventListener('change', forget, { signal });
    // Colors change without mutations while CSS runs.
    const run = (busy: number) => ({ target, propertyName }: TransitionEvent) => {
      if (target instanceof Element && isOurs(target)) return;
      if (propertyName && !/^(?:background|opacity|transform|translate|height|width|top|bottom|--)/.test(propertyName)) return;
      this._busy = performance.now() + busy;
      this._root._forget();
      this._request(DELAY);
    };
    for (const type of ['transitionrun', 'animationstart', 'animationiteration'] as const) {
      document.addEventListener(type as 'transitionrun', run(MAX_BUSY), passive);
    }
    for (const type of ['transitionend', 'transitioncancel', 'animationend', 'animationcancel'] as const) {
      document.addEventListener(type as 'transitionend', run(DELAY), passive);
    }
    this._observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributeFilter: ['class', 'style', 'hidden', 'open', 'data-theme', ...ATTRIBUTES],
    });
  }

  private _mutated(records: MutationRecord[]) {
    let shallow = true;
    let relevant = false;
    for (const { type, target, attributeName, addedNodes, removedNodes } of records) {
      const ours = (node: Node) => node instanceof Element && isOurs(node);
      if (ours(target) || (type === 'childList' && [...addedNodes, ...removedNodes].every(ours))) continue;
      const page = target === document.documentElement || target === document.body;
      if (page) this._root._forget();
      if (attributeName !== 'style' || (target as HTMLElement).style.pointerEvents) shallow = false;
      relevant = true;
    }
    if (!relevant) return;
    this._sampler._forget(shallow);
    this._request(DELAY);
  }
}

const NONE = () => {};
const IDLE = { color: '#ffffff', source: 'auto', scheme: 'light' } as const;

/**
 * Start matching the browser's bars to the page, with the essentials only.
 * Every name here means the same in the full edition, so moving up is a
 * change of import.
 */
export function createHuebar(options: LightOptions = {}): LightHuebar {
  return typeof document === 'undefined'
    ? { set: NONE, auto: NONE, sample: NONE, refresh: NONE, destroy: NONE, state: { top: IDLE, bottom: IDLE } }
    : new Light(options);
}
