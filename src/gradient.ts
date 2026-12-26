import { CLEAR, over, parseColor } from './color.js';
import type { RGBA } from './types.js';

/** Split on commas (or spaces) that are not inside parentheses. */
export function split(value: string, separator: ',' | ' ' = ','): string[] {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i <= value.length; i++) {
    const c = value[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (i === value.length || (c === separator && depth === 0)) {
      const part = value.slice(start, i).trim();
      if (part) parts.push(part);
      start = i + 1;
    }
  }
  return parts;
}

interface Stop {
  color: RGBA;
  at: number | null;
}

const ANGLES: Record<string, number> = { deg: 360, grad: 400, rad: 2 * Math.PI, turn: 1 };

/** Convert an angle to turns. */
function turns(value: string): number | null {
  const m = /^([-+]?[\d.]+(?:e[-+]?\d+)?)(deg|grad|rad|turn)$/i.exec(value);
  return m ? +m[1]! / ANGLES[m[2]!.toLowerCase()]! : value === '0' ? 0 : null;
}

/** Convert a length or percentage to px. */
function length(value: string, size: number): number | null {
  const m = /^([-+]?[\d.]+(?:e[-+]?\d+)?)(px|%)$/i.exec(value);
  return m ? (m[2] === '%' ? (+m[1]! / 100) * size : +m[1]!) : value === '0' ? 0 : null;
}

/** A layer split into parts once, since scrolling reads the same ones every frame. */
interface Layer {
  _repeat: boolean;
  _kind: string;
  _config: string;
  /** Color and positions of each stop. */
  _stops: [RGBA, string[]][];
}

const cache = new Map<string, (Layer | null)[]>();

function readLayer(layer: string): Layer | null {
  const m = /^(?:-webkit-)?(repeating-)?(linear|radial|conic)-gradient\(([\s\S]*)\)$/i.exec(layer);
  if (!m) return null;
  const args = split(m[3]!);
  let config = '';
  // No color starts with a digit or one of these words.
  if (/^(?:[-+.\d]|(?:to|from|at|in|circle|ellipse|closest|farthest)\b)/i.test(args[0] ?? '')) {
    config = args.shift()!.replace(/\s*\bin\s+[\w-]+(?:\s+(?:shorter|longer|increasing|decreasing)\s+hue)?/i, '').trim();
  }
  const stops: Layer['_stops'] = [];
  for (const arg of args) {
    const [first, ...places] = split(arg, ' ');
    const color = parseColor(first!);
    if (color) stops.push([color, places]); // A bare position is an interpolation hint.
  }
  return { _repeat: !!m[1], _kind: m[2]!.toLowerCase(), _config: config, _stops: stops };
}

function layersOf(image: string) {
  let layers = cache.get(image);
  if (!layers) {
    if (cache.size > 50) cache.clear();
    cache.set(image, (layers = split(image).map(readLayer)));
  }
  return layers;
}

function readStops(args: Layer['_stops'], extent: number, conic: boolean): Stop[] {
  const stops: Stop[] = [];
  const place = (v: string) => {
    if (conic && !v.endsWith('%')) return turns(v);
    const px = length(v, extent);
    return px === null ? null : px / extent;
  };
  for (const [color, places] of args) {
    if (!places.length) stops.push({ color, at: null });
    for (const word of places) stops.push({ color, at: place(word) });
  }
  if (!stops.length) return stops;
  stops[0]!.at ??= 0;
  stops[stops.length - 1]!.at ??= 1;
  let last = 0;
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i]!;
    if (stop.at === null) {
      let next = i;
      while (stops[next]!.at === null) next++;
      const from = stops[i - 1]!.at!;
      stop.at = from + (stops[next]!.at! - from) / (next - i + 1);
    }
    stop.at = last = Math.max(last, stop.at);
  }
  return stops;
}

function colorAtStop(stops: Stop[], t: number, repeat: boolean): RGBA {
  const first = stops[0]!;
  const end = stops[stops.length - 1]!;
  const span = end.at! - first.at!;
  if (repeat && span > 0) t = first.at! + ((((t - first.at!) % span) + span) % span);
  if (t <= first.at!) return first.color;
  for (let i = 1; i < stops.length; i++) {
    const b = stops[i]!;
    if (t > b.at!) continue;
    const a = stops[i - 1]!;
    const k = b.at === a.at ? 1 : (t - a.at!) / (b.at! - a.at!);
    // CSS gradients interpolate premultiplied values.
    const alpha = a.color[3] + (b.color[3] - a.color[3]) * k;
    if (alpha <= 0) return CLEAR;
    const at = (n: 0 | 1 | 2) =>
      (a.color[n] * a.color[3] * (1 - k) + b.color[n] * b.color[3] * k) / alpha;
    return [at(0), at(1), at(2), alpha];
  }
  return end.color;
}

const KEYWORDS: Record<string, number> = { left: 0, top: 0, center: 0.5, right: 1, bottom: 1 };

function position(text: string | undefined, w: number, h: number): [number, number] {
  if (!text) return [w / 2, h / 2];
  let words = split(text, ' ');
  if (/^(?:top|bottom)$/.test(words[0]!) || /^(?:left|right)$/.test(words[1] ?? '')) {
    words = [words[1] ?? 'center', words[0]!];
  }
  const read = (word: string | undefined, size: number) => {
    if (word === undefined) return size / 2;
    return word in KEYWORDS ? KEYWORDS[word]! * size : (length(word, size) ?? size / 2);
  };
  return [read(words[0], w), read(words[1], h)];
}

/** Color of one gradient layer at a point in its box. */
function layerAt({ _repeat: repeat, _kind: kind, _config: config, _stops: args }: Layer, w: number, h: number, x: number, y: number): RGBA | null {
  if (kind === 'linear') {
    let angle = Math.PI;
    if (/^to /i.test(config)) {
      const dx = /right/i.test(config) ? 1 : /left/i.test(config) ? -1 : 0;
      const dy = /bottom/i.test(config) ? 1 : /top/i.test(config) ? -1 : 0;
      // A corner keyword aims so that the 50% line crosses the other two corners.
      angle = dx && dy ? Math.atan2(dx * h, -dy * w) : Math.atan2(dx, -dy);
    } else if (config) {
      angle = (turns(config) ?? 0.5) * 2 * Math.PI;
    }
    const sin = Math.sin(angle);
    const cos = Math.cos(angle);
    const extent = Math.abs(w * sin) + Math.abs(h * cos);
    const stops = readStops(args, extent, false);
    const t = ((x - w / 2) * sin - (y - h / 2) * cos) / extent + 0.5;
    return stops.length ? colorAtStop(stops, t, repeat) : null;
  }

  if (__LIGHT__ && kind === 'conic') return null;
  const [shape = '', where] = config.split(/\s*\bat\s+/i);
  const [cx, cy] = position(where, w, h);
  const dx = x - cx;
  const dy = y - cy;

  if (!__LIGHT__ && kind === 'conic') {
    const from = turns(shape.replace(/^from\s+/i, '')) ?? 0;
    const stops = readStops(args, 1, true);
    const t = (((Math.atan2(dx, -dy) / (2 * Math.PI) - from) % 1) + 1) % 1;
    return stops.length ? colorAtStop(stops, t, repeat) : null;
  }

  const sizes = split(shape, ' ').filter((word) => /\d/.test(word));
  const closest = /closest/.test(shape);
  const corner = !/side/.test(shape);
  const pick = closest ? Math.min : Math.max;
  let rx = pick(Math.abs(cx), Math.abs(w - cx));
  let ry = pick(Math.abs(cy), Math.abs(h - cy));
  if (sizes.length) {
    rx = length(sizes[0]!, w) ?? rx;
    ry = sizes[1] ? (length(sizes[1], h) ?? ry) : rx;
  } else if (/circle/.test(shape)) {
    rx = ry = corner ? Math.hypot(rx, ry) : pick(rx, ry);
  } else if (corner) {
    rx *= Math.SQRT2;
    ry *= Math.SQRT2;
  }
  const stops = readStops(args, rx || 1, false);
  const t = Math.hypot(dx / (rx || 1), dy / (ry || 1));
  return stops.length ? colorAtStop(stops, t, repeat) : null;
}

/**
 * Color of a computed `background-image` at a point in its box.
 * Layers that are not gradients, such as `url()`, count as transparent.
 */
export function gradientAt(image: string, w: number, h: number, x: number, y: number): RGBA {
  let color = CLEAR;
  if (!image || image === 'none' || !(w > 0) || !(h > 0)) return color;
  for (const layer of layersOf(image)) {
    const under = layer && layerAt(layer, w, h, x, y);
    if (under) color = over(color, under);
    if (color[3] >= 0.999) break;
  }
  return color;
}
