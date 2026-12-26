import { readTransition, Tween } from './animate.js';
import type { Transition } from './animate.js';
import { distance, parseColor, resolveColor, schemeOf, toHex } from './color.js';
import { beside, EDGES, Root, Strips, ThemeColor } from './painter.js';
import { detectSupport } from './platform.js';
import { ATTRIBUTES, Sampler } from './sampler.js';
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

  private settings: Settings = { ...DEFAULTS };
  private transition: Transition = readTransition(undefined);
  private manual: Resolved = {};
  private layers: Layer[] = [];
  private detected: Partial<Record<Edge, RGBA>> = {};
  private tweens = { top: new Tween(), bottom: new Tween(), left: new Tween(), right: new Tween() };
  /** The edges that have a bar now. */
  private edges = MAIN;
  private seeThrough: Partial<Record<Edge, boolean>> = {};
  private marked: Partial<Record<Edge, boolean>> = {};
  private covered: Partial<Record<Edge, boolean>> = {};
  private origin: Partial<Record<Edge, ColorSource>> = {};
  private listeners = new Map<string, Set<(event: never) => void>>();

  private sampler = new Sampler();
  private root = new Root();
  private theme: ThemeColor | null = null;
  private strips: Strips | null = null;
  private probe = new ViewportProbe();
  private geometry = EMPTY_VIEWPORT;
  private vars = new Map<string, string>();

  private abort = new AbortController();
  private observer: MutationObserver;
  private themeObserver: MutationObserver;
  private frame = 0;
  private timer = 0;
  private due = 0;
  private busyUntil = 0;
  private dirty = false;
  private measure = false;
  private painted: { top?: string; bottom?: string } = {};
  private metaTime = 0;
  private dead = false;
  private dark = matchMedia('(prefers-color-scheme: dark)');
  private still = matchMedia('(prefers-reduced-motion: reduce)');

  constructor(options: HuebarOptions) {
    this.support = detectSupport();
    this.sampler.base = this.root.base;
    this.observer = new MutationObserver((records) => this.mutated(records));
    this.themeObserver = new MutationObserver((records) => {
      if (records.some((record) => record.attributeName !== 'style') || this.inlineChanged()) {
        this.themeChanged();
      }
    });
    this.configure(options);
    this.listen();
    this.updateViewport();
    this.sampleEdges(true);
    this.update(false);
  }

  // Public API

  set(colors: BarColors, transition?: TransitionOptions | number | false) {
    const values = perEdge(colors);
    for (const edge of EDGES) {
      const value = values[edge];
      if (value === null) delete this.manual[edge];
      else if (value !== undefined) this.manual[edge] = value;
    }
    this.sampleEdges();
    this.update(transition);
  }

  auto(edge?: Edge) {
    this.set(edge ? { [edge]: null } : 'auto');
  }

  push(colors: BarColors, transition?: TransitionOptions | number | false) {
    const values = perEdge(colors);
    const layer: Layer = { colors: {} };
    for (const edge of EDGES) if (values[edge]) layer.colors[edge] = values[edge]!;
    this.layers.push(layer);
    this.sampleEdges(); // A transparent layer reports the page beneath it.
    this.update(transition);
    return () => {
      const index = this.layers.indexOf(layer);
      if (index < 0) return;
      this.layers.splice(index, 1);
      if (this.dead) return;
      this.sampleEdges();
      this.update(transition);
    };
  }

  source(element: Element, fn: Parameters<Huebar['source']>[1]) {
    this.sampler.sources.set(element, fn);
    this.request();
    return () => {
      if (this.sampler.sources.get(element) !== fn) return;
      this.sampler.sources.delete(element);
      if (!this.dead) this.request();
    };
  }

  sample() {
    if (this.dead) return;
    this.sampleEdges(true);
    this.update();
  }

  refresh() {
    if (this.dead) return;
    this.sampler.forget();
    this.root.forget();
    this.updateViewport();
    this.sample();
  }

  configure(options: HuebarOptions) {
    if (this.dead) return;
    const { colors, transition, ...rest } = options;
    for (const key in rest) {
      const value = rest[key as keyof typeof rest];
      if (value !== undefined || key === 'adjust') (this.settings as Record<string, unknown>)[key] = value;
    }
    if (transition !== undefined) this.transition = readTransition(transition, this.transition);
    const s = this.settings;
    this.sampler.options = s;

    if (s.themeColor) this.theme ??= new ThemeColor();
    else {
      this.theme?.destroy();
      this.theme = null;
    }
    if (s.strips === true || (s.strips === 'auto' && this.support.engine === 'webkit')) {
      this.strips ??= new Strips(s.stripFeather);
      this.strips.feather(s.stripFeather);
      this.syncTopLayer();
    } else {
      this.strips?.destroy();
      this.strips = null;
    }
    if (!this.rootEdge) this.root.restore();
    if (!s.cssVars) this.clearVars();

    this.painted = {};
    if (colors !== undefined) this.set(colors);
    else if (this.tweens.top.target) {
      this.sampleEdges(true);
      this.update();
      this.paint(performance.now(), true);
    }
    this.publishViewport();
  }

  on<K extends keyof HuebarEvents>(type: K, listener: (event: HuebarEvents[K]) => void) {
    let set = this.listeners.get(type);
    if (!set) this.listeners.set(type, (set = new Set()));
    set.add(listener as (event: never) => void);
    return () => void set.delete(listener as (event: never) => void);
  }

  get state(): HuebarState {
    const read = (edge: Edge) => {
      const color = this.tweens[edge].target ?? WHITE;
      return {
        color: toHex(color),
        source: this.origin[edge] ?? 'auto',
        scheme: schemeOf(color),
        transparent: !!this.seeThrough[edge],
      };
    };
    const sides = this.edges === EDGES;
    return { top: read('top'), bottom: read('bottom'), left: sides ? read('left') : null, right: sides ? read('right') : null };
  }

  get viewport(): ViewportState {
    return this.geometry;
  }

  destroy() {
    if (this.dead) return;
    this.dead = true;
    this.abort.abort();
    this.observer.disconnect();
    this.themeObserver.disconnect();
    cancelAnimationFrame(this.frame);
    clearTimeout(this.timer);
    this.theme?.destroy();
    this.strips?.destroy();
    this.root.restore();
    this.probe.destroy();
    this.clearVars();
    this.listeners.clear();
    this.sampler.sources.clear();
  }

  // Deciding colors

  private get rootEdge(): Edge | null {
    const { root } = this.settings;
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
  private findBars() {
    const full = innerWidth > innerHeight ? screen.height : screen.width;
    const narrow = document.documentElement.clientWidth < full - 1;
    // An iframe is narrow too, but Safari only reads the top page.
    const edges = narrow && top === self && this.support.platform === 'ios' ? EDGES : MAIN;
    this.moved ||= edges !== this.edges;
    this.edges = edges;
  }

  /** The highest-priority explicit color for an edge: layers, then set(). */
  private held(edge: Edge): [string, ColorSource] | null {
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const value = this.layers[i]!.colors[edge];
      if (value) return [value, 'layer'];
    }
    const value = this.manual[edge];
    return value ? [value, 'manual'] : null;
  }

  private sampleEdges(force = false) {
    this.dirty = false;
    this.findBars();
    if (!this.settings.auto) return;
    const now = performance.now();
    // While a theme change animates, the page's base color is moving too.
    if (now < this.busyUntil && !this.rootEdge) this.root.forget();
    let live = false;
    for (const edge of this.edges) {
      const held = this.held(edge);
      if (held && !isClear(held[0])) continue;
      const sample = this.sampler.read(edge, now, force);
      if (!sample) continue;
      const before = this.detected[edge];
      if (!before || distance(before, sample.color) > 0.004) this.unchanged = 0;
      this.detected[edge] = sample.color;
      this.marked[edge] = sample.clear;
      this.covered[edge] = sample.modal;
      live ||= sample.live;
    }
    // Moving pixels raise no events. Ease off once they stop changing.
    if (live) this.request(this.settings.mediaInterval * (++this.unchanged > 10 ? 4 : 1));
    else if (now < this.busyUntil) this.request(MUTATION_DELAY);
  }

  /** Point each edge at the color it should have now. */
  private update(override?: TransitionOptions | number | false) {
    if (this.dead) return;
    const now = performance.now();
    const calm = this.settings.respectReducedMotion && this.still.matches;
    const transition = readTransition(override, this.transition);
    const timing = calm || document.hidden ? { ...transition, duration: 0 } : transition;
    let changed = this.moved;
    this.moved = false;
    for (const edge of this.edges) {
      const held = this.held(edge);
      const wanted = held ? isClear(held[0]) : this.marked[edge];
      // Safari holds a stale color beneath a modal, so match the modal instead.
      // There is no page beside the page to show through.
      const clear = !!wanted && !this.covered[edge] && !beside(edge);
      if (!this.seeThrough[edge] === clear) changed = true;
      this.seeThrough[edge] = clear;
      // A see-through bar still reports the page color behind it.
      let color = held && !wanted ? resolveColor(held[0]) : this.detected[edge];
      if (!color) color = this.tweens[edge].target ?? undefined;
      if (!color) continue;
      const { adjust } = this.settings;
      if (adjust) color = parseColor(adjust(toHex(color), edge)) ?? color;
      const origin = held ? held[1] : 'auto';
      if (this.origin[edge] !== origin) changed = true;
      this.origin[edge] = origin;
      if (this.tweens[edge].to([color[0], color[1], color[2], 1], timing, now)) changed = true;
    }
    if (!changed) return;
    this.publishColors();
    this.emit('change', this.state);
    if (EDGES.some((edge) => this.tweens[edge].active)) this.schedule();
    else this.settle(now);
  }

  // Painting

  private paint(now: number, final: boolean) {
    const top = this.tweens.top.current;
    const bottom = this.tweens.bottom.current;
    if (!top || !bottom) return;
    const next = { top: toHex(top), bottom: toHex(bottom) };
    if (this.theme && (final || now - this.metaTime >= META_INTERVAL)) {
      this.theme.write(next.top);
      this.metaTime = now;
    }
    for (const edge of EDGES) {
      const now = this.tweens[edge].current;
      if (now) this.strips?.write(edge, toHex(now));
      this.strips?.clear(edge, this.seeThrough[edge] || !this.edges.includes(edge));
    }
    const rootEdge = this.rootEdge;
    if (rootEdge) this.root.write(next[rootEdge as 'top']);
    if (next.top === this.painted.top && next.bottom === this.painted.bottom) return;
    this.painted = next;
    this.emit('paint', next);
  }

  private settle(now: number) {
    for (const edge of EDGES) this.tweens[edge].finish();
    this.paint(now, true);
    this.strips?.commit();
  }

  private publishColors() {
    if (!this.settings.cssVars) return;
    const { state } = this;
    for (const edge of MAIN) {
      const { color, scheme } = state[edge]!;
      this.setVar(`--huebar-${edge}`, color);
      this.setVar(`--huebar-${edge}-text`, scheme === 'dark' ? '#fff' : '#000');
    }
  }

  private setVar(name: string, value: string) {
    if (this.vars.get(name) === value) return;
    this.vars.set(name, value);
    document.documentElement.style.setProperty(name, value);
  }

  private clearVars() {
    for (const name of this.vars.keys()) document.documentElement.style.removeProperty(name);
    this.vars.clear();
  }

  // Scheduling

  /** Read again on the next frame, or no sooner than `delay` ms from now. */
  private request(delay = 0) {
    if (this.dead) return;
    if (!delay) {
      this.dirty = true;
      this.schedule();
      return;
    }
    const due = performance.now() + delay;
    if (this.timer && this.due <= due) return;
    clearTimeout(this.timer);
    this.due = due;
    this.timer = window.setTimeout(() => {
      this.timer = 0;
      this.request();
    }, delay);
  }

  private schedule() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private tick = () => {
    this.frame = 0;
    if (this.dead) return;
    const now = performance.now();
    const running = EDGES.some((edge) => this.tweens[edge].active);
    if (this.measure) {
      this.measure = false;
      this.updateViewport();
    }
    if (this.dirty) {
      this.sampleEdges();
      this.update();
    }
    for (const edge of EDGES) this.tweens[edge].step(now);
    if (EDGES.some((edge) => this.tweens[edge].active)) {
      this.paint(now, false);
      this.schedule();
    } else if (running) {
      this.settle(now);
    }
  };

  // Watching the page

  private listen() {
    const { signal } = this.abort;
    const passive = { signal, passive: true, capture: true };
    const request = () => this.request();
    const resized = () => {
      this.measure = true;
      this.request();
    };
    const later = () => this.request(MUTATION_DELAY);

    addEventListener('scroll', request, passive);
    addEventListener('resize', resized, passive);
    window.visualViewport?.addEventListener('resize', resized, { signal });
    window.visualViewport?.addEventListener('scroll', request, { signal });
    document.addEventListener('toggle', later, passive); // Popovers open without a mutation.
    addEventListener('load', later, passive); // Captured, so images count.
    addEventListener('popstate', later, { signal });
    addEventListener('hashchange', later, { signal });
    addEventListener('pageshow', () => this.refresh(), { signal });
    document.addEventListener('visibilitychange', () => document.hidden || this.refresh(), { signal });
    document.addEventListener('fullscreenchange', resized, { signal });
    (window as { navigation?: EventTarget }).navigation?.addEventListener('navigatesuccess', later, { signal });

    // Colors change without mutations while CSS runs.
    const busy = (event: Event) => {
      if ((event.target as Element).closest?.('[data-huebar-ui]')) return;
      const property = (event as TransitionEvent).propertyName;
      if (property && !/^(?:background|opacity|transform|translate|height|width|top|bottom|--)/.test(property)) return;
      this.busyUntil = performance.now() + MAX_BUSY;
      later();
    };
    const idle = (event: Event) => {
      if ((event.target as Element).closest?.('[data-huebar-ui]')) return;
      this.busyUntil = performance.now() + MUTATION_DELAY;
      if (event.target === document.documentElement || event.target === document.body) this.root.forget();
      later();
    };
    for (const type of ['transitionrun', 'animationstart', 'animationiteration']) {
      document.addEventListener(type, busy, passive);
    }
    for (const type of ['transitionend', 'transitioncancel', 'animationend', 'animationcancel']) {
      document.addEventListener(type, idle, passive);
    }

    this.dark.addEventListener('change', () => {
      this.support = detectSupport();
      this.themeChanged();
    }, { signal });

    this.observer.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributeFilter: [
        'class', 'style', 'open', 'hidden', 'src', 'popover', ...ATTRIBUTES,
      ],
    });
    this.watchRoot();
    this.inlineChanged();
  }

  private watchRoot() {
    this.themeObserver.disconnect();
    for (const el of [document.documentElement, document.body]) {
      if (el) this.themeObserver.observe(el, { attributes: true });
    }
  }

  /** Whether the page itself changed inline styles on `<html>` or `<body>`. */
  private inlineChanged() {
    const own = this.rootEdge
      ? /(?:--huebar-[\w-]+|background-color|isolation|transition)\s*:[^;]*;?\s*/g
      : /--huebar-[\w-]+\s*:[^;]*;?\s*/g;
    const now = [document.documentElement, document.body]
      .map((el) => (el?.getAttribute('style') ?? '').replace(own, ''))
      .join('|');
    if (now === this.inline) return false;
    this.inline = now;
    return true;
  }

  private mutated(records: MutationRecord[]) {
    const ours = (node: Node) => node instanceof Element && !!node.closest('[data-huebar-ui]');
    let relevant = false;
    let layers = false;
    let body = false;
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
      relevant = true;
    }
    if (!relevant) return;
    if (body) {
      this.root.restore();
      this.root.forget();
      this.watchRoot();
    }
    this.sampler.forget();
    if (layers) this.syncTopLayer();
    this.request(MUTATION_DELAY);
  }

  private inline = '';
  private unchanged = 0;
  private moved = false;
  private modals: Element[] = [];

  /** Keep the strips above whichever modal opened last. */
  private syncTopLayer() {
    if (!this.strips) return;
    let open: Element[] = [];
    try {
      open = [...document.querySelectorAll('dialog:modal')];
    } catch {
      return; // No :modal support means no popover support either.
    }
    const added = open.some((el) => !this.modals.includes(el));
    this.modals = open;
    if (!open.length) this.strips.lower();
    else if (added) this.strips.raise();
  }

  private themeChanged() {
    this.sampler.forget();
    this.root.forget();
    this.request();
    this.request(MUTATION_DELAY);
  }

  private updateViewport() {
    const next = this.probe.read();
    if (JSON.stringify(next) === JSON.stringify(this.geometry)) return;
    this.geometry = next;
    this.publishViewport();
    this.emit('viewport', next);
  }

  private publishViewport() {
    if (!this.settings.cssVars) return;
    const v = this.geometry;
    this.setVar('--huebar-height', `${v.height}px`);
    this.setVar('--huebar-collapsed', `${v.collapsed}`);
    this.setVar('--huebar-keyboard', `${v.keyboard}px`);
    for (const side of ['top', 'right', 'bottom', 'left'] as const) {
      this.setVar(`--huebar-safe-${side}`, `${v.safeArea[side]}px`);
    }
  }

  private emit<K extends keyof HuebarEvents>(type: K, event: HuebarEvents[K]) {
    for (const listener of [...(this.listeners.get(type) ?? [])]) {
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
