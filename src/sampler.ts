import { CLEAR, distance, fade, over, parseColor, resolveColor } from './color.js';
import { gradientAt } from './gradient.js';
import { isLive, isMedia, mediaAt } from './media.js';
import { beside, EDGES } from './painter.js';
import type { Edge, HuebarOptions, RGBA, SourceFn } from './types.js';

export type SamplerOptions = Required<
  Pick<HuebarOptions, 'probes' | 'probeOffset' | 'minCoverage' | 'media' | 'mediaInterval'>
>;

const OPAQUE = 0.98;
export const ATTRIBUTES = ['data-huebar', ...EDGES.map((edge) => `data-huebar-${edge}`)];
const MARKS = ATTRIBUTES.map((name) => `[${name}]`).join();

const parentOf = (el: Element): Element | null =>
  el.parentElement ?? ((el.getRootNode() as ShadowRoot).host || null);

/** elementsFromPoint that also looks inside open shadow roots. */
function stackAt(root: Document | ShadowRoot, x: number, y: number): Element[] {
  const out: Element[] = [];
  for (const el of root.elementsFromPoint(x, y)) {
    // Shadow roots also report elements outside themselves in some browsers.
    if (root !== document && el.getRootNode() !== root) continue;
    if (el.shadowRoot) out.push(...stackAt(el.shadowRoot, x, y));
    out.push(el);
  }
  return out;
}

/**
 * Pinch-zoomed iOS Safari hit-tests only the visible part, which innerWidth
 * measures there. Elsewhere clientWidth is the smaller one, for scrollbars.
 */
const visibleWidth = () => Math.min(document.documentElement.clientWidth, innerWidth);

/** A side passes much more of the page than the top or bottom does. */
const SIDE_PROBES = [1, 2, 3, 4, 5, 6, 7].map((n) => n / 8);

/** The default body margin. An element this close to a side still reaches it. */
const SIDE = 8;

const contains = (el: Element, x: number, y: number) => {
  const r = el.getBoundingClientRect();
  return r.width > 0 && r.height > 0 && x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
};

export interface Sample {
  color: RGBA;
  /** The winning pixels move on their own, so keep reading. */
  live: boolean;
  /** The page asked for this edge to be see-through. */
  clear: boolean;
  /** A modal or its backdrop is at this edge. */
  modal: boolean;
}

/** Works out which color the page shows at each edge of the viewport. */
export class Sampler {
  readonly sources = new Map<Element, SourceFn>();
  options!: SamplerOptions;
  /** Original page canvas colors, set by the root painter. */
  base: () => { html: RGBA; body: RGBA; bodyImage: string; htmlImage: string; canvas: RGBA } = () => ({
    html: CLEAR,
    body: CLEAR,
    bodyImage: 'none',
    htmlImage: 'none',
    canvas: [1, 1, 1, 1],
  });

  /** The last color seen without a modal, used beneath backdrops. */
  private scene: Partial<Record<Edge, RGBA>> = {};
  private resolved = new WeakMap<Element, Map<string, RGBA | null>>();

  forget() {
    this.resolved = new WeakMap();
  }

  /** Read one edge, or `null` when the page has no layout to read. */
  read(edge: Edge, now: number, force = false): Sample | null {
    const width = visibleWidth();
    const height = innerHeight;
    if (!width || !height) return null;
    const { probeOffset } = this.options;
    const side = beside(edge);
    const probes = side ? SIDE_PROBES : this.options.probes;
    const [along, across] = side ? [height, width] : [width, height];
    const depth = edge === 'top' || edge === 'left' ? probeOffset : across - probeOffset;

    const opacity = new Map<Element, number>();
    const hits: Sample[] = [];
    let modal = false;
    probes.forEach((fraction, i) => {
      const at = Math.min(along - 1, fraction * along);
      const [x, y] = side ? [depth, at] : [at, depth];
      const hit = this.probe(edge, x, y, `${edge}${i}`, now, force, opacity);
      hits.push(hit);
      modal ||= hit.modal;
    });
    if (!hits.length) return null;

    // The color most probes agree on wins, and the middle probe breaks ties.
    const middle = (hits.length - 1) / 2;
    let best = hits[0]!;
    let score = -1;
    hits.forEach((hit, i) => {
      const votes = hits.filter((other) => distance(other.color, hit.color) < 0.05).length;
      const rank = votes - Math.abs(i - middle) / 100;
      if (rank > score) {
        score = rank;
        best = hit;
      }
    });
    if (!modal) this.scene[edge] = best.color;
    return { color: best.color, live: hits.some((hit) => hit.live), clear: best.clear, modal };
  }

  private probe(
    edge: Edge,
    x: number,
    y: number,
    slot: string,
    now: number,
    force: boolean,
    opacity: Map<Element, number>,
  ): Sample {
    let color = CLEAR;
    let live = false;
    let modal = false;
    let clear = false;
    const result = () => ({ color, live, modal, clear });
    const full = () => color[3] >= OPAQUE;
    const add = (under: RGBA) => {
      color = over(color, under);
      return full();
    };
    const spent = new Set<Element>();
    const root = document.documentElement;
    const stack = stackAt(document, x, y);

    // Popover backdrops ignore pointer events, so a hit test never lists them.
    let popovers = this.openPopovers(now);
    const dim = () => {
      const open = popovers;
      popovers = [];
      return open.some((el) => add(this.backdropOf(el, x, y)));
    };

    for (const el of stack) {
      if (el === root || el === document.body) continue;
      if (el.closest('[data-huebar-ui]')) continue;
      if (popovers.length && !popovers.some((popover) => popover.contains(el)) && dim()) return result();

      const mark = this.explicit(el, edge, x, y);
      if (mark?.color && !mark.color[3]) {
        // Marked transparent. Detection still finds the color behind the bar.
        clear ||= !color[3];
      } else if (mark) {
        if (mark.skip || spent.has(mark.owner)) continue;
        spent.add(mark.owner);
        if (mark.color && add(fade(mark.color, this.opacityOf(mark.owner, opacity)))) return result();
        continue;
      }

      const surface = this.isSurface(el, edge);
      // Clicking a ::backdrop hits the element that owns it. It also shows
      // around a dialog that is too narrow to be the surface itself.
      if (!surface || !contains(el, x, y)) {
        if (el.matches('dialog') && this.isModal(el)) {
          modal = true;
          if (add(this.backdropOf(el, x, y))) return result();
          // Everything beneath a modal is inert and may be missing from the
          // stack, so finish with the scene as it looked before it opened.
          if (this.scene[edge]) {
            add(this.scene[edge]!);
            return result();
          }
          continue;
        }
      }

      if (!surface) continue;
      if (this.options.media && isLive(el)) live = true;
      const paint = this.paintOf(el, x, y, slot, now, force);
      if (paint[3] <= 0.004) continue;
      if (this.isModal(el)) modal = true;
      if (add(fade(paint, this.opacityOf(el, opacity)))) return result();
    }

    if (dim()) return result();

    // Marked elements with pointer-events: none never appear in a hit test.
    // They are usually backgrounds, so they sit under everything found above.
    const unseen = [...document.querySelectorAll(MARKS), ...this.sources.keys()];
    for (let i = unseen.length - 1; i >= 0; i--) {
      const el = unseen[i]!;
      if (spent.has(el) || stack.includes(el) || !el.isConnected || !contains(el, x, y)) continue;
      const mark = this.explicit(el, edge, x, y);
      if (!mark || mark.skip || !mark.color || mark.owner !== el) continue;
      clear ||= !mark.color[3] && !color[3];
      if (add(fade(mark.color, this.opacityOf(el, opacity)))) return result();
    }

    if (document.body && !color[3]) {
      const mark = this.explicit(document.body, edge, x, y);
      clear ||= !!mark?.color && !mark.color[3];
    }
    const base = this.base();
    for (const [el, fill, image] of [
      [document.body, base.body, base.bodyImage],
      [root, base.html, base.htmlImage],
    ] as const) {
      if (!el) continue;
      const box = el.getBoundingClientRect();
      if (add(gradientAt(image, box.width, box.height, x - box.left, y - box.top))) return result();
      if (add(fill)) return result();
    }
    add(base.canvas);
    return result();
  }

  /** The nearest author-supplied color on or above an element. */
  private explicit(el: Element, edge: Edge, x: number, y: number) {
    for (let owner: Element | null = el; owner; owner = parentOf(owner)) {
      const fn = this.sources.get(owner);
      if (fn) {
        const value = fn({ edge, element: owner, x, y });
        const color = value ? resolveColor(value, owner) : null;
        if (color) return { owner, color, skip: false };
      }
      const value = (owner.getAttribute(`data-huebar-${edge}`) ?? owner.getAttribute('data-huebar'))?.trim();
      if (value === 'ignore') return { owner, color: null, skip: true };
      if (value === 'auto') return null;
      if (value) {
        let known = this.resolved.get(owner);
        if (!known) this.resolved.set(owner, (known = new Map()));
        let color = known.get(value);
        if (color === undefined) known.set(value, (color = resolveColor(value, owner)));
        if (color) return { owner, color, skip: false };
      }
    }
    return null;
  }

  /**
   * Wide enough, and not a button or card floating clear of both sides.
   * Down a side, tall is enough too, as for a sidebar.
   */
  private isSurface(el: Element, edge: Edge) {
    const { left, right, width, height } = el.getBoundingClientRect();
    const { minCoverage } = this.options;
    const visible = visibleWidth();
    const covers = width >= visible * minCoverage || (beside(edge) && height >= innerHeight * minCoverage);
    return covers && (left <= SIDE || right >= visible - SIDE);
  }

  private isModal(el: Element) {
    try {
      return el.matches(':modal');
    } catch {
      return false;
    }
  }

  private popovers: { at: number; open: Element[] } = { at: -1, open: [] };

  /** Open popovers, topmost first. Looked up once per pass over both edges. */
  private openPopovers(now: number): Element[] {
    if (this.popovers.at !== now) {
      let open: Element[] = [];
      try {
        open = [...document.querySelectorAll('[popover]:popover-open:not([data-huebar-ui])')].reverse();
      } catch {
        // No popover support.
      }
      this.popovers = { at: now, open };
    }
    return this.popovers.open;
  }

  private backdropOf(el: Element, x: number, y: number): RGBA {
    const style = getComputedStyle(el, '::backdrop');
    if (style.display === 'none') return CLEAR;
    const paint = over(
      gradientAt(style.backgroundImage, innerWidth, innerHeight, x, y),
      parseColor(style.backgroundColor) ?? CLEAR,
    );
    return fade(paint, +(style.opacity || 1));
  }

  private paintOf(el: Element, x: number, y: number, slot: string, now: number, force: boolean): RGBA {
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    let color = CLEAR;
    if (this.options.media && isMedia(el)) {
      color = mediaAt(el, slot, x, y, now, this.options.mediaInterval, force) ?? CLEAR;
    }
    const fixed = style.backgroundAttachment === 'fixed';
    color = over(
      color,
      fixed
        ? gradientAt(style.backgroundImage, innerWidth, innerHeight, x, y)
        : gradientAt(style.backgroundImage, box.width, box.height, x - box.left, y - box.top),
    );
    return over(color, parseColor(style.backgroundColor) ?? CLEAR);
  }

  private opacityOf(el: Element, known: Map<Element, number>): number {
    const hit = known.get(el);
    if (hit !== undefined) return hit;
    const parent = parentOf(el);
    const own = +getComputedStyle(el).opacity;
    const value = (Number.isNaN(own) ? 1 : own) * (parent ? this.opacityOf(parent, known) : 1);
    known.set(el, value);
    return value;
  }
}
