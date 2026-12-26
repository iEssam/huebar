import { CLEAR, distance, fade, over, parseColor, resolveColor } from './color.js';
import { beside, EDGES, isOurs, UI } from './dom.js';
import { gradientAt } from './gradient.js';
import { isLive, isMedia, mediaAt } from './media.js';
import type { Edge, HuebarOptions, RGBA, SourceFn } from './types.js';

export type SamplerOptions = Required<
  Pick<HuebarOptions, 'probes' | 'probeOffset' | 'minCoverage' | 'media' | 'mediaInterval'>
>;

const OPAQUE = 0.98;
export const ATTRIBUTES = ['data-huebar', ...EDGES.map((edge) => `data-huebar-${edge}`)];
const MARKS = ATTRIBUTES.map((name) => `[${name}]`).join();

/** A side passes much more of the page than the top or bottom does. */
const SIDE_PROBES = [1, 2, 3, 4, 5, 6, 7].map((n) => n / 8);

/** The default body margin. An element this close to a side still reaches it. */
const SIDE = 8;

/**
 * Looking for click-through layers visits this many elements, nearest the body
 * first, and no more often than this many ms. Backgrounds are rarely deep.
 */
const SCAN_LIMIT = 500;
export const SCAN_DELAY = 250;

/**
 * `:hover`, `:checked` or an edited stylesheet can add a layer without any
 * event, so nothing is remembered for longer than this many ms.
 */
const MAX_AGE = 2000;

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

/** What one pass has learned about an element, so three probes ask once. */
interface Look {
  _box: Box;
  _style: CSSStyleDeclaration;
  _color?: RGBA;
  _opacity?: number;
  _ours?: boolean;
}

interface Pseudo {
  _style: CSSStyleDeclaration;
  _z: number | null;
}

interface Mark {
  _owner: Element;
  _color: RGBA | null;
  _skip: boolean;
}

export interface Sample {
  _color: RGBA;
  /** The winning pixels move on their own, so keep reading. */
  _live: boolean;
  /** The page asked for this edge to be see-through. */
  _clear: boolean;
  /** A modal or its backdrop is at this edge. */
  _modal: boolean;
}

export interface Base {
  _html: RGBA;
  _body: RGBA;
  _htmlImage: string;
  _bodyImage: string;
  /** `background-attachment: fixed`. */
  _htmlFixed: boolean;
  _bodyFixed: boolean;
  _canvas: RGBA;
}

const parentOf = (el: Element): Element | null =>
  el.parentElement ?? (__LIGHT__ ? null : ((el.getRootNode() as ShadowRoot).host || null));

/** elementsFromPoint that also looks inside open shadow roots. */
function stackAt(root: Document | ShadowRoot, x: number, y: number): Element[] {
  if (__LIGHT__) return root.elementsFromPoint(x, y);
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

const inside = (b: Box, x: number, y: number) =>
  b.width > 0 && b.height > 0 && x >= b.left && x <= b.left + b.width && y >= b.top && y <= b.top + b.height;

const zOf = (style: CSSStyleDeclaration) => {
  const z = parseInt(style.zIndex, 10);
  return Number.isNaN(z) ? null : z;
};

/** Masks, clips and blend modes change what a layer shows in ways CSS alone cannot tell. */
const isPlain = (style: CSSStyleDeclaration) =>
  style.visibility === 'visible' &&
  style.mixBlendMode === 'normal' &&
  style.clipPath === 'none' &&
  (style.maskImage || style.webkitMaskImage || 'none') === 'none';

/** Whether negative z-index children stay in front of this element's background. */
const isContext = (style: CSSStyleDeclaration) =>
  style.isolation === 'isolate' ||
  style.transform !== 'none' ||
  +style.opacity < 1 ||
  /fixed|sticky/.test(style.position) ||
  (style.position !== 'static' && style.zIndex !== 'auto');

const front = (pseudo: Pseudo) => (pseudo._z ?? 0) >= 0;
const any = () => true;

/** Works out which color the page shows at each edge of the viewport. */
export class Sampler {
  readonly _sources = new Map<Element, SourceFn>();
  _options!: SamplerOptions;
  /** Original page canvas colors, set by the root painter. */
  _base!: () => Base;
  /** iOS scrolls `background-attachment: fixed` along with the page. */
  _ignoreFixed = false;
  /** A read wanted a new layer list too soon after the last one. */
  _late = false;

  private _looks = new Map<Element, Look>();
  private _width = 0;
  private _height = 0;
  private _now = 0;
  private _force = false;

  /** The last color seen without a modal, used beneath backdrops. */
  private _scene: Partial<Record<Edge, RGBA>> = {};
  private _resolved = new WeakMap<Element, Map<string, RGBA | null>>();
  private _pseudos = new WeakMap<Element, Pseudo[]>();
  private _marks: Element[] | null = null;
  private _popovers: Element[] | null = null;
  private _open: Element[] | null = null;
  private _layers: Element[] = [];
  private _stale = true;
  private _scanned = -Infinity;
  private _fresh = 0;

  /** `shallow` is for inline style changes, which rarely add a new layer. */
  _forget(shallow = false) {
    this._resolved = new WeakMap();
    this._marks = this._popovers = null;
    if (shallow) return;
    this._pseudos = new WeakMap();
    this._stale = true;
  }

  /** Start a pass. Everything read until the next one shares its measurements. */
  _begin(now: number, force: boolean) {
    this._looks.clear();
    this._open = null;
    this._now = now;
    this._force = force;
    this._width = visibleWidth();
    this._height = innerHeight;
    if (now - this._fresh > MAX_AGE) {
      this._fresh = now;
      this._forget();
    }
  }

  /** Read one edge, or `null` when the page has no layout to read. */
  _read(edge: Edge): Sample | null {
    const width = this._width;
    const height = this._height;
    if (!width || !height) return null;
    const { probeOffset } = this._options;
    const side = !__LIGHT__ && beside(edge);
    const probes = side ? SIDE_PROBES : this._options.probes;
    const [along, across] = side ? [height, width] : [width, height];
    const depth = edge === 'top' || edge === 'left' ? probeOffset : across - probeOffset;

    let modal = false;
    const hits = probes.map((fraction, i) => {
      const at = Math.min(along - 1, fraction * along);
      const hit = this._probe(edge, side ? depth : at, side ? at : depth, `${edge}${i}`);
      modal ||= hit._modal;
      return hit;
    });
    if (!hits.length) return null;

    // The color most probes agree on wins, and the middle probe breaks ties.
    const middle = (hits.length - 1) / 2;
    let best = hits[0]!;
    let score = -1;
    hits.forEach((hit, i) => {
      const votes = hits.filter((other) => distance(other._color, hit._color) < 0.05).length;
      const rank = votes - Math.abs(i - middle) / 100;
      if (rank > score) {
        score = rank;
        best = hit;
      }
    });
    if (!__LIGHT__ && !modal) this._scene[edge] = best._color;
    return { _color: best._color, _live: hits.some((hit) => hit._live), _clear: best._clear, _modal: modal };
  }

  /**
   * The highest z-index of a fixed background at the bottom of the screen, or
   * `null`. Safari shows such a layer past the end of the page.
   */
  _backdrop(): number | null {
    if (__LIGHT__) return null;
    let found: number | null = null;
    const x = this._width / 2;
    const y = this._height - 2;
    const check = (style: CSSStyleDeclaration, z: number | null, box: () => Box | null) => {
      if (style.position !== 'fixed' || z === null || z >= 0 || (found !== null && z <= found)) return;
      const b = box();
      if (b && inside(b, x, y)) found = z;
    };
    for (const el of this._scan()) {
      const look = this._look(el);
      check(look._style, zOf(look._style), () => look._box);
    }
    for (const el of [document.body, document.documentElement]) {
      for (const pseudo of this._pseudosOf(el)) check(pseudo._style, pseudo._z, () => this._pseudoBox(el, pseudo));
    }
    return found;
  }

  private _probe(edge: Edge, x: number, y: number, slot: string): Sample {
    let color = CLEAR;
    let live = false;
    let modal = false;
    let clear = false;
    const result = () => ({ _color: color, _live: live, _modal: modal, _clear: clear });
    const full = () => color[3] >= OPAQUE;
    const add = (under: RGBA) => {
      color = over(color, under);
      return full();
    };
    const spent = new Set<Element>();
    const root = document.documentElement;
    const { body } = document;
    const stack = stackAt(document, x, y);
    const hit = new Set(stack);
    const done = new Set<Pseudo>();

    const addPseudos = (el: Element, wanted: (pseudo: Pseudo) => boolean) =>
      // ::after paints over ::before, and a higher z-index over both.
      this._pseudosOf(el).some((pseudo) => {
        if (done.has(pseudo) || !wanted(pseudo)) return false;
        const box = this._pseudoBox(el, pseudo);
        if (!box || !inside(box, x, y) || !this._isSurface(box, edge)) return false;
        done.add(pseudo);
        const paint = this._background(pseudo._style, box, x, y);
        return add(fade(paint, +pseudo._style.opacity * this._opacityOf(el)));
      });
    const addPaint = (el: Element) => {
      if (!__LIGHT__ && this._options.media && isLive(el)) live = true;
      return add(fade(this._paintOf(el, x, y, slot), this._opacityOf(el)));
    };

    // Popover backdrops ignore pointer events, so a hit test never lists them.
    let popovers = this._openPopovers();
    const dim = () => {
      const open = popovers;
      popovers = [];
      return open.some((el) => add(this._backdropOf(el, x, y)));
    };

    for (let i = 0; i < stack.length; i++) {
      const el = stack[i]!;
      const isRoot = el === root || el === body;
      if (!isRoot && this._isOurs(el)) continue;

      if ((isRoot || (!__LIGHT__ && this._isSurface(this._look(el)._box, edge))) && this._pseudosOf(el).some(front)) {
        // A pseudo-element answers the hit test in its element's name. When it
        // covers the children, the element itself still belongs beneath them.
        let last = 0;
        for (let j = i + 1; j < stack.length; j++) if (stack[j] !== el && el.contains(stack[j]!)) last = j;
        if (last) {
          if (addPseudos(el, (pseudo) => front(pseudo) && pseudo._style.pointerEvents !== 'none')) return result();
          if (!stack.includes(el, i + 1)) stack.splice(last + 1, 0, el);
          continue;
        }
      }
      if (isRoot) continue;
      if (!__LIGHT__ && popovers.length && !popovers.some((popover) => popover.contains(el)) && dim()) return result();

      const mark = this._explicit(el, edge, x, y);
      if (mark?._color && !mark._color[3]) {
        // Marked transparent. Detection still finds the color behind the bar.
        clear ||= !color[3];
      } else if (mark) {
        if (mark._skip || spent.has(mark._owner)) continue;
        spent.add(mark._owner);
        if (mark._color && add(fade(mark._color, this._opacityOf(mark._owner)))) return result();
        continue;
      }

      const look = this._look(el);
      const surface = this._isSurface(look._box, edge);
      // Clicking a ::backdrop hits the element that owns it. It also shows
      // around a dialog that is too narrow to be the surface itself.
      if (!__LIGHT__ && (!surface || !inside(look._box, x, y))) {
        if (el.matches('dialog') && this._isModal(el)) {
          modal = true;
          if (add(this._backdropOf(el, x, y))) return result();
          // Everything beneath a modal is inert and may be missing from the
          // stack, so finish with the scene as it looked before it opened.
          if (this._scene[edge]) {
            add(this._scene[edge]!);
            return result();
          }
          continue;
        }
      }

      if (!surface) continue;
      if (!__LIGHT__) {
        if (addPseudos(el, front)) return result();
        const context = this._pseudosOf(el).length && isContext(look._style);
        if (context && addPseudos(el, any)) return result();
      }
      const before = color[3];
      if (addPaint(el)) {
        modal ||= !__LIGHT__ && this._isModal(el);
        return result();
      }
      if (!__LIGHT__ && color[3] > before && this._isModal(el)) modal = true;
      if (!__LIGHT__ && addPseudos(el, any)) return result();
    }

    if (!__LIGHT__ && dim()) return result();

    // Elements with pointer-events: none never appear in a hit test. They are
    // usually backgrounds, so they sit under everything found above.
    const marked = __LIGHT__ ? this._marked() : [...this._marked(), ...this._sources.keys()];
    const layers = [...new Set([...marked, ...this._scan()])]
      .filter((el) => !spent.has(el) && !hit.has(el) && el.isConnected && inside(this._look(el)._box, x, y))
      .map((el) => ({ el, z: this._level(el) }));
    // The sort keeps document order within a level, and later paints on top.
    layers.sort((a, b) => a.z - b.z).reverse();
    const addLayers = (behind: boolean) =>
      layers.some(({ el, z }) => {
        if (z < 0 !== behind) return false;
        const mark = this._explicit(el, edge, x, y);
        if (mark) {
          if (mark._skip || !mark._color || spent.has(mark._owner)) return false;
          spent.add(mark._owner);
          clear ||= !mark._color[3] && !color[3];
          return add(fade(mark._color, this._opacityOf(mark._owner)));
        }
        const look = this._look(el);
        if (!this._isSurface(look._box, edge) || !isPlain(look._style)) return false;
        return (!__LIGHT__ && addPseudos(el, any)) || addPaint(el);
      });
    const base = this._base();
    const ownHtml = base._html[3] > 0 || base._htmlImage !== 'none';
    const addBase = (el: Element, fill: RGBA, image: string, fixed: boolean, canvas: boolean) => {
      if (image !== 'none') {
        // The page canvas takes its background's size from <html>, and repeats it.
        const box = fixed && !this._ignoreFixed ? this._viewport() : this._look(canvas ? root : el)._box;
        let down = y - box.top;
        if (canvas && box.height > 0) down = ((down % box.height) + box.height) % box.height;
        if (add(gradientAt(image, box.width, box.height, x - box.left, down))) return true;
      }
      return add(fill);
    };

    if (addLayers(false)) return result();
    if (body) {
      if (addPseudos(body, front)) return result();
      const mark = this._explicit(body, edge, x, y);
      if (mark?._color) {
        clear ||= !mark._color[3] && !color[3];
        if (!spent.has(body) && add(mark._color)) return result();
      }
    }
    if (addPseudos(root, front)) return result();
    // The body's background covers the whole page, unless <html> has one too.
    // Then it stays in the body's box, and hides anything placed behind it.
    const ownBox = !!body && ownHtml && inside(this._look(body)._box, x, y);
    const addBody = () =>
      !!body && (!ownHtml || ownBox) && addBase(body, base._body, base._bodyImage, base._bodyFixed, !ownHtml);
    const bodyFirst = ownBox && !isContext(this._look(body)._style);
    if (bodyFirst && addBody()) return result();
    if (addLayers(true) || (body && addPseudos(body, any)) || addPseudos(root, any)) return result();
    if (!bodyFirst && addBody()) return result();
    if (addBase(root, base._html, base._htmlImage, base._htmlFixed, true)) return result();
    add(base._canvas);
    return result();
  }

  private _look(el: Element): Look {
    let look = this._looks.get(el);
    if (!look) this._looks.set(el, (look = { _box: el.getBoundingClientRect(), _style: getComputedStyle(el) }));
    return look;
  }

  private _isOurs(el: Element) {
    return (this._look(el)._ours ??= isOurs(el));
  }

  private _viewport = (): Box => ({ left: 0, top: 0, width: innerWidth, height: innerHeight });

  private _marked() {
    return (this._marks ??= [...document.querySelectorAll(MARKS)]);
  }

  /** The nearest author-supplied color on or above an element. */
  private _explicit(el: Element, edge: Edge, x: number, y: number): Mark | null {
    // Attributes inside a shadow root are not in the list, so always look there.
    const search = this._marked().length || this._sources.size || (!__LIGHT__ && el.getRootNode() !== document);
    for (let owner: Element | null = search ? el : null; owner; owner = parentOf(owner)) {
      const fn = !__LIGHT__ && this._sources.get(owner);
      if (!__LIGHT__ && fn) {
        const value = fn({ edge, element: owner, x, y });
        const color = value ? resolveColor(value, owner) : null;
        if (color) return { _owner: owner, _color: color, _skip: false };
      }
      const value = (owner.getAttribute(`data-huebar-${edge}`) ?? owner.getAttribute('data-huebar'))?.trim();
      if (value === 'auto') return null;
      const mark = value && this._markOf(owner, value);
      if (mark) return mark;
    }
    // The Tailwind utilities set an inherited property instead of an attribute.
    const name = `--huebar-use-${edge}`;
    const value = this._look(el)._style.getPropertyValue(name).trim();
    if (!value || value === 'auto') return null;
    let owner = el;
    for (let up = parentOf(el); up && this._look(up)._style.getPropertyValue(name).trim() === value; up = parentOf(up)) owner = up;
    return this._markOf(owner, value);
  }

  private _markOf(owner: Element, value: string): Mark | null {
    if (value === 'ignore') return { _owner: owner, _color: null, _skip: true };
    let known = this._resolved.get(owner);
    if (!known) this._resolved.set(owner, (known = new Map()));
    let color = known.get(value);
    if (color === undefined) known.set(value, (color = resolveColor(value, owner)));
    return color && { _owner: owner, _color: color, _skip: false };
  }

  /**
   * Wide enough, and not a button or card floating clear of both sides.
   * Down a side, tall is enough too, as for a sidebar.
   */
  private _isSurface({ left, width, height }: Box, edge: Edge) {
    const { minCoverage } = this._options;
    const visible = this._width;
    const covers = width >= visible * minCoverage || (!__LIGHT__ && beside(edge) && height >= this._height * minCoverage);
    return covers && (left <= SIDE || left + width >= visible - SIDE);
  }

  private _isModal(el: Element) {
    if (__LIGHT__) return false;
    try {
      return el.matches(':modal');
    } catch {
      return false;
    }
  }

  /** Open popovers, topmost first. */
  private _openPopovers(): Element[] {
    if (__LIGHT__) return [];
    if (this._open) return this._open;
    this._popovers ??= [...document.querySelectorAll(`[popover]:not([${UI}])`)].reverse();
    try {
      this._open = this._popovers.filter((el) => el.matches(':popover-open'));
    } catch {
      this._open = []; // No popover support.
    }
    return this._open;
  }

  private _backdropOf(el: Element, x: number, y: number): RGBA {
    if (__LIGHT__) return CLEAR;
    const style = getComputedStyle(el, '::backdrop');
    return style.display === 'none' ? CLEAR : fade(this._background(style, this._viewport(), x, y), +(style.opacity || 1));
  }

  private _paintOf(el: Element, x: number, y: number, slot: string): RGBA {
    const look = this._look(el);
    if (look._style.backgroundImage === 'none') look._color ??= parseColor(look._style.backgroundColor) ?? CLEAR;
    const under = look._color ?? this._background(look._style, look._box, x, y);
    if (!__LIGHT__ && this._options.media && isMedia(el)) {
      const pixels = mediaAt(el, slot, x, y, this._now, this._options.mediaInterval, this._force);
      if (pixels) return over(pixels, under);
    }
    return under;
  }

  /** Gradients over the background color, at a point in the viewport. */
  private _background(style: CSSStyleDeclaration, box: Box, x: number, y: number): RGBA {
    const fill = parseColor(style.backgroundColor) ?? CLEAR;
    const image = style.backgroundImage;
    if (!image || image === 'none') return fill;
    const area = style.backgroundAttachment === 'fixed' && !this._ignoreFixed ? this._viewport() : box;
    return over(gradientAt(image, area.width, area.height, x - area.left, y - area.top), fill);
  }

  private _opacityOf(el: Element): number {
    const look = this._look(el);
    if (look._opacity === undefined) {
      const parent = parentOf(el);
      const own = +look._style.opacity;
      look._opacity = (Number.isNaN(own) ? 1 : own) * (parent ? this._opacityOf(parent) : 1);
    }
    return look._opacity;
  }

  /** Positioned ::before and ::after boxes, topmost first. */
  private _pseudosOf(el: Element | null): Pseudo[] {
    if (!el) return [];
    let found = this._pseudos.get(el);
    if (!found) {
      found = [];
      for (const name of ['::after', '::before']) {
        const style = getComputedStyle(el, name);
        // `content` is `none` when there is no such pseudo-element.
        if (!/^(?:none|normal|)$/.test(style.content) && /fixed|absolute/.test(style.position) && isPlain(style)) {
          found.push({ _style: style, _z: zOf(style) });
        }
      }
      found.sort((a, b) => (b._z ?? 0) - (a._z ?? 0));
      this._pseudos.set(el, found);
    }
    return found;
  }

  /** Browsers offer no box for a pseudo-element, but its used size and offsets give one. */
  private _pseudoBox(el: Element, { _style: s }: Pseudo): Box | null {
    if (s.display === 'none') return null;
    const px = (value: string) => parseFloat(value) || 0;
    let left = px(s.left) + px(s.marginLeft);
    let top = px(s.top) + px(s.marginTop);
    let width = px(s.width);
    let height = px(s.height);
    if (s.boxSizing !== 'border-box') {
      width += px(s.paddingLeft) + px(s.paddingRight) + px(s.borderLeftWidth) + px(s.borderRightWidth);
      height += px(s.paddingTop) + px(s.paddingBottom) + px(s.borderTopWidth) + px(s.borderBottomWidth);
    }
    if (s.position !== 'fixed') {
      let holder: Element | null = el;
      while (holder && this._look(holder)._style.position === 'static' && this._look(holder)._style.transform === 'none') {
        holder = parentOf(holder);
      }
      if (holder) {
        const box = this._look(holder)._box;
        const scrolls = holder !== document.documentElement && holder !== document.body;
        left += box.left + holder.clientLeft - (scrolls ? holder.scrollLeft : 0);
        top += box.top + holder.clientTop - (scrolls ? holder.scrollTop : 0);
      } else {
        left -= scrollX;
        top -= scrollY;
      }
    }
    if (s.transform !== 'none') {
      if (__LIGHT__) return null;
      const m = new DOMMatrixReadOnly(s.transform);
      if (m.b || m.c || !m.is2D) return null;
      left += m.e + (width * (1 - m.a)) / 2;
      top += m.f + (height * (1 - m.d)) / 2;
      width *= m.a;
      height *= m.d;
    }
    return { left, top, width, height };
  }

  /** Click-through elements, and fixed ones placed behind the page. */
  private _scan(): Element[] {
    if (!this._stale) return this._layers;
    if (!this._force && this._now - this._scanned < SCAN_DELAY) {
      this._late = true;
      return this._layers;
    }
    this._stale = this._late = false;
    this._scanned = this._now;
    this._layers = [];
    const queue: Element[] = document.body ? [...document.body.children] : [];
    for (let i = 0; i < queue.length && i < SCAN_LIMIT; i++) {
      const el = queue[i]!;
      if (!(el instanceof HTMLElement) || el.hasAttribute(UI) || /^(?:script|style|template|link)$/.test(el.localName)) continue;
      const style = getComputedStyle(el);
      if (style.display === 'none') continue;
      if (style.pointerEvents === 'none' || (style.position === 'fixed' && (zOf(style) ?? 0) < 0)) this._layers.push(el);
      queue.push(...el.children);
    }
    return this._layers;
  }

  /** Roughly where an element paints: the z-index of its outermost positioned ancestor. */
  private _level(el: Element): number {
    let level = 0;
    for (let up: Element | null = el; up && up !== document.body; up = parentOf(up)) {
      const { _style } = this._look(up);
      const z = zOf(_style);
      if (_style.position !== 'static' && z !== null) level = z;
    }
    return level;
  }
}
