import { readTransition, Tween } from './animate.js';
import type { Transition } from './animate.js';
import { distance, parseColor, resolveColor, schemeOf, toHex } from './color.js';
import { beside, EDGES, isOurs } from './dom.js';
import { canvasColor, PageEnd, Root, Strips, ThemeColor } from './painter.js';
import { detectSupport } from './platform.js';
import { ATTRIBUTES, Sampler, SCAN_DELAY } from './sampler.js';
import type {
  BarColors,
  ColorSource,
  Edge,
  Huebar,
  HuebarEvents,
  HuebarOptions,
  HuebarState,
  RGBA,
  Support,
  TransitionOptions,
  ViewportState,
} from './types.js';
import { EMPTY_VIEWPORT, ViewportProbe } from './viewport.js';

const MAIN: readonly Edge[] = ['top', 'bottom'];
const WHITE: RGBA = [1, 1, 1, 1];

/** DOM changes that are not scrolling are read at most this often, in ms. */
const MUTATION_DELAY = 60;
/** theme-color crosses a process boundary, and Chrome animates it already. */
const META_INTERVAL = 60;
const MAX_BUSY = 3000;

type Resolved = Partial<Record<Edge, string>>;
interface Layer {
  colors: Resolved;
}

const DEFAULTS = {
  auto: true,
  respectReducedMotion: true,
  probes: [0.1, 0.5, 0.9] as readonly number[],
  probeOffset: 2,
  minCoverage: 0.4,
  media: true,
  mediaInterval: 120,
  themeColor: true,
  strips: 'auto' as 'auto' | boolean,
  stripFeather: 0,
  overscroll: 'auto' as 'auto' | boolean,
  root: 'auto' as HuebarOptions['root'],
  cssVars: true,
};

type Settings = typeof DEFAULTS & Pick<HuebarOptions, 'adjust'>;

/** Spread a shorthand into per-edge values. `null` means release. */
function perEdge(colors: BarColors): Partial<Record<Edge, string | null>> {
  const wide = typeof colors === 'string' ? null : colors;
  const out: Partial<Record<Edge, string | null>> = {};
  for (const edge of EDGES) {
    const value = wide ? wide[edge] : (colors as string);
    if (value === undefined) continue;
    if (value === null || value === 'auto') out[edge] = null;
    else if (resolveColor(value)) out[edge] = value;
    else throw new TypeError(`huebar: "${value}" is not a CSS color`);
  }
  return out;
}

const isClear = (value: string) => resolveColor(value)?.[3] === 0;

class Controller implements Huebar {
  support: Support;

  private _settings: Settings = { ...DEFAULTS };
  private _transition: Transition = readTransition(undefined);
  private _manual: Resolved = {};
  private _layers: Layer[] = [];
  private _detected: Partial<Record<Edge, RGBA>> = {};
  private _tweens = { top: new Tween(), bottom: new Tween(), left: new Tween(), right: new Tween() };
  /** The edges that have a bar now. */
  private _edges = MAIN;
  private _seeThrough: Partial<Record<Edge, boolean>> = {};
  private _marked: Partial<Record<Edge, boolean>> = {};
  private _covered: Partial<Record<Edge, boolean>> = {};
  private _origin: Partial<Record<Edge, ColorSource>> = {};
  private _listeners = new Map<string, Set<(event: never) => void>>();

  private _sampler = new Sampler();
  private _root = new Root();
  private _theme: ThemeColor | null = null;
  private _strips: Strips | null = null;
  private _pageEnd: PageEnd | null = null;
  private _probe = new ViewportProbe();
  private _geometry = EMPTY_VIEWPORT;
  private _vars = new Map<string, string>();

  private _abort = new AbortController();
  private _observer: MutationObserver;
  private _themeObserver: MutationObserver;
  private _frame = 0;
  private _timer = 0;
  private _due = 0;
  private _busyUntil = 0;
  private _dirty = false;
  /** Set by the first touch or scroll. Nobody can pull a page before that. */
  private _awake = false;
  private _measure = false;
  private _painted: { top?: string; bottom?: string } = {};
  private _metaTime = 0;
  private _dead = false;
  private _dark = matchMedia('(prefers-color-scheme: dark)');
  private _still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(options: HuebarOptions) {
    this.support = detectSupport();
    this._sampler._base = this._root._base;
    this._sampler._ignoreFixed = this._touchWebKit;
    this._observer = new MutationObserver((records) => this._mutated(records));
    this._themeObserver = new MutationObserver((records) => {
      if (records.some((record) => record.attributeName !== 'style') || this._inlineChanged()) {
        this._themeChanged();
      }
    });
    this.configure(options);
    this._listen();
    this._updateViewport();
    this._sampleEdges(true);
    this._update(false);
  }

  // Public API

  set(colors: BarColors, transition?: TransitionOptions | number | false) {
    const values = perEdge(colors);
    for (const edge of EDGES) {
      const value = values[edge];
      if (value === null) delete this._manual[edge];
      else if (value !== undefined) this._manual[edge] = value;
    }
    this._sampleEdges();
    this._update(transition);
  }

  auto(edge?: Edge) {
    this.set(edge ? { [edge]: null } : 'auto');
  }

  push(colors: BarColors, transition?: TransitionOptions | number | false) {
    const values = perEdge(colors);
    const layer: Layer = { colors: {} };
    for (const edge of EDGES) if (values[edge]) layer.colors[edge] = values[edge]!;
    this._layers.push(layer);
    this._sampleEdges(); // A transparent layer reports the page beneath it.
    this._update(transition);
    return () => {
      const index = this._layers.indexOf(layer);
      if (index < 0) return;
      this._layers.splice(index, 1);
      if (this._dead) return;
      this._sampleEdges();
      this._update(transition);
    };
  }

  source(element: Element, fn: Parameters<Huebar['source']>[1]) {
    this._sampler._sources.set(element, fn);
    this._request();
    return () => {
      if (this._sampler._sources.get(element) !== fn) return;
      this._sampler._sources.delete(element);
      if (!this._dead) this._request();
    };
  }

  sample() {
    if (this._dead) return;
    this._mutated(this._observer.takeRecords()); // Changes made just before this call.
    this._sampleEdges(true);
    this._update();
  }

  refresh() {
    if (this._dead) return;
    this._sampler._forget();
    this._root._forget();
    this._updateViewport();
    this.sample();
  }

  configure(options: HuebarOptions) {
    if (this._dead) return;
    const { colors, transition, ...rest } = options;
    for (const key in rest) {
      const value = rest[key as keyof typeof rest];
      if (value !== undefined || key === 'adjust') (this._settings as Record<string, unknown>)[key] = value;
    }
    if (transition !== undefined) this._transition = readTransition(transition, this._transition);
    const s = this._settings;
    this._sampler._options = s;

    if (s.themeColor) this._theme ??= new ThemeColor();
    else {
      this._theme?._destroy();
      this._theme = null;
    }
    if (s.strips === true || (s.strips === 'auto' && this.support.engine === 'webkit')) {
      this._strips ??= new Strips(s.stripFeather);
      this._strips._feather(s.stripFeather);
      this._syncTopLayer();
    } else {
      this._strips?._destroy();
      this._strips = null;
    }
    if (s.overscroll === true || (s.overscroll === 'auto' && this._touchWebKit)) this._pageEnd ??= new PageEnd();
    else {
      this._pageEnd?._hide();
      this._pageEnd = null;
    }
    if (!this._rootEdge) this._root._restore();
    if (!s.cssVars) this._clearVars();

    this._painted = {};
    if (colors !== undefined) this.set(colors);
    else if (this._tweens.top.target) {
      this._sampleEdges(true);
      this._update();
      this._paint(performance.now(), true);
    }
    this._publishViewport();
  }

  on<K extends keyof HuebarEvents>(type: K, listener: (event: HuebarEvents[K]) => void) {
    let set = this._listeners.get(type);
    if (!set) this._listeners.set(type, (set = new Set()));
    set.add(listener as (event: never) => void);
    return () => void set.delete(listener as (event: never) => void);
  }

  get state(): HuebarState {
    const read = (edge: Edge) => {
      const color = this._tweens[edge].target ?? WHITE;
      return {
        color: toHex(color),
        source: this._origin[edge] ?? 'auto',
        scheme: schemeOf(color),
        transparent: !!this._seeThrough[edge],
      };
    };
    const sides = this._edges === EDGES;
    return { top: read('top'), bottom: read('bottom'), left: sides ? read('left') : null, right: sides ? read('right') : null };
  }

  get viewport(): ViewportState {
    return this._geometry;
  }

  destroy() {
    if (this._dead) return;
    this._dead = true;
    this._abort.abort();
    this._observer.disconnect();
    this._themeObserver.disconnect();
    cancelAnimationFrame(this._frame);
    clearTimeout(this._timer);
    this._theme?._destroy();
    this._strips?._destroy();
    this._pageEnd?._hide();
    this._root._restore();
    this._probe._destroy();
    this._clearVars();
    this._listeners.clear();
    this._sampler._sources.clear();
  }

  // Deciding colors

  /** Safari and everything else on iPhone and iPad. */
  private get _touchWebKit() {
    const { engine, platform } = this.support;
    return engine === 'webkit' && (platform === 'ios' || platform === 'ipados');
  }

  private get _rootEdge(): Edge | null {
    const { root } = this._settings;
    if (root === 'auto') {
      return this.support.engine === 'chromium' && this.support.platform === 'android' ? 'bottom' : null;
    }
    return root || null;
  }

  /**
   * Safari puts a bar beside the page on a closed iPhone Duo, and gutters in
   * landscape. The page is then narrower than the screen, whose size iOS
   * always reports upright. An open Duo reports the closed size, so it never is.
   */
  private _findBars() {
    const full = innerWidth > innerHeight ? screen.height : screen.width;
    const narrow = document.documentElement.clientWidth < full - 1;
    // An iframe is narrow too, but Safari only reads the top page.
    const edges = narrow && top === self && this.support.platform === 'ios' ? EDGES : MAIN;
    this._moved ||= edges !== this._edges;
    this._edges = edges;
  }

  /** The highest-priority explicit color for an edge: layers, then set(). */
  private _held(edge: Edge): [string, ColorSource] | null {
    for (let i = this._layers.length - 1; i >= 0; i--) {
      const value = this._layers[i]!.colors[edge];
      if (value) return [value, 'layer'];
    }
    const value = this._manual[edge];
    return value ? [value, 'manual'] : null;
  }

  private _sampleEdges(force = false) {
    this._dirty = false;
    this._findBars();
    if (!this._settings.auto) return;
    const now = performance.now();
    // While a theme change animates, the page's base color is moving too.
    if (now < this._busyUntil && !this._rootEdge) this._root._forget();
    let live = false;
    const pulled = this._pulled();
    this._sampler._begin(now, force);
    for (const edge of this._edges) {
      const held = this._held(edge);
      if (held && !isClear(held[0])) continue;
      // There is no page to read beyond its ends, so keep the last color.
      if (this._detected[edge] && (edge === 'top' ? pulled < 0 : edge === 'bottom' && pulled > 0)) continue;
      const sample = this._sampler._read(edge);
      if (!sample) continue;
      const before = this._detected[edge];
      if (!before || distance(before, sample._color) > 0.004) this._unchanged = 0;
      this._detected[edge] = sample._color;
      this._marked[edge] = sample._clear;
      this._covered[edge] = sample._modal;
      live ||= sample._live;
    }
    // Moving pixels raise no events. Ease off once they stop changing.
    if (live) this._request(this._settings.mediaInterval * (++this._unchanged > 10 ? 4 : 1));
    else if (now < this._busyUntil) this._request(MUTATION_DELAY);
    else if (this._sampler._late) this._request(SCAN_DELAY);
  }

  /** How far the page is pulled past its top (negative) or bottom, in px. */
  private _pulled() {
    if (scrollY < 0) return scrollY;
    if (!this._pageEnd) return 0;
    return Math.max(0, scrollY - Math.max(0, document.documentElement.scrollHeight - innerHeight));
  }

  /** Color the area past the end of the page, once its end is near. */
  private _paintEnd() {
    if (!this._pageEnd) return;
    const color = this._tweens.bottom.current;
    const end = Math.max(0, document.documentElement.scrollHeight - innerHeight);
    // WebKit animates the strips at a lower frame rate with these layers around.
    // They only show in a pull, so without one they wait for the final color.
    const idle = scrollY > end || !this._edges.some((edge) => this._tweens[edge].active);
    const canvas =
      // The page's own background is moving while a theme change runs. Safari
      // would also read these layers for a bar that is meant to be see-through.
      color && idle && this._awake && scrollY > end - innerHeight && !this._seeThrough.bottom && performance.now() >= this._busyUntil
        ? canvasColor(this._root._base())
        : null;
    if (!canvas) return this._pageEnd._hide();
    const z = this._sampler._backdrop();
    this._pageEnd._show(toHex(color!), canvas, end, z === null ? null : { z, height: Math.max(0, scrollY - end) });
  }

  /** Point each edge at the color it should have now. */
  private _update(override?: TransitionOptions | number | false) {
    if (this._dead) return;
    const now = performance.now();
    const calm = this._settings.respectReducedMotion && this._still.matches;
    const transition = readTransition(override, this._transition);
    const timing = calm || document.hidden ? { ...transition, duration: 0 } : transition;
    let changed = this._moved;
    this._moved = false;
    for (const edge of this._edges) {
      const held = this._held(edge);
      const wanted = held ? isClear(held[0]) : this._marked[edge];
      // Safari holds a stale color beneath a modal, so match the modal instead.
      // There is no page beside the page to show through.
      const clear = !!wanted && !this._covered[edge] && !beside(edge);
      if (!this._seeThrough[edge] === clear) changed = true;
      this._seeThrough[edge] = clear;
      // A see-through bar still reports the page color behind it.
      let color = held && !wanted ? resolveColor(held[0]) : this._detected[edge];
      if (!color) color = this._tweens[edge].target ?? undefined;
      if (!color) continue;
      const { adjust } = this._settings;
      if (adjust) color = parseColor(adjust(toHex(color), edge)) ?? color;
      const origin = held ? held[1] : 'auto';
      if (this._origin[edge] !== origin) changed = true;
      this._origin[edge] = origin;
      if (this._tweens[edge].to([color[0], color[1], color[2], 1], timing, now)) changed = true;
    }
    if (!changed) return;
    this._publishColors();
    this._emit('change', this.state);
    if (EDGES.some((edge) => this._tweens[edge].active)) this._schedule();
    else this._settle(now);
  }

  // Painting

  private _paint(now: number, final: boolean) {
    const top = this._tweens.top.current;
    const bottom = this._tweens.bottom.current;
    if (!top || !bottom) return;
    const next = { top: toHex(top), bottom: toHex(bottom) };
    if (this._theme && (final || now - this._metaTime >= META_INTERVAL)) {
      this._theme._write(next.top);
      this._metaTime = now;
    }
    for (const edge of EDGES) {
      const now = this._tweens[edge].current;
      if (now) this._strips?._write(edge, toHex(now));
      this._strips?._clear(edge, this._seeThrough[edge] || !this._edges.includes(edge));
    }
    this._paintEnd();
    const rootEdge = this._rootEdge;
    if (rootEdge) this._root._write(next[rootEdge as 'top']);
    if (next.top === this._painted.top && next.bottom === this._painted.bottom) return;
    this._painted = next;
    this._emit('paint', next);
  }

  private _settle(now: number) {
    for (const edge of EDGES) this._tweens[edge].finish();
    this._paint(now, true);
    this._strips?._commit();
  }

  private _publishColors() {
    if (!this._settings.cssVars) return;
    const { state } = this;
    for (const edge of MAIN) {
      const { color, scheme } = state[edge]!;
      this._setVar(`--huebar-${edge}`, color);
      this._setVar(`--huebar-${edge}-text`, scheme === 'dark' ? '#fff' : '#000');
    }
  }

  private _setVar(name: string, value: string) {
    if (this._vars.get(name) === value) return;
    this._vars.set(name, value);
    document.documentElement.style.setProperty(name, value);
  }

  private _clearVars() {
    for (const name of this._vars.keys()) document.documentElement.style.removeProperty(name);
    this._vars.clear();
  }

  // Scheduling

  /** Read again on the next frame, or no sooner than `delay` ms from now. */
  private _request(delay = 0) {
    if (this._dead) return;
    if (!delay) {
      this._dirty = true;
      this._schedule();
      return;
    }
    const due = performance.now() + delay;
    if (this._timer && this._due <= due) return;
    clearTimeout(this._timer);
    this._due = due;
    this._timer = window.setTimeout(() => {
      this._timer = 0;
      this._request();
    }, delay);
  }

  private _schedule() {
    if (!this._frame) this._frame = requestAnimationFrame(this._tick);
  }

  private _tick = () => {
    this._frame = 0;
    if (this._dead) return;
    const now = performance.now();
    const running = EDGES.some((edge) => this._tweens[edge].active);
    if (this._measure) {
      this._measure = false;
      this._updateViewport();
    }
    const read = this._dirty;
    if (read) {
      this._sampleEdges();
      this._update();
    }
    for (const edge of EDGES) this._tweens[edge].step(now);
    if (EDGES.some((edge) => this._tweens[edge].active)) {
      this._paint(now, false);
      this._schedule();
    } else if (running) {
      this._settle(now);
    } else if (read) {
      this._paintEnd();
    }
  };

  // Watching the page

  private _listen() {
    const { signal } = this._abort;
    const passive = { signal, passive: true, capture: true };
    const request = () => this._request();
    const scrolled = ({ target }: Event) => {
      this._awake = true;
      // A carousel in the middle of the page cannot change what is at an edge.
      if (target instanceof Element && this._edges === MAIN) {
        const { top, bottom } = target.getBoundingClientRect();
        const { probeOffset } = this._settings;
        if (top > probeOffset && bottom < innerHeight - probeOffset) return;
      }
      this._request();
    };
    const resized = () => {
      this._measure = true;
      this._sampler._forget(); // Media queries may have moved the layers.
      this._request();
    };
    const later = () => this._request(MUTATION_DELAY);
    const loaded = ({ target }: Event) => {
      if (target instanceof HTMLLinkElement) this._themeChanged();
      later();
    };

    addEventListener('scroll', scrolled, passive);
    const touched = () => {
      this._awake = true;
      this._request();
    };
    addEventListener('touchstart', touched, { ...passive, once: true });
    addEventListener('resize', resized, passive);
    window.visualViewport?.addEventListener('resize', resized, { signal });
    window.visualViewport?.addEventListener('scroll', request, { signal });
    document.addEventListener('toggle', later, passive); // Popovers open without a mutation.
    addEventListener('load', loaded, passive); // Captured, so images and stylesheets count.
    addEventListener('popstate', later, { signal });
    addEventListener('hashchange', later, { signal });
    addEventListener('pageshow', () => this.refresh(), { signal });
    document.addEventListener('visibilitychange', () => document.hidden || this.refresh(), { signal });
    document.addEventListener('fullscreenchange', resized, { signal });
    (window as { navigation?: EventTarget }).navigation?.addEventListener('navigatesuccess', later, { signal });

    // Colors change without mutations while CSS runs.
    const busy = (event: Event) => {
      if (event.target instanceof Element && isOurs(event.target)) return;
      const property = (event as TransitionEvent).propertyName;
      if (property && !/^(?:background|opacity|transform|translate|height|width|top|bottom|--)/.test(property)) return;
      this._busyUntil = performance.now() + MAX_BUSY;
      later();
    };
    const idle = (event: Event) => {
      if (event.target instanceof Element && isOurs(event.target)) return;
      this._busyUntil = performance.now() + MUTATION_DELAY;
      if (event.target === document.documentElement || event.target === document.body) this._root._forget();
      later();
    };
    for (const type of ['transitionrun', 'animationstart', 'animationiteration']) {
      document.addEventListener(type, busy, passive);
    }
    for (const type of ['transitionend', 'transitioncancel', 'animationend', 'animationcancel']) {
      document.addEventListener(type, idle, passive);
    }

    this._dark.addEventListener('change', () => {
      this.support = detectSupport();
      this._themeChanged();
    }, { signal });

    this._observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributeFilter: [
        'class', 'style', 'open', 'hidden', 'src', 'popover', ...ATTRIBUTES,
      ],
    });
    this._watchRoot();
    this._inlineChanged();
  }

  private _watchRoot() {
    this._themeObserver.disconnect();
    for (const el of [document.documentElement, document.body]) {
      if (el) this._themeObserver.observe(el, { attributes: true });
    }
  }

  /** Whether the page itself changed inline styles on `<html>` or `<body>`. */
  private _inlineChanged() {
    const own = this._rootEdge
      ? /(?:--huebar-[\w-]+|background-color|isolation|transition)\s*:[^;]*;?\s*/g
      : /--huebar-[\w-]+\s*:[^;]*;?\s*/g;
    const now = [document.documentElement, document.body]
      .map((el) => (el?.getAttribute('style') ?? '').replace(own, ''))
      .join('|');
    if (now === this._inline) return false;
    this._inline = now;
    return true;
  }

  private _mutated(records: MutationRecord[]) {
    const ours = (node: Node) => node instanceof Element && isOurs(node);
    let relevant = false;
    let layers = false;
    let body = false;
    let shallow = true;
    for (const { type, target, attributeName, addedNodes, removedNodes } of records) {
      if (ours(target)) continue;
      if (type === 'childList') {
        // A removed node has no ancestors left, so check the node itself.
        if ([...addedNodes, ...removedNodes].every(ours)) continue;
        body ||= [...addedNodes].some((node) => node === document.body);
        layers = true;
      } else if (attributeName === 'style' && (target === document.documentElement || target === document.body)) {
        continue; // The theme observer sorts our writes from the page's.
      }
      layers ||= attributeName === 'open';
      if (attributeName !== 'style' || (target as HTMLElement).style?.pointerEvents) shallow = false;
      relevant = true;
    }
    if (!relevant) return;
    if (body) {
      this._root._restore();
      this._root._forget();
      this._watchRoot();
    }
    this._sampler._forget(shallow);
    if (layers) this._syncTopLayer();
    this._request(MUTATION_DELAY);
  }

  private _inline = '';
  private _unchanged = 0;
  private _moved = false;
  private _modals: Element[] = [];

  /** Keep the strips above whichever modal opened last. */
  private _syncTopLayer() {
    if (!this._strips) return;
    let open: Element[] = [];
    try {
      open = [...document.querySelectorAll('dialog:modal')];
    } catch {
      return; // No :modal support means no popover support either.
    }
    const added = open.some((el) => !this._modals.includes(el));
    this._modals = open;
    if (!open.length) this._strips._lower();
    else if (added) this._strips._raise();
  }

  private _themeChanged() {
    this._sampler._forget();
    this._root._forget();
    this._request();
    this._request(MUTATION_DELAY);
  }

  private _updateViewport() {
    const next = this._probe._read();
    if (JSON.stringify(next) === JSON.stringify(this._geometry)) return;
    this._geometry = next;
    this._publishViewport();
    this._emit('viewport', next);
  }

  private _publishViewport() {
    if (!this._settings.cssVars) return;
    const v = this._geometry;
    this._setVar('--huebar-height', `${v.height}px`);
    this._setVar('--huebar-collapsed', `${v.collapsed}`);
    this._setVar('--huebar-keyboard', `${v.keyboard}px`);
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      this._setVar(`--huebar-safe-${side}`, `${v.safeArea[side]}px`);
    }
  }

  private _emit<K extends keyof HuebarEvents>(type: K, event: HuebarEvents[K]) {
    for (const listener of [...(this._listeners.get(type) ?? [])]) {
      (listener as (event: HuebarEvents[K]) => void)(event);
    }
  }
}

/** A stand-in for server rendering: every method is safe and does nothing. */
function inert(): Huebar {
  const none = () => {};
  const edge = { color: '#ffffff', source: 'auto', scheme: 'light', transparent: false } as const;
  return {
    set: none,
    auto: none,
    push: () => none,
    source: () => none,
    sample: none,
    refresh: none,
    configure: none,
    on: () => none,
    destroy: none,
    state: { top: edge, bottom: edge, left: null, right: null },
    viewport: EMPTY_VIEWPORT,
    support: {
      browser: 'other',
      engine: 'unknown',
      platform: 'unknown',
      version: null,
      standalone: false,
      top: { control: 'unknown', via: null },
      bottom: { control: 'unknown', via: null },
      independent: false,
      notes: [],
    },
  };
}

/**
 * Start matching the browser's bars to the page.
 * Create one instance per page, and `destroy()` it before creating another.
 */
export function createHuebar(options: HuebarOptions = {}): Huebar {
  return typeof document === 'undefined' ? inert() : new Controller(options);
}
